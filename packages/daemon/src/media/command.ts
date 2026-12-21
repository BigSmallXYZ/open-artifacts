/**
 * Running a media command source once: `<program> [args] describe` or `<program> [args] run`, the request on standard
 * input, the answer on standard output as JSON lines (`{"progress":…}`, then `{"result":…}` or `{"error":…}`).
 *
 * It runs as a profile's `generate` command does (`models/cli/process.ts`): no shell, an empty folder of its own as the
 * working folder (where it writes its files), a short list of environment variables and nothing else of the daemon's,
 * its own process group, and a cancel or its time limit ends the whole group. The key goes in `OPEN_ARTIFACTS_MEDIA_KEY`
 * only: never in the arguments, never on standard input. What it says on standard error is for the daemon's log, with
 * the key taken out; nothing it says reaches the agent but its `error.message`, also without the key.
 */

import { mkdtempSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { isMediaErrorCode, MEDIA_COMMAND, MEDIA_KEY_ENV, type MediaErrorCode } from '@openartifactsai/protocol';
import { scrubKey } from '@openartifactsai/model-gateway';
import { removeRunFolder, runCli } from '../models/cli/process.ts';

/** The variables a media command gets from the daemon's environment (nothing else of it). */
export const MEDIA_CHILD_ENV = [
  'HOME', 'USER', 'LOGNAME', 'PATH', 'SHELL', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'TZ', 'TMPDIR', 'TEMP', 'TMP',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'XDG_RUNTIME_DIR',
  'USERPROFILE', 'USERNAME', 'USERDOMAIN', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH', 'SystemRoot', 'SystemDrive', 'windir', 'ComSpec',
  'PATHEXT', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'CommonProgramFiles', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'OS',
  'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'no_proxy', 'all_proxy', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'npm_config_registry', 'NPM_CONFIG_REGISTRY', 'OPEN_ARTIFACTS_MEDIA_SPEECH_SDK',
] as const;

/** A media call that failed, in the protocol's codes; `detail` (the command's own words) is for the log only. */
export class MediaFailure extends Error {
  readonly code: MediaErrorCode;
  readonly fix?: string;
  readonly detail?: string;
  constructor(code: MediaErrorCode, message: string, options: { fix?: string; detail?: string } = {}) {
    super(message);
    this.code = code;
    if (options.fix) this.fix = options.fix;
    if (options.detail) this.detail = options.detail;
  }
}

/** The program and its first arguments: `node` is this process's own runtime (no Node.js on PATH needed). */
export interface MediaProgram {
  command: string;
  args: string[];
  /** Set for a Node script run on an Electron host's executable. */
  node?: boolean;
}

/** A word of a command with a leading `~/` (or `~\\` on Windows) made the home folder: no shell runs it to do that. */
export function homeWord(word: string, home: string = homedir()): string {
  if (word === '~') return home;
  return /^~[\\/]/.test(word) ? join(home, word.slice(2)) : word;
}

/** A source's `command` as it runs: `node` is this runtime's Node, and `~/` the home folder in every word. */
export function programOf(command: readonly string[], home?: string): MediaProgram {
  const [first, ...rest] = command.map((word) => homeWord(word, home));
  if (!first) throw new MediaFailure('invalid_request', 'The source has no command.');
  if (first === 'node') return { command: process.execPath, args: rest, node: true };
  return { command: first, args: rest };
}

/** The environment a media command runs with. */
export function mediaChildEnv(from: NodeJS.ProcessEnv, key: string | undefined, node: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of MEDIA_CHILD_ENV) {
    const value = from[name];
    if (value !== undefined) env[name] = value;
  }
  env.NO_COLOR = '1';
  if (node && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  if (key) env[MEDIA_KEY_ENV] = key;
  return env;
}

/** {@link runMediaCommand}'s options. */
export interface MediaCommandRun<T> {
  program: MediaProgram;
  /** `describe`, `run`, or the provider package's `providers` (its catalog). */
  verb: typeof MEDIA_COMMAND.describe | typeof MEDIA_COMMAND.run | 'providers';
  /** Standard input (a JSON object), made with the run's own folder (where the command writes its files). */
  input(dir: string): unknown;
  key?: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  signal: AbortSignal;
  /** What lists call the source (in messages). */
  label: string;
  /** Where the run's folder is made (default the system's temporary folder). */
  tmpRoot?: string;
  onProgress?(progress: unknown): void;
  /**
   * Runs with the run's folder before it is removed: the files the command wrote there are read in it. Its answer is
   * the run's.
   */
  use(answer: unknown, dir: string): Promise<T> | T;
  /** The command's standard error, key taken out (for the daemon's log). */
  stderr?(text: string): void;
}

const MAX_STDOUT = 16 << 20;
const MAX_STDERR = 64 << 10;
const KILL_GRACE_MS = 2_000;

/** Runs a media command once; resolves with `use`'s answer, rejects with a {@link MediaFailure}. */
export async function runMediaCommand<T>(run: MediaCommandRun<T>): Promise<T> {
  const dir = realpathSync(mkdtempSync(join(run.tmpRoot ?? tmpdir(), 'open-artifacts-media-')));
  const scrub = (text: string): string => scrubKey(text, run.key);
  try {
    const decoder = new StringDecoder('utf8');
    let buffered = '';
    let answer: { result?: unknown; error?: unknown } | null = null;
    const take = (line: string): void => {
      const text = line.trim();
      if (!text || answer) return;
      let value: unknown;
      try {
        // A program can echo its key even on success, for example in a model label or a failed line.
        value = JSON.parse(text, run.key ? (_, field: unknown) => typeof field === 'string' ? scrub(field) : field : undefined);
      } catch {
        return;
      }
      if (!value || typeof value !== 'object') return;
      // `describe` and `providers` answer one JSON value; `run` answers lines.
      if (run.verb !== MEDIA_COMMAND.run && (Array.isArray(value) || (!('result' in value) && !('error' in value)))) {
        answer = { result: value };
        return;
      }
      if (Array.isArray(value)) return;
      const record = value as Record<string, unknown>;
      if ('progress' in record) {
        run.onProgress?.(record.progress);
        return;
      }
      if ('result' in record) answer = { result: record.result };
      else if ('error' in record) answer = { error: record.error };
    };
    const outcome = await runCli({
      command: run.program.command,
      args: [...run.program.args, run.verb],
      input: JSON.stringify(run.input(dir)),
      cwd: dir,
      env: mediaChildEnv(run.env, run.key, run.program.node === true),
      signal: run.signal,
      timeoutMs: run.timeoutMs,
      maxStdoutBytes: MAX_STDOUT,
      maxStderrBytes: MAX_STDERR,
      killGraceMs: KILL_GRACE_MS,
      onStdout: (chunk) => {
        buffered += decoder.write(chunk);
        let at: number;
        while ((at = buffered.indexOf('\n')) >= 0) {
          take(buffered.slice(0, at));
          buffered = buffered.slice(at + 1);
        }
      },
    });
    take(buffered + decoder.end());
    const stderr = scrub(outcome.stderr.trim());
    if (stderr) run.stderr?.(stderr);
    if (outcome.reason === 'aborted') throw new MediaFailure('cancelled', 'The call was cancelled.');
    if (outcome.reason === 'timeout') throw new MediaFailure('upstream_error', `${run.label} took longer than ${Math.round(run.timeoutMs / 1000)} seconds; it was stopped.`);
    if (outcome.reason === 'overflow') throw new MediaFailure('upstream_error', `${run.label} wrote more than ${MAX_STDOUT >> 20} MB to its standard output; it was stopped.`);
    if (outcome.reason === 'spawn_error') {
      throw new MediaFailure('upstream_error', `${run.label} could not be started.`, { detail: scrub(outcome.error?.message ?? ''), fix: 'Check the source\'s command in Settings → Models.' });
    }
    const got = answer as { result?: unknown; error?: unknown } | null;
    if (got?.error !== undefined) {
      const error = got.error as { code?: unknown; message?: unknown; fix?: unknown };
      const code: MediaErrorCode = isMediaErrorCode(error?.code) ? error.code : 'upstream_error';
      const message = typeof error?.message === 'string' && error.message.trim() ? scrub(error.message.trim()).slice(0, 1000) : `${run.label} failed.`;
      const fix = typeof error?.fix === 'string' ? scrub(error.fix).slice(0, 500) : undefined;
      throw new MediaFailure(code, message, { ...(fix ? { fix } : {}), ...(stderr ? { detail: stderr.slice(-2000) } : {}) });
    }
    if (got?.result === undefined) {
      const how = outcome.code !== null ? `ended with code ${outcome.code}` : `ended (${outcome.signal ?? 'no code'})`;
      throw new MediaFailure('upstream_error', `${run.label} ${how} without an answer.`, { ...(stderr ? { detail: stderr.slice(-2000) } : {}) });
    }
    return await run.use(got.result, dir);
  } finally {
    await removeRunFolder(dir);
  }
}
