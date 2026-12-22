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

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import net, { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

import {
  cleanBuildArtifacts,
  copyApplication,
  runProjectTask,
  waitForDatastore,
} from '../../scripts/project-tasks.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = resolve(
  import.meta.dirname,
  '../../scripts/project-tasks.mjs',
);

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

async function pathExists(filePath) {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function createMinimalAppFixture(root) {
  await Promise.all(
    REQUIRED_ROOT_FILES.map(filename =>
      writeFile(join(root, filename), `fixture:${filename}\n`),
    ),
  );
}

async function writeStubExecutable(binDir, name, scriptBody) {
  const executablePath = join(binDir, name);
  const content = `#!/usr/bin/env node\n${scriptBody}\n`;
  await writeFile(join(binDir, 'package.json'), '{"type":"module"}\n');
  await writeFile(executablePath, content, { mode: 0o755 });
  await chmod(executablePath, 0o755);
  return executablePath;
}

async function waitForFileText(filePath, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const content = (await readFile(filePath, 'utf8')).trim();
      if (content.length > 0) {
        return content;
      }
    } catch {
      // File not written yet.
    }
    await delay(25);
  }
  throw new Error(`Timed out waiting for ${filePath}`);
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') {
      return false;
    }
    throw error;
  }
}

async function waitForPidExit(pid, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (isPidAlive(pid) && Date.now() < deadline) {
    await delay(20);
  }
  return !isPidAlive(pid);
}

function buildStubPath(binDir) {
  return [binDir, dirname(process.execPath), process.env.PATH]
    .filter(Boolean)
    .join(delimiter);
}

async function killPidFromFile(pidFile) {
  try {
    const pid = Number((await readFile(pidFile, 'utf8')).trim());
    if (Number.isInteger(pid) && pid > 0) {
      process.kill(pid, 'SIGKILL');
    }
  } catch {
    // File not created yet or process already exited.
  }
}

async function listenOnAddress(host, port) {
  const server = createServer(socket => socket.destroy());
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen({ host, port, ipv6Only: host.includes(':') }, resolveListen);
  });
  return server;
}

async function closeServer(server) {
  await new Promise(resolveClose => {
    server.close(() => resolveClose());
  });
}

test('stub executables use ESM inside a CommonJS temporary directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-stub-module-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'package.json'), '{"type":"commonjs"}\n');
  const binDir = join(root, 'bin');
  await mkdir(binDir);
  const marker = join(root, 'stub.ran');
  const executable = await writeStubExecutable(
    binDir,
    'stub',
    `
    import { writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(marker)}, 'ran');
    `,
  );

  await execFileAsync(process.execPath, [executable]);

  assert.equal(await readFile(marker, 'utf8'), 'ran');
});

test('CLI rejects missing, invalid, or extra task arguments with exit code 1', async () => {
  for (const args of [[], ['unknown'], ['clean', 'extra']]) {
    await assert.rejects(
      execFileAsync(process.execPath, [SCRIPT_PATH, ...args]),
      error =>
        error.code === 1 &&
        error.stderr.includes(
          'Usage: node scripts/project-tasks.mjs clean|copy|test|start|deploy',
        ),
    );
  }

  await assert.rejects(
    runProjectTask('invalid'),
    /Usage: node scripts\/project-tasks\.mjs clean\|copy\|test\|start\|deploy/,
  );
});

test('CLI rejects invalid tasks through a symlinked directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-cli-symlink-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const linkedScripts = join(root, 'scripts');
  await symlink(
    dirname(SCRIPT_PATH),
    linkedScripts,
    process.platform === 'win32' ? 'junction' : 'dir',
  );

  for (const nodeArgs of [[], ['--preserve-symlinks-main']]) {
    await assert.rejects(
      execFileAsync(process.execPath, [
        ...nodeArgs,
        join(linkedScripts, 'project-tasks.mjs'),
        'unknown',
      ]),
      error =>
        error.code === 1 &&
        error.stderr.includes(
          'Usage: node scripts/project-tasks.mjs clean|copy|test|start|deploy',
        ),
    );
  }
});

test('CLI clean removes build artifacts through a symlinked directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-clean-symlink-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const linkedScripts = join(root, 'scripts');
  await symlink(
    dirname(SCRIPT_PATH),
    linkedScripts,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  await writeFile(join(root, 'keep.txt'), 'keep');
  const envWithoutProject = { ...process.env };
  delete envWithoutProject.CLOUDSDK_CORE_PROJECT;

  for (const nodeArgs of [[], ['--preserve-symlinks-main']]) {
    await mkdir(join(root, 'dist', 'assets'), { recursive: true });
    await mkdir(join(root, 'out-tsc', 'src'), { recursive: true });
    await execFileAsync(
      process.execPath,
      [...nodeArgs, join(linkedScripts, 'project-tasks.mjs'), 'clean'],
      {
        cwd: root,
        env: envWithoutProject,
      },
    );

    assert.equal(await pathExists(join(root, 'dist')), false);
    assert.equal(await pathExists(join(root, 'out-tsc')), false);
    assert.equal(await readFile(join(root, 'keep.txt'), 'utf8'), 'keep');
  }
});

