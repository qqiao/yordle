/**
 * Yordle - A URL shortener for Google App Engine.
 * Copyright (C) 2026 The Yordle Team
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this program; if not, write to the Free Software Foundation, Inc.,
 * 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
 */

import { lookup } from 'node:dns/promises';
import { realpathSync } from 'node:fs';
import { copyFile, glob, mkdir, rm } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { startCommand, stopProcessGroup } from './processes.mjs';

const DATASTORE_PORT = 23333;
const DATASTORE_HOST = `localhost:${DATASTORE_PORT}`;
const USAGE_MESSAGE =
  'Usage: node scripts/project-tasks.mjs clean|copy|test|start|deploy';
const MISSING_PROJECT_MESSAGE =
  'No CLOUDSDK_CORE_PROJECT environmental variable set!';
const VALID_TASKS = new Set(['clean', 'copy', 'test', 'start', 'deploy']);
const REQUIRED_ROOT_FILES = [
  'app.yaml',
  'build_info.json',
  'go.sum',
  'go.mod',
  'favicon.ico',
  'lit-localize.json',
  'manifest.json',
  'robots.txt',
];
const COPY_EXCLUDE_PATTERNS = [
  'dist',
  'dist/**',
  '**/dist/**',
  'node_modules',
  'node_modules/**',
  '**/node_modules/**',
  'out-tsc',
  'out-tsc/**',
  '**/out-tsc/**',
  '.*',
  '.*/**',
  '**/.*',
  '**/.*/**',
  '**/*_test.go',
];
const EXCLUDED_DIR_NAMES = new Set(['dist', 'node_modules', 'out-tsc']);
const SIGNAL_EXIT_CODES = {
  SIGINT: 130,
  SIGTERM: 143,
};

