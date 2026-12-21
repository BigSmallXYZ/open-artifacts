/**
 * The Gemini app (macOS, `Gemini.app`): it has no plugins, only MCP servers a person adds by hand (Customize →
 * Connectors → + Custom → Local MCP: a name, one command line, and "Allow full file access"). It keeps them in a Core
 * Data store, `~/Library/Application Support/com.google.GeminiMacOS/Data/custom-local-mcp-servers.store`: SQLite, table
 * `ZPERSISTENTCUSTOMLOCALMCPSERVER`, whose `ZCOMMAND` holds the whole line as typed and `ZSANDBOXCONFIGDATA` the access
 * given, as JSON (`allowAllFileReads`, …). Gemini starts a server in `/private/tmp`, with no PATH of the person's shell.
 *
 * So the engine installs what that line runs: a light plugin (`plugins/gemini`) copied to `<home>/gemini/open-artifacts/`,
 * whose `mcp.sh` finds Node.js 22.18+ (or Open Artifacts Desktop's executable) and runs its launcher, which runs the
 * newest Open Artifacts runtime of this computer as harness `gemini`. The person adds `/bin/sh <that folder>/mcp.sh` to
 * Gemini once (the steps by hand say how); `update` replaces the folder, and the line stays the same. The engine never
 * writes Gemini's store: detection only reads it, to say whether Gemini runs Open Artifacts, with which line, and
 * whether the server may read and write the person's files (without that, it cannot start).
 */

import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { AgentGuide, AgentMessage } from '../contract.ts';
import type { AgentsContext } from '../context.ts';
import type { AgentDriver, Detection } from '../driver.ts';
import { PLUGIN_NAME, present } from '../files.ts';
import { copyDriver } from './copy.ts';

/** Where the app keeps its files (macOS). */
const SUPPORT = join('Library', 'Application Support', 'com.google.GeminiMacOS');
/** Its store of the MCP servers a person added, inside {@link SUPPORT}. */
const STORE = join('Data', 'custom-local-mcp-servers.store');
/** The folder the plugin folder goes in, inside the Open Artifacts home. */
const PLUGINS = 'gemini';
/** The script Gemini runs, inside the plugin folder. */
export const GEMINI_SCRIPT = 'mcp.sh';

/** One MCP server a person added to Gemini, as its store keeps it. */
export interface GeminiServer {
  name: string;
  /** The whole command line. */
  command: string;
  /** Whether it may read the person's files (`null`: the store does not say). */
  fullAccess: boolean | null;
}

/** The app's support folder (`null`: not macOS, where it is not looked for). */
const supportOf = (ctx: AgentsContext): string | null => (ctx.platform === 'darwin' ? join(ctx.userHome, SUPPORT) : null);

/** Where the plugin folder goes. */
const pluginsOf = (ctx: AgentsContext): string => join(ctx.home, PLUGINS);

/** The line to give Gemini: `/bin/sh <home>/gemini/open-artifacts/mcp.sh`. */
export const geminiCommand = (ctx: AgentsContext): string => `/bin/sh ${join(pluginsOf(ctx), PLUGIN_NAME, GEMINI_SCRIPT)}`;

/** `node:sqlite`, loaded only when there is a store to read, without the warning older Node versions print for it. */
function sqlite(): typeof import('node:sqlite') | null {
  const emit = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (/sqlite/i.test(String(warning instanceof Error ? warning.message : warning))) return;
    (emit as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
  } catch {
    return null;
  } finally {
    process.emitWarning = emit;
  }
}

/** The text of a column SQLite gives as text or bytes. */
function textOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) return Buffer.from(value).toString('utf8');
  return null;
}

/** Whether the server may read the person's files, from its `ZSANDBOXCONFIGDATA` JSON. */
function fullAccessOf(value: unknown): boolean | null {
  const json = textOf(value);
  if (!json) return null;
  try {
    const config = JSON.parse(json) as { allowAllFileReads?: unknown };
    return typeof config.allowAllFileReads === 'boolean' ? config.allowAllFileReads : null;
  } catch {
    return null;
  }
}

/**
 * The MCP servers a person added to Gemini (not the ones it brings, `ZISBUNDLED`), read from its store, read-only: none
 * when there is no store (Gemini keeps none yet); `null` when it cannot be read, or on a system Gemini is not made for.
 */