test('cleanBuildArtifacts and clean task remove dist/ and out-tsc/ idempotently without CLOUDSDK_CORE_PROJECT', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-clean-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await mkdir(join(root, 'dist', 'assets'), { recursive: true });
  await mkdir(join(root, 'out-tsc', 'src'), { recursive: true });
  await writeFile(join(root, 'dist', 'assets', 'app.js'), 'bundle');
  await writeFile(join(root, 'out-tsc', 'src', 'index.js'), 'compiled');
  await writeFile(join(root, 'keep.txt'), 'keep');

  await cleanBuildArtifacts({ cwd: root });

  assert.equal(await pathExists(join(root, 'dist')), false);
  assert.equal(await pathExists(join(root, 'out-tsc')), false);
  assert.equal(await pathExists(join(root, 'keep.txt')), true);

  // Idempotent when build directories are already absent.
  await assert.doesNotReject(cleanBuildArtifacts({ cwd: root }));

  // CLI clean succeeds with CLOUDSDK_CORE_PROJECT unset.
  await mkdir(join(root, 'dist'), { recursive: true });
  const envWithoutProject = { ...process.env };
  delete envWithoutProject.CLOUDSDK_CORE_PROJECT;
  await execFileAsync(process.execPath, [SCRIPT_PATH, 'clean'], {
    cwd: root,
    env: envWithoutProject,
  });
  assert.equal(await pathExists(join(root, 'dist')), false);
});

test('non-clean tasks fail fast when CLOUDSDK_CORE_PROJECT is unset or empty', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-env-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const task of ['copy', 'test', 'start', 'deploy']) {
    await assert.rejects(
      runProjectTask(task, { cwd: root, env: {} }),
      /No CLOUDSDK_CORE_PROJECT environmental variable set!/,
    );
    await assert.rejects(
      runProjectTask(task, {
        cwd: root,
        env: { CLOUDSDK_CORE_PROJECT: '   ' },
      }),
      /No CLOUDSDK_CORE_PROJECT environmental variable set!/,
    );
  }
});

test('copyApplication preserves Vite output, copies required files/images/Go, and excludes forbidden paths', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-copy-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await createMinimalAppFixture(root);

  // Existing Vite output in dist/ plus a stale Go file inside dist/.
  await mkdir(join(root, 'dist', 'assets'), { recursive: true });
  await writeFile(join(root, 'dist', 'index.html'), '<html>vite</html>');
  await writeFile(
    join(root, 'dist', 'assets', 'main-abc.js'),
    'console.log(1)',
  );
  await writeFile(join(root, 'dist', 'stale.go'), 'package stale');

  // Images including nested files and a hidden dotfile.
  await mkdir(join(root, 'images', 'manifest'), { recursive: true });
  await mkdir(join(root, 'images', '.hidden'), { recursive: true });
  await writeFile(join(root, 'images', 'manifest', 'icon.png'), 'pngdata');
  await writeFile(join(root, 'images', '.DS_Store'), 'junk');
  await writeFile(join(root, 'images', '.hidden', 'secret.png'), 'junk');

  // Non-test Go files and *_test.go files.
  await mkdir(join(root, 'api'), { recursive: true });
  await writeFile(join(root, 'yordle.go'), 'package main');
  await writeFile(join(root, 'api_integration_test.go'), 'package main');
  await writeFile(join(root, 'api', 'api.go'), 'package api');
  await writeFile(join(root, 'api', 'api_test.go'), 'package api');

  // Excluded directories containing Go files.
  await mkdir(join(root, '.dev', 'cache'), { recursive: true });
  await mkdir(join(root, '.git', 'hooks'), { recursive: true });
  await mkdir(join(root, '.yarn', 'plugins'), { recursive: true });
  await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
  await mkdir(join(root, 'out-tsc', 'nested'), { recursive: true });
  await mkdir(join(root, 'sub', 'dist'), { recursive: true });
  await mkdir(join(root, 'sub', '.hidden'), { recursive: true });
  await writeFile(join(root, '.dev', 'cache', 'tool.go'), 'package dev');
  await writeFile(join(root, '.git', 'hooks', 'hook.go'), 'package git');
  await writeFile(join(root, '.yarn', 'plugins', 'yarn.go'), 'package yarn');
  await writeFile(join(root, 'node_modules', 'pkg', 'dep.go'), 'package dep');
  await writeFile(join(root, 'out-tsc', 'nested', 'out.go'), 'package tsc');
  await writeFile(join(root, 'sub', 'dist', 'nested.go'), 'package subdist');
  await writeFile(join(root, 'sub', '.hidden', 'dot.go'), 'package subdot');

  await copyApplication({ cwd: root });

  // Preserved Vite output.
  assert.equal(
    await readFile(join(root, 'dist', 'index.html'), 'utf8'),
    '<html>vite</html>',
  );
  assert.equal(
    await readFile(join(root, 'dist', 'assets', 'main-abc.js'), 'utf8'),
    'console.log(1)',
  );

  // Copied required root files.
  for (const filename of REQUIRED_ROOT_FILES) {
    assert.equal(
      await readFile(join(root, 'dist', filename), 'utf8'),
      `fixture:${filename}\n`,
    );
  }

  // Copied images and non-test Go files.
  assert.equal(
    await readFile(
      join(root, 'dist', 'images', 'manifest', 'icon.png'),
      'utf8',
    ),
    'pngdata',
  );
  assert.equal(
    await readFile(join(root, 'dist', 'yordle.go'), 'utf8'),
    'package main',
  );
  assert.equal(
    await readFile(join(root, 'dist', 'api', 'api.go'), 'utf8'),
    'package api',
  );

  // Excluded files must not appear under dist/.
  for (const excludedPath of [
    join(root, 'dist', 'api_integration_test.go'),
    join(root, 'dist', 'api', 'api_test.go'),
    join(root, 'dist', '.dev'),
    join(root, 'dist', '.git'),
    join(root, 'dist', '.yarn'),
    join(root, 'dist', 'node_modules'),
    join(root, 'dist', 'out-tsc'),
    join(root, 'dist', 'sub'),
    join(root, 'dist', 'images', '.DS_Store'),
    join(root, 'dist', 'images', '.hidden'),
    join(root, 'dist', 'dist'),
  ]) {
    assert.equal(
      await pathExists(excludedPath),
      false,
      `Expected excluded path to be absent: ${excludedPath}`,
    );
  }
});