function isExcludedRelativePath(relativePath) {
  if (
    relativePath.length === 0 ||
    isAbsolute(relativePath) ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`)
  ) {
    return true;
  }

  const segments = relativePath.split(/[\\/]/);
  if (
    segments.some(
      segment => EXCLUDED_DIR_NAMES.has(segment) || segment.startsWith('.'),
    )
  ) {
    return true;
  }

  return relativePath.endsWith('_test.go');
}

function checkAddressListening(host, port) {
  return new Promise((resolveCheck, rejectCheck) => {
    const socket = createConnection({ host, port });
    socket.unref();
    socket.setTimeout(500);
    socket.once('connect', () => {
      socket.destroy();
      rejectCheck(new Error(`Port ${port} is already in use on ${host}`));
    });
    socket.once('error', error => {
      socket.destroy();
      if (error.code === 'ECONNRESET' || error.code === 'EPIPE') {
        rejectCheck(new Error(`Port ${port} is already in use on ${host}`));
        return;
      }
      if (
        [
          'ECONNREFUSED',
          'EADDRNOTAVAIL',
          'EAFNOSUPPORT',
          'EHOSTUNREACH',
          'ENETUNREACH',
        ].includes(error.code)
      ) {
        resolveCheck();
        return;
      }
      rejectCheck(error);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolveCheck();
    });
  });
}

function checkAddressAvailable(host, port) {
  return new Promise((resolveCheck, rejectCheck) => {
    const server = createServer();
    server.unref();
    server.once('error', error => {
      if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') {
        resolveCheck();
        return;
      }
      if (error.code === 'EADDRINUSE') {
        rejectCheck(
          new Error(`Port ${port} is already in use on ${host}`, {
            cause: error,
          }),
        );
        return;
      }
      rejectCheck(error);
    });
    server.listen(
      {
        port,
        host,
        ipv6Only: host.includes(':'),
      },
      () => {
        server.close(closeError => {
          if (closeError) {
            rejectCheck(closeError);
            return;
          }
          resolveCheck();
        });
      },
    );
  });
}

async function ensurePortAvailable(port) {
  const records = await lookup('localhost', { all: true });
  const uniqueAddresses = [...new Set(records.map(record => record.address))];
  for (const address of uniqueAddresses) {
    await checkAddressListening(address, port);
    await checkAddressAvailable(address, port);
  }
}

/**
 * Removes build output directories idempotently.
 */
export async function cleanBuildArtifacts({ cwd = process.cwd() } = {}) {
  const root = resolve(cwd);
  await Promise.all([
    rm(join(root, 'dist'), { recursive: true, force: true }),
    rm(join(root, 'out-tsc'), { recursive: true, force: true }),
  ]);
}

/**
 * Copies required root runtime files, images, and non-test Go source files into
 * dist/ while preserving existing Vite build outputs and excluding build,
 * dependency, hidden/dot, and test paths.
 */
export async function copyApplication({ cwd = process.cwd() } = {}) {
  const root = resolve(cwd);
  const distDir = join(root, 'dist');
  const relativePaths = new Set(REQUIRED_ROOT_FILES);

  for await (const entry of glob(['images/**', '**/*.go'], {
    cwd: root,
    withFileTypes: true,
    exclude: COPY_EXCLUDE_PATTERNS,
  })) {
    if (!entry.isFile()) {
      continue;
    }
    const relPath = relative(root, join(entry.parentPath, entry.name));
    if (isExcludedRelativePath(relPath)) {
      continue;
    }
    relativePaths.add(relPath);
  }

  const directories = new Set(
    [...relativePaths].map(relPath => dirname(join(distDir, relPath))),
  );
  await Promise.all(
    [...directories].map(dir => mkdir(dir, { recursive: true })),
  );
  await Promise.all(
    [...relativePaths].map(relPath =>
      copyFile(join(root, relPath), join(distDir, relPath)),
    ),
  );
}

function createChildExitedError(child, exitCodeFromEvent) {
  const error = new Error('Datastore emulator exited before becoming ready');
  const exitCode =
    typeof exitCodeFromEvent === 'number' ? exitCodeFromEvent : child?.exitCode;
  error.exitCode =
    typeof exitCode === 'number' && exitCode !== 0 ? exitCode : 1;
  return error;
}

/**
 * Polls the local Datastore emulator until it responds with an OK status, the
 * emulator exits early, the caller signal aborts, or timeoutMs elapses.
 */
export async function waitForDatastore(
  child,
  { timeoutMs = 30_000, fetchHealth = fetch, signal } = {},
) {
  signal?.throwIfAborted();

  let childExited = false;
  let exitCodeFromEvent = null;
  let spawnError = null;
  const hasChildExited = () =>
    childExited || child?.exitCode != null || child?.signalCode != null;

  if (hasChildExited()) {
    throw createChildExitedError(child, exitCodeFromEvent);
  }

  const exitController = new AbortController();
  const onChildExit = code => {
    childExited = true;
    exitCodeFromEvent = code;
    exitController.abort();
  };
  const onChildError = error => {
    spawnError = error;
    exitController.abort(error);
  };
  const canListen = typeof child?.once === 'function';
  if (canListen) {
    child.once('exit', onChildExit);
    child.once('error', onChildError);
  }

  const throwIfTerminated = () => {
    if (signal?.aborted) {
      signal.throwIfAborted();
    }
    if (spawnError) {
      throw spawnError;
    }
    if (hasChildExited()) {
      throw createChildExitedError(child, exitCodeFromEvent);
    }
  };

  const waitSignal = signal
    ? AbortSignal.any([signal, exitController.signal])
    : exitController.signal;

  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      throwIfTerminated();

      const remainingBeforeFetch = deadline - Date.now();
      if (remainingBeforeFetch <= 0) {
        break;
      }

      const requestSignal = AbortSignal.any([
        waitSignal,
        AbortSignal.timeout(Math.min(1_000, remainingBeforeFetch)),
      ]);

      try {
        const response = await fetchHealth(`http://${DATASTORE_HOST}/`, {
          signal: requestSignal,
        });
        await response.body?.cancel?.()?.catch?.(() => {});
        throwIfTerminated();
        if (response.ok) {
          return;
        }
      } catch {
        throwIfTerminated();
      }

      throwIfTerminated();

      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        break;
      }

      try {
        await delay(Math.min(250, remaining), undefined, {
          signal: waitSignal,
        });
      } catch {
        throwIfTerminated();
      }
    }

    throwIfTerminated();

    throw new Error('Timed out waiting for the Datastore emulator');
  } finally {
    if (canListen) {
      if (typeof child.off === 'function') {
        child.off('exit', onChildExit);
        child.off('error', onChildError);
      } else if (typeof child.removeListener === 'function') {
        child.removeListener('exit', onChildExit);
        child.removeListener('error', onChildError);
      }
    }
  }
}

function createTerminationContext() {
  const controller = new AbortController();
  const signalPromise = new Promise((_, reject) => {
    controller.signal.addEventListener(
      'abort',
      () => reject(controller.signal.reason),
      { once: true },
    );
  });
  signalPromise.catch(() => {});

  const onSignal = signalName => {
    if (controller.signal.aborted) {
      return;
    }
    const error = new Error(`Received ${signalName}`);
    error.exitCode = SIGNAL_EXIT_CODES[signalName] ?? 1;
    error.signal = signalName;
    controller.abort(error);
  };
  const onSigint = () => onSignal('SIGINT');
  const onSigterm = () => onSignal('SIGTERM');

  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);

  return {
    signal: controller.signal,
    signalPromise,
    cleanup: () => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
    },
  };
}

async function runManagedCommand(command, args, options) {
  const termination = createTerminationContext();
  let childProcess = null;
  let primaryError = null;
  let stopError = null;

  try {
    childProcess = startCommand(command, args, options);
    await Promise.race([childProcess.completion, termination.signalPromise]);
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    const stopResults = childProcess
      ? await Promise.allSettled([stopProcessGroup(childProcess.child)])
      : [];
    termination.cleanup();

    if (!primaryError) {
      const rejectedStop = stopResults.find(
        result => result.status === 'rejected',
      );
      if (rejectedStop) {
        stopError = rejectedStop.reason;
      }
    }
  }

  if (stopError) {
    throw stopError;
  }
  termination.signal.throwIfAborted();
}

