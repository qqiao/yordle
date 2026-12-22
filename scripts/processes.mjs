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

import { spawn } from 'node:child_process';

/**
 * Starts a command with an explicit argument array inside its own POSIX
 * process group so companion descendants can be terminated together.
 */
export function startCommand(command, args = [], options = {}) {
  if (typeof command !== 'string' || command.length === 0) {
    throw new TypeError('command must be a non-empty string');
  }
  if (!Array.isArray(args)) {
    throw new TypeError('args must be an array of strings');
  }
  if (options.shell) {
    throw new TypeError(
      'shell option is not allowed; pass an argument array instead',
    );
  }

  const child = spawn(command, args, {
    stdio: 'inherit',
    ...options,
    detached: process.platform !== 'win32',
    shell: false,
  });

  const completion = new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      child.off('error', onError);
      child.off('exit', onExit);
    };

    const onError = error => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const onExit = (code, signal) => {
      if (settled) return;
      settled = true;
      cleanup();

      if (code === 0) {
        resolve();
        return;
      }

      const error = new Error(
        `${command} exited with ${signal ? `signal ${signal}` : `code ${code}`}`,
      );
      error.exitCode = code || 1;
      reject(error);
    };

    child.once('error', onError);
    child.once('exit', onExit);
  });

  // Prevent unhandledRejection if a companion fails before the caller awaits.
  completion.catch(() => {});

  return { child, completion };
}

function sendGroupSignal(child, signal) {
  if (process.platform === 'win32') {
    try {
      child.kill(signal);
    } catch (error) {
      if (error.code !== 'ESRCH') {
        throw error;
      }
    }
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') {
      throw error;
    }
    // Fall back to signaling the child directly when it is not a process-group
    // leader (for example, a non-detached spawn()).
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill(signal);
      } catch (killError) {
        if (killError.code !== 'ESRCH') {
          throw killError;
        }
      }
    }
  }
}

/**
 * Terminates a child process and its POSIX process group with SIGTERM followed
 * by SIGKILL escalation, reaping any remaining descendants even if the parent
 * exited early.
 */
export async function stopProcessGroup(child, { graceMs = 5_000 } = {}) {
  if (!Number.isInteger(child?.pid) || child.pid <= 0) {
    return;
  }

  const isExited = () => child.exitCode !== null || child.signalCode !== null;
  const exited = isExited()
    ? Promise.resolve()
    : new Promise(resolve => {
        child.once('exit', resolve);
      });

  sendGroupSignal(child, 'SIGTERM');

  if (!isExited()) {
    let timer;
    try {
      await Promise.race([
        exited,
        new Promise(resolve => {
          timer = setTimeout(resolve, Math.max(0, graceMs));
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  if (process.platform !== 'win32' || !isExited()) {
    sendGroupSignal(child, 'SIGKILL');
  }

  await exited;
}