test('copyApplication fails when a required root file is missing', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-copy-missing-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await createMinimalAppFixture(root);
  await rm(join(root, 'app.yaml'));

  await assert.rejects(copyApplication({ cwd: root }), /ENOENT|app\.yaml/);
});

test('runProjectTask copy invokes app-tools buildinfo generate and copies into dist/', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-task-copy-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-copy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => rm(binDir, { recursive: true, force: true }));

  await createMinimalAppFixture(root);
  await rm(join(root, 'build_info.json'));
  await mkdir(join(root, 'dist'), { recursive: true });
  await writeFile(join(root, 'dist', 'index.html'), 'vite-output');
  await writeFile(join(root, 'yordle.go'), 'package main');

  const logFile = join(root, 'app-tools.args.json');
  await writeStubExecutable(
    binDir,
    'app-tools',
    `
    import { writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(logFile)}, JSON.stringify(process.argv.slice(2)));
    writeFileSync('build_info.json', JSON.stringify({ version: 'stub' }));
    `,
  );

  await runProjectTask('copy', {
    cwd: root,
    env: {
      ...process.env,
      CLOUDSDK_CORE_PROJECT: 'local-test',
      PATH: buildStubPath(binDir),
    },
  });

  assert.deepEqual(JSON.parse(await readFile(logFile, 'utf8')), [
    'buildinfo',
    'generate',
    '-f',
    'build_info.json',
  ]);
  assert.equal(
    await readFile(join(root, 'dist', 'index.html'), 'utf8'),
    'vite-output',
  );
  assert.equal(
    JSON.parse(await readFile(join(root, 'dist', 'build_info.json'), 'utf8'))
      .version,
    'stub',
  );
});

test('waitForDatastore polls until healthy, cancels response bodies, and forwards combined abort signal', async () => {
  let attempts = 0;
  let cancelledCount = 0;
  const child = { exitCode: null, signalCode: null };
  const controller = new AbortController();

  await waitForDatastore(child, {
    timeoutMs: 2_000,
    signal: controller.signal,
    fetchHealth: async (url, init) => {
      assert.equal(url, 'http://localhost:23333/');
      assert.ok(init?.signal instanceof AbortSignal);
      attempts += 1;
      if (attempts === 1) {
        throw new Error('ECONNREFUSED');
      }
      if (attempts === 2) {
        return {
          ok: false,
          status: 503,
          body: {
            cancel: async () => {
              cancelledCount += 1;
            },
          },
        };
      }
      return {
        ok: true,
        status: 200,
        body: {
          cancel: async () => {
            cancelledCount += 1;
          },
        },
      };
    },
  });

  assert.equal(attempts, 3);
  assert.equal(cancelledCount, 2);
});

test('waitForDatastore caps per-request timeout to remaining timeoutMs', async () => {
  const startedAt = Date.now();
  await assert.rejects(
    waitForDatastore(
      { exitCode: null, signalCode: null },
      {
        timeoutMs: 80,
        fetchHealth: async (_url, init) => {
          await new Promise((_, reject) => {
            init.signal.addEventListener(
              'abort',
              () => reject(init.signal.reason),
              { once: true },
            );
          });
        },
      },
    ),
    /Timed out waiting for the Datastore emulator/,
  );
  const elapsedMs = Date.now() - startedAt;
  assert.ok(
    elapsedMs < 500,
    `Expected timeout close to 80ms, took ${elapsedMs}ms`,
  );
});

test('waitForDatastore rejects if signal aborts or child exits during OK response or body cancel', async () => {
  const controller = new AbortController();
  await assert.rejects(
    waitForDatastore(
      { exitCode: null, signalCode: null },
      {
        timeoutMs: 2_000,
        signal: controller.signal,
        fetchHealth: async () => ({
          ok: true,
          status: 200,
          body: {
            cancel: async () => {
              controller.abort(new Error('aborted-during-cancel'));
            },
          },
        }),
      },
    ),
    /aborted-during-cancel/,
  );

  const exitingChild = { exitCode: null, signalCode: null };
  await assert.rejects(
    waitForDatastore(exitingChild, {
      timeoutMs: 2_000,
      fetchHealth: async () => {
        exitingChild.exitCode = 4;
        return {
          ok: true,
          status: 200,
          body: { cancel: async () => {} },
        };
      },
    }),
    error =>
      error instanceof Error &&
      error.exitCode === 4 &&
      /Datastore emulator exited before becoming ready/.test(error.message),
  );
});

