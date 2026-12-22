#!/usr/bin/env node
/**
 * Builds this fork's `@openartifactsai/cli` package with a version of its own and packs it.
 *
 *   node scripts/conducti-pack.mjs <n> [out-dir]
 *
 * The version is the next patch after upstream's, as a pre-release: on upstream 0.34.1, build 1 is
 * `0.34.2-conducti.1`. It sorts above the upstream release it is based on, so a daemon on that release (or on an
 * earlier build of this fork) moves to it by itself, and below upstream's next release, so a fork rebased on that one
 * (`0.34.3-conducti.1`) is newer again.
 *
 * `packages/daemon/package.json` carries the version the runtime reports (`packages/media-providers` and the plugins
 * the package build stages must say the same for it to pass); all are put back when the build ends: the branch keeps upstream's version files, so a
 * rebase onto the next release does not conflict in them. The daemon still fetches upstream's media providers
 * (`releaseOf` in `packages/daemon/src/media/package.ts`).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = Number(process.argv[2]);
if (!Number.isInteger(build) || build < 1) {
  console.error('usage: node scripts/conducti-pack.mjs <build number, 1 or more> [out-dir]');
  process.exit(2);
}
const out = resolve(process.argv[3] ?? join(ROOT, 'dist', 'conducti'));

/** The fork's version for a build on top of an upstream version. */
export function forkVersion(upstream, n) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(upstream);
  if (!match) throw new Error(`upstream version ${upstream} is not x.y.z`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}-conducti.${n}`;
}

// What the package build checks against the daemon's version: the media providers and the plugins it stages after it.
const files = ['packages/daemon', 'packages/media-providers', 'plugins/pi', 'plugins/omp', 'plugins/opencode'].map((dir) => join(ROOT, dir, 'package.json'));
const before = files.map((file) => readFileSync(file, 'utf8'));
const upstream = JSON.parse(before[0]).version;
const version = forkVersion(upstream, build);
const run = (command, args, cwd = ROOT) => execFileSync(command, args, { cwd, stdio: 'inherit' });

try {
  files.forEach((file, i) => {
    if (!before[i].includes(`"version": "${upstream}"`)) throw new Error(`${file} is not at ${upstream}`);
    writeFileSync(file, before[i].replace(`"version": "${upstream}"`, `"version": "${version}"`));
  });
  run('npm', ['run', 'build']);
  run('node', ['scripts/build-skill.mjs']);
  run('node', ['scripts/build-npm.mjs']);
  mkdirSync(out, { recursive: true });
  run('npm', ['pack', '--pack-destination', out], join(ROOT, 'dist', 'npm', 'cli'));
} finally {
  files.forEach((file, i) => writeFileSync(file, before[i]));
}
console.log(`${version} (on upstream ${upstream}) packed into ${out}`);
