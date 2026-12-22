// This build's `@openartifactsai/cli` on a fake npm registry on 127.0.0.1, for the plugins whose runtime comes from npm:
// Doubao Work's launcher downloads it, and Grok Bot's skill runs it with npx. No test reaches the real registry.
//
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { repoRoot } from './target.mjs';

const SKILL = path.join(repoRoot, 'skills', 'open-artifacts');

/** A TCP port nobody listens on now. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** This build's `@openartifactsai/cli`, packed by npm from the built skill in `work` (as scripts/build-npm.mjs stages it). */
export function packRuntime(work) {
  const staged = path.join(work, 'cli');
  fs.cpSync(SKILL, staged, { recursive: true });
  const { protocols, version } = JSON.parse(fs.readFileSync(path.join(SKILL, 'vendor', 'runtime.json'), 'utf8'));
  const pkg = {
    name: '@openartifactsai/cli',
    version,
    type: 'module',
    bin: { 'open-artifacts': 'scripts/open-artifacts.mjs' },
    files: ['scripts', 'vendor', 'reference', 'SKILL.md'],
    engines: { node: '>=22.18' },
    openArtifacts: { protocols },
  };
  fs.writeFileSync(path.join(staged, 'package.json'), JSON.stringify(pkg, null, 2));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packed = spawnSync(npm, ['pack', staged, '--pack-destination', work, '--json', '--silent'], { encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 << 20 });
  assert.equal(packed.status, 0, packed.stderr);
  const data = fs.readFileSync(path.join(work, path.basename(JSON.parse(packed.stdout)[0].filename)));
  return { pkg, data, integrity: `sha512-${createHash('sha512').update(data).digest('base64')}` };
}

/** A fake npm registry with one version of `@openartifactsai/cli` ({@link packRuntime}'s); records the paths asked for. */
export async function startRegistry(runtime) {
  const { version } = runtime.pkg;
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url ?? '');
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url === '/@openartifactsai%2fcli') {
      const packument = { name: runtime.pkg.name, 'dist-tags': { latest: version }, versions: { [version]: { ...runtime.pkg, dist: { tarball: `${base}/tarballs/cli.tgz`, integrity: runtime.integrity } } } };
      // gzip-encoded with the encoded size as content-length, as registry.npmmirror.com (Doubao's npm registry) sends it.
      const body = gzipSync(JSON.stringify(packument));
      res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': String(body.length) });
      return res.end(body);
    }
    if (req.url === '/tarballs/cli.tgz') {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(runtime.data.length) });
      return res.end(runtime.data);
    }
    res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, requests, close: () => new Promise(resolve => server.close(resolve)) };
}