test('waitForDatastore fails immediately on early exit, child error, abort signal, or timeout', async () => {
  await assert.rejects(
    waitForDatastore(
      { exitCode: 5, signalCode: null },
      {
        timeoutMs: 2_000,
        fetchHealth: async () => ({ ok: false }),
      },
    ),
    error =>
      error instanceof Error &&
      error.exitCode === 5 &&
      /Datastore emulator exited before becoming ready/.test(error.message),
  );

  await assert.rejects(
    waitForDatastore(
      { exitCode: 0, signalCode: null },
      {
        timeoutMs: 2_000,
        fetchHealth: async () => ({ ok: false }),
      },
    ),
    error =>
      error instanceof Error &&
      error.exitCode === 1 &&
      /Datastore emulator exited before becoming ready/.test(error.message),
  );

  const errorChild = new EventEmitter();
  errorChild.exitCode = null;
  errorChild.signalCode = null;
  setTimeout(() => {
    const spawnErr = new Error('spawn gcloud ENOENT');
    spawnErr.code = 'ENOENT';
    errorChild.emit('error', spawnErr);
  }, 20);
  await assert.rejects(
    waitForDatastore(errorChild, {
      timeoutMs: 5_000,
      fetchHealth: async () => {
        throw new Error('ECONNREFUSED');
      },
    }),
    { code: 'ENOENT' },
  );

  const abortedController = new AbortController();
  abortedController.abort(new Error('stopped'));
  await assert.rejects(
    waitForDatastore(
      { exitCode: null, signalCode: null },
      {
        timeoutMs: 2_000,
        signal: abortedController.signal,
        fetchHealth: async () => ({ ok: false }),
      },
    ),
    /stopped/,
  );

  const midWaitController = new AbortController();
  setTimeout(() => midWaitController.abort(new Error('cancelled-midway')), 30);
  await assert.rejects(
    waitForDatastore(
      { exitCode: null, signalCode: null },
      {
        timeoutMs: 5_000,
        signal: midWaitController.signal,
        fetchHealth: async () => {
          throw new Error('ECONNREFUSED');
        },
      },
    ),
    /cancelled-midway/,
  );

  await assert.rejects(
    waitForDatastore(
      { exitCode: null, signalCode: null },
      {
        timeoutMs: 60,
        fetchHealth: async () => {
          throw new Error('ECONNREFUSED');
        },
      },
    ),
    /Timed out waiting for the Datastore emulator/,
  );
});

for (const code of ['ECONNRESET', 'EPIPE']) {
  test(`TCP probe reports ${code} as an occupied port without spawning gcloud`, async t => {
    const root = await mkdtemp(join(tmpdir(), 'yordle-probe-error-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const binDir = join(root, 'bin');
    await mkdir(binDir);
    const spawnedMarker = join(root, 'gcloud.spawned');
    await writeStubExecutable(
      binDir,
      'gcloud',
      `
      import { writeFileSync } from 'node:fs';
      writeFileSync(${JSON.stringify(spawnedMarker)}, 'spawned');
      process.exit(99);
      `,
    );

    const socket = new EventEmitter();
    socket.setTimeout = () => {};
    socket.unref = t.mock.fn();
    socket.destroy = t.mock.fn();
    const connection = t.mock.method(net, 'createConnection', () => {
      queueMicrotask(() =>
        socket.emit(
          'error',
          Object.assign(new Error(`simulated ${code}`), { code }),
        ),
      );
      return socket;
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        runProjectTask('test', {
          cwd: root,
          env: {
            ...process.env,
            CLOUDSDK_CORE_PROJECT: 'local-test',
            PATH: buildStubPath(binDir),
          },
        }),
        /Port 23333 is already in use on /,
      );
      assert.equal(socket.unref.mock.callCount(), 1);
      assert.equal(socket.destroy.mock.callCount(), 1);
      assert.equal(await pathExists(spawnedMarker), false);
    } finally {
      connection.mock.restore();
      syncBuiltinESMExports();
    }
  });
}

test('test task fails fast without spawning gcloud when port 23333 is occupied', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-port-busy-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-port-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => rm(binDir, { recursive: true, force: true }));

  const spawnedMarker = join(root, 'gcloud.spawned');
  await writeStubExecutable(
    binDir,
    'gcloud',
    `
    import { writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(spawnedMarker)}, 'spawned');
    `,
  );

  const addresses = await lookup('localhost', { all: true });
  const uniqueHosts = [...new Set(addresses.map(entry => entry.address))];

  for (const host of uniqueHosts) {
    let server;
    try {
      server = await listenOnAddress(host, 23333);
    } catch (error) {
      if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') {
        continue;
      }
      throw error;
    }

    try {
      await assert.rejects(
        runProjectTask('test', {
          cwd: root,
          env: {
            ...process.env,
            CLOUDSDK_CORE_PROJECT: 'local-test',
            PATH: buildStubPath(binDir),
          },
        }),
        /23333|EADDRINUSE/,
      );
      assert.equal(await pathExists(spawnedMarker), false);
    } finally {
      await closeServer(server);
    }
  }
});

