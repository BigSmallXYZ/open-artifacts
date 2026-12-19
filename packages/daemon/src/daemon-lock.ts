/**
 * Whether the daemon lock of a home (`daemon.lock`, holding its daemon's process id) is still held.
 *
 * A process id alone does not say a daemon runs: once a daemon is gone without removing its lock (killed, a crash, a
 * restart of the machine), the system may give its id to any other program (seen on Windows: a PowerShell). So a live
 * process with that id holds the lock only while it is the daemon: one that listens where its `daemon.json` says, or
 * one still starting (it writes `daemon.json` right after it listens).
 */

import { statSync } from 'node:fs';
import { connect } from 'node:net';
import type { DaemonState } from '@openartifactsai/protocol';
import { readJson } from './paths.ts';

/** How long a daemon may take from its lock to its `daemon.json`, at most: it only finds a port between the two. */
export const LOCK_START_MS = 60_000;

/** Why a lock found at start is not held (for the daemon's log), or null when it is. */
export async function staleLockReason(pid: number, lock: string, stateFile: string, now = Date.now()): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) return 'it names no process';
  if (pid === process.pid) return 'it names this process';
  try {
    process.kill(pid, 0);
  } catch {
    return `process ${pid} is gone`;
  }
  const state = readJson<Partial<DaemonState> | null>(stateFile, null);
  if (state?.pid === pid && Number.isInteger(state.port) && state.port! > 0) {
    // Its daemon listened on this port until it stopped: refused there, the process with this id is another program.
    return (await refused(state.port!)) ? `process ${pid} does not listen on port ${state.port} as daemon.json says (its id now belongs to another program)` : null;
  }
  let age: number;
  try {
    age = now - statSync(lock).mtimeMs;
  } catch {
    return 'it was removed meanwhile';
  }
  return age > LOCK_START_MS ? `process ${pid} wrote no daemon.json in ${Math.round(age / 1000)} s (its id now belongs to another program)` : null;
}

/** Whether a connection to this local port is refused (nothing listens); a timeout or other error is not. */
function refused(port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const done = (answer: boolean): void => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(false));
    socket.once('error', (error: NodeJS.ErrnoException) => done(error.code === 'ECONNREFUSED'));
  });
}
