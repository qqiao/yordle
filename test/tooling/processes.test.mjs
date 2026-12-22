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
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { startCommand, stopProcessGroup } from '../../scripts/processes.mjs';

function isProcessAlive(pid) {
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

async function waitForFileContent(filePath, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const content = (await readFile(filePath, 'utf8')).trim();
      if (content.length > 0) {
        return content;
      }
    } catch {
      // Wait for the child process to write the file.
    }
    await delay(20);
  }
  throw new Error(`Timed out waiting for ${filePath}`);
}

test('startCommand resolves on exit code 0 and passes args without shell interpolation', async () => {
  const payload = 'alpha; echo INJECTED && $HOME';
  const { child, completion } = startCommand(
    process.execPath,
    ['-e', 'process.stdout.write(process.argv[1])', payload],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  assert.equal(typeof child.pid, 'number');
  let stdout = '';
  child.stdout.on('data', chunk => {
    stdout += chunk.toString('utf8');
  });
  const stdoutEnded = once(child.stdout, 'end');

  await Promise.all([completion, stdoutEnded]);
  assert.equal(stdout, payload);
});

test('startCommand rejects shell: true to prevent shell injection', () => {
  assert.throws(
    () =>
      startCommand(process.execPath, ['-e', 'process.exit(0)'], {
        shell: true,
        stdio: 'ignore',
      }),
    /shell/i,
  );
});

test('startCommand rejects with error.exitCode on non-zero exit', async () => {
  const { completion } = startCommand(
    process.execPath,
    ['-e', 'process.exit(42)'],
    { stdio: 'ignore' },
  );

  await assert.rejects(
    completion,
    error => error instanceof Error && error.exitCode === 42,
  );
});

test('startCommand rejects with error.exitCode = 1 when killed by a signal', async t => {
  const { child, completion } = startCommand(
    process.execPath,
    ['-e', 'setInterval(() => {}, 1000)'],
    { stdio: 'ignore' },
  );
  t.after(() => stopProcessGroup(child, { graceMs: 50 }));

  child.kill('SIGKILL');
  await assert.rejects(
    completion,
    error => error instanceof Error && error.exitCode === 1,
  );
});

test('startCommand handles early failure before await without unhandledRejection', async () => {
  let unhandled = null;
  const onUnhandled = reason => {
    unhandled = reason;
  };
  process.once('unhandledRejection', onUnhandled);

  try {
    const { completion } = startCommand(
      '/nonexistent-yordle-command-for-test',
      [],
      { stdio: 'ignore' },
    );
    await delay(50);
    await assert.rejects(completion, { code: 'ENOENT' });
    assert.equal(unhandled, null);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('stopProcessGroup is a safe no-op when child.pid is undefined', async () => {
  await assert.doesNotReject(stopProcessGroup({ pid: undefined }));
});

test('stopProcessGroup stops a graceful child on SIGTERM before graceMs elapses', async t => {
  const readyDir = await mkdtemp(join(tmpdir(), 'yordle-proc-grace-'));
  const readyFile = join(readyDir, 'ready');
  t.after(() => rm(readyDir, { recursive: true, force: true }));

  const { child, completion } = startCommand(
    process.execPath,
    [
      '-e',
      [
        "import('node:fs').then(fs => {",
        "  process.on('SIGTERM', () => process.exit(0));",
        '  fs.writeFileSync(process.argv[1], "ready");',
        '  setInterval(() => {}, 1000);',
        '});',
      ].join('\n'),
      readyFile,
    ],
    { stdio: 'ignore' },
  );
  t.after(() => stopProcessGroup(child, { graceMs: 50 }));

  await waitForFileContent(readyFile);
  const startedAt = Date.now();
  await stopProcessGroup(child, { graceMs: 5_000 });
  const elapsedMs = Date.now() - startedAt;

  assert.ok(elapsedMs < 2_000, `Expected fast exit, took ${elapsedMs}ms`);
  assert.equal(child.exitCode, 0);
  await completion;
});

test('stopProcessGroup escalates to SIGKILL when a child ignores SIGTERM', async t => {
  const readyDir = await mkdtemp(join(tmpdir(), 'yordle-proc-sigterm-'));
  const readyFile = join(readyDir, 'ready');
  t.after(() => rm(readyDir, { recursive: true, force: true }));

  const { child, completion } = startCommand(
    process.execPath,
    [
      '-e',
      [
        "import('node:fs').then(fs => {",
        "  process.on('SIGTERM', () => {});",
        '  fs.writeFileSync(process.argv[1], "ready");',
        '  setInterval(() => {}, 1000);',
        '});',
      ].join('\n'),
      readyFile,
    ],
    { stdio: 'ignore' },
  );
  t.after(() => stopProcessGroup(child, { graceMs: 50 }));

  await waitForFileContent(readyFile);
  await stopProcessGroup(child, { graceMs: 100 });

  assert.equal(child.signalCode, 'SIGKILL');
  await assert.rejects(
    completion,
    error => error instanceof Error && error.exitCode === 1,
  );
});

test(
  'stopProcessGroup reaps remaining descendants even if parent exited early',
  { skip: process.platform === 'win32' },
  async t => {
    const workDir = await mkdtemp(join(tmpdir(), 'yordle-proc-group-'));
    const pidFile = join(workDir, 'grandchild.pid');
    t.after(() => rm(workDir, { recursive: true, force: true }));

    const grandchildScript = [
      "import('node:fs').then(fs => {",
      "  process.on('SIGTERM', () => {});",
      '  fs.writeFileSync(process.argv[1], String(process.pid));',
      '  setInterval(() => {}, 1000);',
      '});',
    ].join('\n');

    const parentScript = [
      "import('node:child_process').then(({ spawn }) => {",
      '  const gc = spawn(process.execPath, ["-e", process.argv[1], process.argv[2]], { stdio: "ignore" });',
      '  gc.unref();',
      '  setTimeout(() => process.exit(0), 50);',
      '});',
    ].join('\n');

    const { child, completion } = startCommand(
      process.execPath,
      ['-e', parentScript, grandchildScript, pidFile],
      { stdio: 'ignore' },
    );
    t.after(() => stopProcessGroup(child, { graceMs: 50 }));

    const grandchildPid = Number(await waitForFileContent(pidFile));
    t.after(() => {
      try {
        process.kill(grandchildPid, 'SIGKILL');
      } catch {
        // Ignore if already dead.
      }
    });

    await completion;
    assert.equal(child.exitCode, 0);
    assert.equal(isProcessAlive(grandchildPid), true);

    await stopProcessGroup(child, { graceMs: 50 });

    const deadline = Date.now() + 2_000;
    while (isProcessAlive(grandchildPid) && Date.now() < deadline) {
      await delay(20);
    }
    assert.equal(isProcessAlive(grandchildPid), false);
  },
);

test(
  'stopProcessGroup terminates a non-detached child on POSIX without deadlocking',
  { skip: process.platform === 'win32', timeout: 2_000 },
  async t => {
    const workDir = await mkdtemp(join(tmpdir(), 'yordle-proc-nondetached-'));
    const readyFile = join(workDir, 'ready');
    t.after(() => rm(workDir, { recursive: true, force: true }));

    const child = spawn(
      process.execPath,
      [
        '-e',
        [
          "import('node:fs').then(fs => {",
          "  process.on('SIGTERM', () => process.exit(0));",
          '  fs.writeFileSync(process.argv[1], "ready");',
          '  setInterval(() => {}, 1000);',
          '});',
        ].join('\n'),
        readyFile,
      ],
      { detached: false, stdio: 'ignore' },
    );
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore if already exited.
        }
      }
    });

    await waitForFileContent(readyFile);
    await stopProcessGroup(child, { graceMs: 200 });

    assert.equal(child.exitCode !== null || child.signalCode !== null, true);
  },
);

test(
  'stopProcessGroup escalates to SIGKILL for a non-detached child ignoring SIGTERM',
  { skip: process.platform === 'win32', timeout: 2_000 },
  async t => {
    const workDir = await mkdtemp(
      join(tmpdir(), 'yordle-proc-nondetached-kill-'),
    );
    const readyFile = join(workDir, 'ready');
    t.after(() => rm(workDir, { recursive: true, force: true }));

    const child = spawn(
      process.execPath,
      [
        '-e',
        [
          "import('node:fs').then(fs => {",
          "  process.on('SIGTERM', () => {});",
          '  fs.writeFileSync(process.argv[1], "ready");',
          '  setInterval(() => {}, 1000);',
          '});',
        ].join('\n'),
        readyFile,
      ],
      { detached: false, stdio: 'ignore' },
    );
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore if already exited.
        }
      }
    });

    await waitForFileContent(readyFile);
    await stopProcessGroup(child, { graceMs: 100 });

    assert.equal(child.signalCode, 'SIGKILL');
  },
);