export function geminiServers(ctx: AgentsContext): GeminiServer[] | null {
  const support = supportOf(ctx);
  if (!support) return null;
  const file = join(support, STORE);
  if (!present(file)) return [];
  const sql = sqlite();
  if (!sql) return null;
  let db: InstanceType<typeof sql.DatabaseSync> | null = null;
  try {
    db = new sql.DatabaseSync(file, { readOnly: true });
    const rows = db.prepare('SELECT ZNAME, ZCOMMAND, ZSANDBOXCONFIGDATA FROM ZPERSISTENTCUSTOMLOCALMCPSERVER WHERE ZISBUNDLED IS NULL OR ZISBUNDLED = 0').all();
    return rows.map((row) => ({ name: textOf(row.ZNAME) ?? '', command: textOf(row.ZCOMMAND) ?? '', fullAccess: fullAccessOf(row.ZSANDBOXCONFIGDATA) }));
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/** How a line runs Open Artifacts: the plugin folder here, npx (the latest release, or a pinned one), or another copy. */
export type GeminiCommandKind = 'here' | 'npx-latest' | 'npx-pinned' | 'other';

/** Whether `command` runs Open Artifacts at all (the current name or the one before 0.23). */
export const runsOpenArtifacts = (command: string): boolean => /open-?artifacts?|@openartifactsai\/cli|@open-artifact\/cli/i.test(command);

/** How `command` runs Open Artifacts (see {@link GeminiCommandKind}). */
export function commandKind(ctx: AgentsContext, command: string): GeminiCommandKind {
  if (command.includes(join(pluginsOf(ctx), PLUGIN_NAME, GEMINI_SCRIPT))) return 'here';
  const npx = /\bnpx\b.*@openartifactsai\/cli(?:@(\S+))?(?:\s|$)/.exec(command);
  if (npx) return !npx[1] || npx[1] === 'latest' ? 'npx-latest' : 'npx-pinned';
  return 'other';
}

/** What Gemini's store says, as notes: whether it runs Open Artifacts, with which line, and with which access. */
function serverNotes(ctx: AgentsContext, installed: boolean): AgentMessage[] {
  const servers = geminiServers(ctx);
  if (!servers) return [];
  const ours = servers.filter((server) => runsOpenArtifacts(server.command));
  const command = geminiCommand(ctx);
  const notes: AgentMessage[] = [];
  const say = (note: AgentMessage): void => {
    if (!notes.some((other) => other.code === note.code)) notes.push(note);
  };
  if (installed && !ours.length) say({ code: 'gemini-not-added', args: { command } });
  for (const server of ours) {
    const kind = commandKind(ctx, server.command);
    if (kind === 'npx-latest' && !installed) say({ code: 'gemini-npx', args: { command: server.command } });
    else if (kind !== 'here') say({ code: installed ? 'gemini-other-command' : 'gemini-runs', args: { command: server.command, ours: command } });
    if (kind !== 'here' && !/--harness[ =]gemini\b/.test(server.command)) say({ code: 'gemini-no-harness', args: { name: server.name } });
    if (server.fullAccess === false) say({ code: 'gemini-file-access', args: { name: server.name } });
  }
  return notes;
}

const copied = copyDriver({
  id: 'gemini',
  title: 'Gemini',
  bundles: ['Gemini.app'],
  configDir: (ctx) => supportOf(ctx) ?? join(ctx.userHome, SUPPORT),
  plugins: pluginsOf,
  wrapper: 'gemini',
  manifest: 'plugin.json',
  next: ['gemini-remove-connector'],
});

export const gemini: AgentDriver = {
  ...copied,
  // Its support folder is only looked for on macOS: the app is not made for another system.
  configDir: supportOf,
  byHand: true,
  detect(ctx): Detection {
    const detection = copied.detect(ctx);
    const installed = !!detection.current && !detection.current.foreign;
    detection.notes.push(...serverNotes(ctx, installed));
    return detection;
  },
  next: { install: ['gemini-restart'], uninstall: ['gemini-remove-connector'], 'remove-legacy': [] },
  guide: (ctx): AgentGuide['steps'] => [
    { code: 'guide-gemini-install', args: { command: 'open-artifacts agents install gemini' }, command: 'open-artifacts agents install gemini' },
    { code: 'guide-gemini-connectors' },
    { code: 'guide-gemini-command', args: { command: geminiCommand(ctx) }, command: geminiCommand(ctx) },
    { code: 'guide-gemini-access' },
  ],
};
