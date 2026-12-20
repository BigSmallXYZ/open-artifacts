// A stand-in for GitHub on this computer, for the suites that read a marketplace from a GitHub repository: the three
// requests the daemon makes (a branch's commit, the commit's tree, a file at the commit), answered from folders.
// `push(repo, dir)` publishes a folder as the repository `<owner>/<name>` at a new commit and answers that commit;
// `slow(repo, ms)` makes GitHub take `ms` to answer which commit a branch of it is at. Point OPEN_ARTIFACTS_GITHUB_API at
// `<origin>/api` and OPEN_ARTIFACTS_GITHUB_RAW at `<origin>/raw`.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export function fakeGitHub() {
  const repos = new Map(); // "<o>/<r>" -> { commit, dir }
  const slow = new Map(); // "<o>/<r>" -> ms
  const requests = [];
  const walk = (root, dir = root, out = []) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (fs.statSync(full).isDirectory()) {
        out.push({ path: rel, mode: '040000', type: 'tree' });
        walk(root, full, out);
      } else out.push({ path: rel, mode: '100644', type: 'blob', size: fs.statSync(full).size });
    }
    return out;
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    requests.push({ path: url.pathname + url.search, headers: req.headers });
    const send = (status, body) => res.writeHead(status).end(body);
    let m = /^\/api\/repos\/([^/]+\/[^/]+)\/commits\/(.+)$/.exec(url.pathname);
    if (m) {
      const answer = () => (repos.has(m[1]) && req.headers.accept === 'application/vnd.github.sha' ? send(200, repos.get(m[1]).commit) : send(404, '{}'));
      return slow.has(m[1]) ? void setTimeout(answer, slow.get(m[1])) : answer();
    }
    m = /^\/api\/repos\/([^/]+\/[^/]+)\/git\/trees\/([0-9a-f]+)$/.exec(url.pathname);
    if (m) {
      const repo = repos.get(m[1]);
      return repo?.commit === m[2] ? send(200, JSON.stringify({ sha: m[2], tree: walk(repo.dir), truncated: false })) : send(404, '{}');
    }
    m = /^\/raw\/([^/]+\/[^/]+)\/([0-9a-f]+)\/(.+)$/.exec(url.pathname);
    const repo = m && repos.get(m[1]);
    const file = repo?.commit === m?.[2] ? path.join(repo.dir, ...decodeURIComponent(m[3]).split('/')) : null;
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return send(200, fs.readFileSync(file));
    send(404, '404: Not Found');
  });
  return {
    server,
    requests,
    push(repo, dir) {
      const commit = createHash('sha1').update(`${repo}${Date.now()}${Math.random()}`).digest('hex');
      repos.set(repo, { commit, dir });
      return commit;
    },
    slow(repo, ms) {
      slow.set(repo, ms);
    },
    /** Starts it on a free port of this computer; answers its origin. */
    listen() {
      return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