for (const [host, records, expectedFamily] of [
  ['0.0.0.0', [{ address: '::1', family: 6 }], 4],
  ['::', [{ address: '127.0.0.1', family: 4 }], 6],
]) {
  test(`wildcard occupancy skips IPv${expectedFamily} absent from localhost resolution`, async () => {
    const childEnv = { ...process.env };
    // Launch an independent test runner instead of inheriting this worker's role.
    delete childEnv.NODE_TEST_CONTEXT;
    const preload = `
      import dns from 'node:dns/promises';
      import { syncBuiltinESMExports } from 'node:module';
      dns.lookup = async () => ${JSON.stringify(records)};
      syncBuiltinESMExports();
    `;
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(preload)}`,
        '--test',
        '--test-timeout=60000',
        '--test-reporter=tap',
        `--test-name-pattern=^test and start tasks reject wildcard ${host}:23333 listeners`,
        import.meta.filename,
      ],
      { env: childEnv },
    );

    assert.match(
      stdout,
      new RegExp(`# SKIP localhost does not resolve to IPv${expectedFamily}`),
    );
    assert.match(stdout, /# skipped 1/);
    assert.match(stdout, /# fail 0/);
  });
}

for (const host of ['0.0.0.0', '::']) {
  test(`test and start tasks reject wildcard ${host}:23333 listeners before spawning gcloud`, async t => {
    const records = await lookup('localhost', { all: true });
    const expectedFamily = host.includes(':') ? 6 : 4;
    if (!records.some(record => record.family === expectedFamily)) {
      t.skip(`localhost does not resolve to IPv${expectedFamily}`);
      return;
    }
    const root = await mkdtemp(join(tmpdir(), 'yordle-wildcard-port-'));
    const binDir = join(root, 'bin');
    let server;
    t.after(async () => {
      if (server) {
        await closeServer(server);
      }
      await rm(root, { recursive: true, force: true });
    });
    try {
      server = await listenOnAddress(host, 23333);
    } catch (error) {
      if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') {
        t.skip(`${host} is unsupported on this host`);
        return;
      }
      throw error;
    }

    await mkdir(binDir);
    const spawnedMarker = join(root, 'gcloud.spawned');
    await writeStubExecutable(
      binDir,
      'gcloud',
      `
      import { writeFileSync } from 'node:fs';
      writeFileSync(${JSON.stringify(spawnedMarker)}, 'spawned');
      process.exit(99);
      `,
    );

    for (const task of ['test', 'start']) {
      await assert.rejects(
        runProjectTask(task, {
          cwd: root,
          env: {
            ...process.env,
            CLOUDSDK_CORE_PROJECT: 'local-test',
            PATH: buildStubPath(binDir),
          },
        }),
        /Port 23333 is already in use on /,
      );
      assert.equal(await pathExists(spawnedMarker), false);
    }
  });
}

test('test task starts emulator, runs go test, propagates exit code, and reaps process groups', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-task-test-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-test-'));
  const gcloudRecordFile = join(root, 'gcloud.json');
  const goRecordFile = join(root, 'go.json');
  const emulatorChildPidFile = join(root, 'emulator-child.pid');
  const goExitCodeFile = join(root, 'go-exit-code.txt');
  t.after(async () => {
    await killPidFromFile(emulatorChildPidFile);
    await rm(root, { recursive: true, force: true });
    await rm(binDir, { recursive: true, force: true });
  });
  await writeFile(goExitCodeFile, '0');

  await writeStubExecutable(
    binDir,
    'gcloud',
    `
    import { spawn } from 'node:child_process';
    import { existsSync, writeFileSync } from 'node:fs';
    import { createServer as createHttpServer } from 'node:http';

    const child = spawn(
      process.execPath,
      ['-e', "import('node:fs').then(fs => { process.on('SIGTERM', () => {}); fs.writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000); })", ${JSON.stringify(emulatorChildPidFile)}],
      { stdio: 'ignore' },
    );
    child.unref();

    const server = createHttpServer((_req, res) => {
      res.writeHead(200);
      res.end('Ok');
    });
    const waitTimer = setInterval(() => {
      if (!existsSync(${JSON.stringify(emulatorChildPidFile)})) {
        return;
      }
      clearInterval(waitTimer);
      server.listen(23333, () => {
        writeFileSync(${JSON.stringify(gcloudRecordFile)}, JSON.stringify({
          pid: process.pid,
          args: process.argv.slice(2),
          cwd: process.cwd(),
          env: {
            CLOUDSDK_CORE_PROJECT: process.env.CLOUDSDK_CORE_PROJECT,
            DATASTORE_EMULATOR_HOST: process.env.DATASTORE_EMULATOR_HOST,
            DATASTORE_PROJECT_ID: process.env.DATASTORE_PROJECT_ID,
            GOOGLE_CLOUD_PROJECT: process.env.GOOGLE_CLOUD_PROJECT,
          },
        }));
      });
    }, 10);
    process.on('SIGTERM', () => {
      clearInterval(waitTimer);
      server.close(() => process.exit(0));
    });
    `,
  );

  await writeStubExecutable(
    binDir,
    'go',
    `
    import { readFileSync, writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(goRecordFile)}, JSON.stringify({
      args: process.argv.slice(2),
      cwd: process.cwd(),
      env: {
        CLOUDSDK_CORE_PROJECT: process.env.CLOUDSDK_CORE_PROJECT,
        DATASTORE_EMULATOR_HOST: process.env.DATASTORE_EMULATOR_HOST,
        DATASTORE_PROJECT_ID: process.env.DATASTORE_PROJECT_ID,
        GOOGLE_CLOUD_PROJECT: process.env.GOOGLE_CLOUD_PROJECT,
      },
    }));
    const code = Number(readFileSync(${JSON.stringify(goExitCodeFile)}, 'utf8').trim());
    process.exit(code);
    `,
  );

  const taskEnv = {
    ...process.env,
    CLOUDSDK_CORE_PROJECT: 'local-test',
    PATH: buildStubPath(binDir),
  };

  await runProjectTask('test', { cwd: root, env: taskEnv });

  const gcloudInfo = JSON.parse(await readFile(gcloudRecordFile, 'utf8'));
  const goInfo = JSON.parse(await readFile(goRecordFile, 'utf8'));
  const emulatorChildPid = Number(
    (await readFile(emulatorChildPidFile, 'utf8')).trim(),
  );

  assert.deepEqual(gcloudInfo.args, [
    'beta',
    'emulators',
    'datastore',
    'start',
    '--no-store-on-disk',
    '--use-firestore-in-datastore-mode',
    '--host-port=localhost:23333',
    '--project=local-test',
  ]);
  assert.deepEqual(gcloudInfo.env, {
    CLOUDSDK_CORE_PROJECT: 'local-test',
    DATASTORE_EMULATOR_HOST: 'localhost:23333',
    DATASTORE_PROJECT_ID: 'local-test',
    GOOGLE_CLOUD_PROJECT: 'local-test',
  });
  assert.deepEqual(goInfo.args, ['test', '-race', '-count=1', './...']);
  assert.equal(await realpath(goInfo.cwd), await realpath(root));
  assert.deepEqual(goInfo.env, gcloudInfo.env);
  assert.equal(isPidAlive(gcloudInfo.pid), false);
  if (process.platform !== 'win32') {
    assert.equal(await waitForPidExit(emulatorChildPid), true);
  }

  // Non-zero exit from Go propagates and still reaps emulator.
  await rm(emulatorChildPidFile, { force: true });
  await writeFile(goExitCodeFile, '2');
  await assert.rejects(
    runProjectTask('test', { cwd: root, env: taskEnv }),
    error => error instanceof Error && error.exitCode === 2,
  );
  const gcloudInfoAfterFailure = JSON.parse(
    await readFile(gcloudRecordFile, 'utf8'),
  );
  const emulatorChildPidAfterFailure = Number(
    (await readFile(emulatorChildPidFile, 'utf8')).trim(),
  );
  assert.equal(isPidAlive(gcloudInfoAfterFailure.pid), false);
  if (process.platform !== 'win32') {
    assert.equal(await waitForPidExit(emulatorChildPidAfterFailure), true);
  }
});