async function runWithDatastore(task, project, { root, env }) {
  const termination = createTerminationContext();

  let emulator = null;
  let goProcess = null;
  let waitController = null;
  let primaryError = null;
  let stopError = null;

  try {
    await ensurePortAvailable(DATASTORE_PORT);
    termination.signal.throwIfAborted();

    const datastoreEnvironment = {
      ...env,
      CLOUDSDK_CORE_PROJECT: project,
      DATASTORE_EMULATOR_HOST: DATASTORE_HOST,
      DATASTORE_PROJECT_ID: project,
      GOOGLE_CLOUD_PROJECT: project,
    };

    emulator = startCommand(
      'gcloud',
      [
        'beta',
        'emulators',
        'datastore',
        'start',
        '--no-store-on-disk',
        '--use-firestore-in-datastore-mode',
        `--host-port=${DATASTORE_HOST}`,
        `--project=${project}`,
      ],
      { cwd: root, env: datastoreEnvironment },
    );

    const emulatorExitedUnexpectedly = emulator.completion.then(() => {
      const error = new Error('Datastore emulator exited unexpectedly');
      error.exitCode = 1;
      throw error;
    });
    emulatorExitedUnexpectedly.catch(() => {});

    waitController = new AbortController();
    const combinedWaitSignal = AbortSignal.any([
      termination.signal,
      waitController.signal,
    ]);
    try {
      await Promise.race([
        waitForDatastore(emulator.child, { signal: combinedWaitSignal }),
        emulatorExitedUnexpectedly,
        termination.signalPromise,
      ]);
    } finally {
      waitController.abort();
    }

    termination.signal.throwIfAborted();

    const goArgs =
      task === 'test'
        ? ['test', '-race', '-count=1', './...']
        : ['run', '-tags', 'local', '.'];
    const goCwd = task === 'test' ? root : join(root, 'dist');

    goProcess = startCommand('go', goArgs, {
      cwd: goCwd,
      env: datastoreEnvironment,
    });

    await Promise.race([
      goProcess.completion,
      emulatorExitedUnexpectedly,
      termination.signalPromise,
    ]);
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    waitController?.abort();

    const stops = [];
    if (goProcess) {
      stops.push(stopProcessGroup(goProcess.child));
    }
    if (emulator) {
      stops.push(stopProcessGroup(emulator.child));
    }
    const stopResults = await Promise.allSettled(stops);

    termination.cleanup();

    if (!primaryError) {
      const rejectedStop = stopResults.find(
        result => result.status === 'rejected',
      );
      if (rejectedStop) {
        stopError = rejectedStop.reason;
      }
    }
  }

  if (stopError) {
    throw stopError;
  }
  termination.signal.throwIfAborted();
}

/**
 * Executes a project task: clean, copy, test, start, or deploy.
 */
export async function runProjectTask(
  task,
  { cwd = process.cwd(), env = process.env } = {},
) {
  if (!VALID_TASKS.has(task)) {
    throw new Error(USAGE_MESSAGE);
  }

  const root = resolve(cwd);

  if (task === 'clean') {
    await cleanBuildArtifacts({ cwd: root });
    return;
  }

  const project = env.CLOUDSDK_CORE_PROJECT?.trim();
  if (!project) {
    throw new Error(MISSING_PROJECT_MESSAGE);
  }

  if (task === 'copy') {
    await runManagedCommand(
      'app-tools',
      ['buildinfo', 'generate', '-f', 'build_info.json'],
      { cwd: root, env },
    );
    await copyApplication({ cwd: root });
    return;
  }

  if (task === 'deploy') {
    await runManagedCommand(
      'gcloud',
      ['-q', 'app', 'deploy', '--no-promote', `--project=${project}`],
      { cwd: join(root, 'dist'), env },
    );
    return;
  }

  await runWithDatastore(task, project, { root, env });
}

const invokedPath = process.argv[1];
const resolvedPath =
  invokedPath === undefined ? undefined : resolve(invokedPath);
let canonicalPath = resolvedPath;
if (resolvedPath !== undefined) {
  try {
    canonicalPath = realpathSync(resolvedPath);
  } catch {
    // An importing process may supply an entrypoint that does not exist.
  }
}
if (
  resolvedPath !== undefined &&
  (import.meta.url === pathToFileURL(resolvedPath).href ||
    import.meta.url === pathToFileURL(canonicalPath).href)
) {
  try {
    if (process.argv.length > 3) {
      throw new Error(USAGE_MESSAGE);
    }
    await runProjectTask(process.argv[2]);
  } catch (error) {
    if (!error?.signal) {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = typeof error?.exitCode === 'number' ? error.exitCode : 1;
  }
}