test(
  'start task reaps emulator and Go process groups on SIGINT (130) and SIGTERM (143)',
  { skip: process.platform === 'win32' },
  async t => {
    for (const [signal, expectedExitCode] of [
      ['SIGINT', 130],
      ['SIGTERM', 143],
    ]) {
      const root = await mkdtemp(join(tmpdir(), `yordle-sig-${signal}-`));
      const binDir = await mkdtemp(join(tmpdir(), `yordle-bin-${signal}-`));
      const emulatorPidFile = join(root, 'emulator.pid');
      const goPidFile = join(root, 'go.pid');
      const goArgsFile = join(root, 'go.args.json');
      let cli = null;
      t.after(async () => {
        if (cli?.pid && cli.exitCode === null && cli.signalCode === null) {
          try {
            process.kill(cli.pid, 'SIGKILL');
          } catch {
            // Already stopped.
          }
        }
        await killPidFromFile(emulatorPidFile);
        await killPidFromFile(goPidFile);
        await rm(root, { recursive: true, force: true });
        await rm(binDir, { recursive: true, force: true });
      });

      await mkdir(join(root, 'dist'), { recursive: true });

      await writeStubExecutable(
        binDir,
        'gcloud',
        `
        import { writeFileSync } from 'node:fs';
        import { createServer } from 'node:http';
        const server = createServer((_req, res) => {
          res.writeHead(200);
          res.end('Ok');
        });
        server.listen(23333, () => {
          writeFileSync(${JSON.stringify(emulatorPidFile)}, String(process.pid));
        });
        process.on('SIGTERM', () => {});
        `,
      );

      await writeStubExecutable(
        binDir,
        'go',
        `
        import { writeFileSync } from 'node:fs';
        writeFileSync(${JSON.stringify(goArgsFile)}, JSON.stringify({
          args: process.argv.slice(2),
          cwd: process.cwd(),
        }));
        process.on('SIGTERM', () => {});
        writeFileSync(${JSON.stringify(goPidFile)}, String(process.pid));
        setInterval(() => {}, 1000);
        `,
      );

      cli = spawn(process.execPath, [SCRIPT_PATH, 'start'], {
        cwd: root,
        env: {
          ...process.env,
          CLOUDSDK_CORE_PROJECT: 'local-test',
          PATH: buildStubPath(binDir),
        },
        stdio: 'pipe',
      });

      const cliExit = new Promise(resolveExit => {
        cli.once('exit', (code, termSignal) =>
          resolveExit({ code, signal: termSignal }),
        );
      });

      const emulatorPid = Number(await waitForFileText(emulatorPidFile));
      const goPid = Number(await waitForFileText(goPidFile));

      const goMeta = JSON.parse(await readFile(goArgsFile, 'utf8'));
      assert.deepEqual(goMeta.args, ['run', '-tags', 'local', '.']);
      assert.equal(
        await realpath(goMeta.cwd),
        await realpath(join(root, 'dist')),
      );

      cli.kill(signal);
      const result = await cliExit;
      assert.equal(result.code, expectedExitCode);
      assert.equal(result.signal, null);
      assert.equal(isPidAlive(emulatorPid), false);
      assert.equal(isPidAlive(goPid), false);
    }
  },
);

test('deploy task runs gcloud app deploy in dist/ with --no-promote and project flag (stub only)', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-task-deploy-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-deploy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => rm(binDir, { recursive: true, force: true }));

  await mkdir(join(root, 'dist'), { recursive: true });
  const deployRecordFile = join(root, 'deploy.json');
  const deployExitFile = join(root, 'deploy-exit.txt');
  await writeFile(deployExitFile, '0');

  await writeStubExecutable(
    binDir,
    'gcloud',
    `
    import { readFileSync, writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(deployRecordFile)}, JSON.stringify({
      args: process.argv.slice(2),
      cwd: process.cwd(),
    }));
    process.exit(Number(readFileSync(${JSON.stringify(deployExitFile)}, 'utf8').trim()));
    `,
  );

  const env = {
    ...process.env,
    CLOUDSDK_CORE_PROJECT: 'stub-project',
    PATH: buildStubPath(binDir),
  };

  await runProjectTask('deploy', { cwd: root, env });

  const deployInfo = JSON.parse(await readFile(deployRecordFile, 'utf8'));
  assert.deepEqual(deployInfo.args, [
    '-q',
    'app',
    'deploy',
    '--no-promote',
    '--project=stub-project',
  ]);
  assert.equal(
    await realpath(deployInfo.cwd),
    await realpath(join(root, 'dist')),
  );

  await writeFile(deployExitFile, '3');
  await assert.rejects(
    runProjectTask('deploy', { cwd: root, env }),
    error => error instanceof Error && error.exitCode === 3,
  );
});

test('test task fails fast without spawning go when emulator exits before readiness', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-emu-early-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-emu-early-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => rm(binDir, { recursive: true, force: true }));

  const goSpawnedMarker = join(root, 'go.spawned');
  await writeStubExecutable(binDir, 'gcloud', 'process.exit(5);');
  await writeStubExecutable(
    binDir,
    'go',
    `
    import { writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(goSpawnedMarker)}, 'spawned');
    `,
  );

  await assert.rejects(
    runProjectTask('test', {
      cwd: root,
      env: {
        ...process.env,
        CLOUDSDK_CORE_PROJECT: 'local-test',
        PATH: buildStubPath(binDir),
      },
    }),
    error =>
      error instanceof Error &&
      error.exitCode === 5 &&
      /exited/i.test(error.message),
  );
  assert.equal(await pathExists(goSpawnedMarker), false);
});

test('start task reaps go process group when emulator exits unexpectedly mid-run', async t => {
  const root = await mkdtemp(join(tmpdir(), 'yordle-emu-crash-'));
  const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-emu-crash-'));
  const goPidFile = join(root, 'go.pid');
  t.after(async () => {
    await killPidFromFile(goPidFile);
    await rm(root, { recursive: true, force: true });
    await rm(binDir, { recursive: true, force: true });
  });

  await mkdir(join(root, 'dist'), { recursive: true });

  await writeStubExecutable(
    binDir,
    'gcloud',
    `
    import { existsSync } from 'node:fs';
    import { createServer } from 'node:http';
    const server = createServer((_req, res) => {
      res.writeHead(200);
      res.end('Ok');
    });
    server.listen(23333, () => {
      const timer = setInterval(() => {
        if (existsSync(${JSON.stringify(goPidFile)})) {
          clearInterval(timer);
          server.close(() => process.exit(7));
        }
      }, 25);
    });
    `,
  );

  await writeStubExecutable(
    binDir,
    'go',
    `
    import { writeFileSync } from 'node:fs';
    process.on('SIGTERM', () => {});
    writeFileSync(${JSON.stringify(goPidFile)}, String(process.pid));
    setInterval(() => {}, 1000);
    `,
  );

  await assert.rejects(
    runProjectTask('start', {
      cwd: root,
      env: {
        ...process.env,
        CLOUDSDK_CORE_PROJECT: 'local-test',
        PATH: buildStubPath(binDir),
      },
    }),
    error => error instanceof Error && error.exitCode === 7,
  );

  const goPid = Number((await readFile(goPidFile, 'utf8')).trim());
  assert.equal(isPidAlive(goPid), false);
});

test(
  'deploy task terminates detached gcloud child on SIGINT (130) and SIGTERM (143)',
  { skip: process.platform === 'win32' },
  async t => {
    for (const [signal, expectedExitCode] of [
      ['SIGINT', 130],
      ['SIGTERM', 143],
    ]) {
      const root = await mkdtemp(
        join(tmpdir(), `yordle-deploy-sig-${signal}-`),
      );
      const binDir = await mkdtemp(
        join(tmpdir(), `yordle-bin-deploy-sig-${signal}-`),
      );
      const gcloudPidFile = join(root, 'gcloud.pid');
      let cli = null;
      t.after(async () => {
        if (cli?.pid && cli.exitCode === null && cli.signalCode === null) {
          try {
            process.kill(cli.pid, 'SIGKILL');
          } catch {
            // Already stopped.
          }
        }
        await killPidFromFile(gcloudPidFile);
        await rm(root, { recursive: true, force: true });
        await rm(binDir, { recursive: true, force: true });
      });

      await mkdir(join(root, 'dist'), { recursive: true });

      await writeStubExecutable(
        binDir,
        'gcloud',
        `
        import { writeFileSync } from 'node:fs';
        process.on('SIGTERM', () => {});
        writeFileSync(${JSON.stringify(gcloudPidFile)}, String(process.pid));
        setInterval(() => {}, 1000);
        `,
      );

      cli = spawn(process.execPath, [SCRIPT_PATH, 'deploy'], {
        cwd: root,
        env: {
          ...process.env,
          CLOUDSDK_CORE_PROJECT: 'stub-project',
          PATH: buildStubPath(binDir),
        },
        stdio: 'pipe',
      });

      const cliExit = new Promise(resolveExit => {
        cli.once('exit', (code, termSignal) =>
          resolveExit({ code, signal: termSignal }),
        );
      });

      const gcloudPid = Number(await waitForFileText(gcloudPidFile));
      cli.kill(signal);
      const result = await cliExit;
      assert.equal(result.code, expectedExitCode);
      assert.equal(result.signal, null);
      assert.equal(isPidAlive(gcloudPid), false);
    }
  },
);

test(
  'copy task terminates detached app-tools child on SIGTERM (143) without copying',
  { skip: process.platform === 'win32' },
  async t => {
    const root = await mkdtemp(join(tmpdir(), 'yordle-copy-sig-'));
    const binDir = await mkdtemp(join(tmpdir(), 'yordle-bin-copy-sig-'));
    const appToolsPidFile = join(root, 'app-tools.pid');
    let cli = null;
    t.after(async () => {
      if (cli?.pid && cli.exitCode === null && cli.signalCode === null) {
        try {
          process.kill(cli.pid, 'SIGKILL');
        } catch {
          // Already stopped.
        }
      }
      await killPidFromFile(appToolsPidFile);
      await rm(root, { recursive: true, force: true });
      await rm(binDir, { recursive: true, force: true });
    });

    await createMinimalAppFixture(root);
    await writeFile(join(root, 'yordle.go'), 'package main');

    await writeStubExecutable(
      binDir,
      'app-tools',
      `
      import { writeFileSync } from 'node:fs';
      process.on('SIGTERM', () => {});
      writeFileSync(${JSON.stringify(appToolsPidFile)}, String(process.pid));
      setInterval(() => {}, 1000);
      `,
    );

    cli = spawn(process.execPath, [SCRIPT_PATH, 'copy'], {
      cwd: root,
      env: {
        ...process.env,
        CLOUDSDK_CORE_PROJECT: 'local-test',
        PATH: buildStubPath(binDir),
      },
      stdio: 'pipe',
    });

    const cliExit = new Promise(resolveExit => {
      cli.once('exit', (code, termSignal) =>
        resolveExit({ code, signal: termSignal }),
      );
    });

    const appToolsPid = Number(await waitForFileText(appToolsPidFile));
    cli.kill('SIGTERM');
    const result = await cliExit;
    assert.equal(result.code, 143);
    assert.equal(result.signal, null);
    assert.equal(isPidAlive(appToolsPid), false);
    assert.equal(await pathExists(join(root, 'dist', 'yordle.go')), false);
  },
);

test(
  'test task exits 143 when SIGTERM arrives while emulator is shutting down',
  { skip: process.platform === 'win32' },
  async t => {
    const root = await mkdtemp(join(tmpdir(), 'yordle-emu-shutdown-sig-'));
    const binDir = await mkdtemp(
      join(tmpdir(), 'yordle-bin-emu-shutdown-sig-'),
    );
    const emulatorPidFile = join(root, 'emulator.pid');
    const stoppingFile = join(root, 'emulator.stopping');
    let cli = null;
    t.after(async () => {
      if (cli?.pid && cli.exitCode === null && cli.signalCode === null) {
        try {
          process.kill(cli.pid, 'SIGKILL');
        } catch {
          // Already stopped.
        }
      }
      await killPidFromFile(emulatorPidFile);
      await rm(root, { recursive: true, force: true });
      await rm(binDir, { recursive: true, force: true });
    });

    await writeStubExecutable(
      binDir,
      'gcloud',
      `
      import { writeFileSync } from 'node:fs';
      import { createServer } from 'node:http';
      const server = createServer((_req, res) => {
        res.writeHead(200);
        res.end('Ok');
      });
      server.listen(23333, () => {
        writeFileSync(${JSON.stringify(emulatorPidFile)}, String(process.pid));
      });
      process.on('SIGTERM', () => {
        writeFileSync(${JSON.stringify(stoppingFile)}, 'stopping');
        setTimeout(() => {
          server.close(() => process.exit(0));
        }, 2_000);
      });
      `,
    );

    await writeStubExecutable(binDir, 'go', 'process.exit(0);');

    cli = spawn(process.execPath, [SCRIPT_PATH, 'test'], {
      cwd: root,
      env: {
        ...process.env,
        CLOUDSDK_CORE_PROJECT: 'local-test',
        PATH: buildStubPath(binDir),
      },
      stdio: 'pipe',
    });

    const cliExit = new Promise(resolveExit => {
      cli.once('exit', (code, termSignal) =>
        resolveExit({ code, signal: termSignal }),
      );
    });

    const emulatorPid = Number(await waitForFileText(emulatorPidFile));
    await waitForFileText(stoppingFile);
    cli.kill('SIGTERM');

    const result = await cliExit;
    assert.equal(result.code, 143);
    assert.equal(result.signal, null);
    assert.equal(isPidAlive(emulatorPid), false);
  },
);
