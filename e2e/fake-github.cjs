'use strict';

// Minimal GitHub REST stand-in for end-to-end tests: one repo, one PR.
// GET /__posted returns every review the app published.

const http = require('node:http');

const PORT = Number(process.env.FAKE_GITHUB_PORT || 3199);
const HEAD = 'c0ffee0000000000000000000000000000000001';
const BASE = 'c0ffee0000000000000000000000000000000000';

const filler = (name) =>
  Array.from(
    { length: 12 },
    (_, i) => `export function ${name}${i}(input) {\n  return input.map((x) => x + ${i});\n}\n`,
  ).join('\n');

const userJs = `import { db } from './db.js';

export async function findUser(name) {
  const rows = await db.query(\`SELECT * FROM users WHERE name = '\${name}'\`);
  console.log(rows);
  return rows[0];
}
`;

const files = {
  'src/users.js': userJs,
  'src/db.js': `export const db = { query(sql, params) { return []; } };\n\n${filler('query')}`,
  'src/util.py': `import os\n\n${Array.from({ length: 8 }, (_, i) => `def helper_${i}(value):\n    total = value + ${i}\n    return total\n`).join('\n')}`,
  'package-lock.json': '{}',
};

const diff = `diff --git a/src/users.js b/src/users.js
index 1111111..2222222 100644
--- a/src/users.js
+++ b/src/users.js
@@ -1,6 +1,7 @@
 import { db } from './db.js';
 
 export async function findUser(name) {
-  const rows = await db.query('SELECT * FROM users WHERE name = ?', [name]);
+  const rows = await db.query(\`SELECT * FROM users WHERE name = '\${name}'\`);
+  console.log(rows);
   return rows[0];
 }
diff --git a/package-lock.json b/package-lock.json
index 1111111..2222222 100644
--- a/package-lock.json
+++ b/package-lock.json
@@ -1 +1 @@
-{ }
+{}
`;

const pull = {
  number: 7,
  title: 'Simplify user lookup',
  state: 'open',
  draft: false,
  user: { login: 'alice', avatar_url: '' },
  head: { sha: HEAD, ref: 'simplify-lookup' },
  base: { sha: BASE, ref: 'main' },
  body: 'Inline the query.',
  html_url: 'https://github.test/acme/widgets/pull/7',
  created_at: '2026-04-18T12:00:00Z',
  updated_at: '2026-04-18T12:30:00Z',
  merged_at: null,
  closed_at: null,
  commits: 1,
  additions: 3,
  deletions: 2,
  changed_files: 2,
};

const posted = [];

const routes = [
  [
    'GET',
    /^\/repos\/acme\/widgets$/,
    () => ({
      name: 'widgets',
      full_name: 'acme/widgets',
      owner: { login: 'acme' },
      default_branch: 'main',
    }),
  ],
  ['GET', /^\/repos\/acme\/widgets\/branches\/main$/, () => ({ commit: { sha: BASE } })],
  [
    'GET',
    /^\/repos\/acme\/widgets\/git\/trees\//,
    () => ({
      truncated: false,
      tree: Object.entries(files).map(([path, c]) => ({ type: 'blob', path, size: c.length })),
    }),
  ],
  [
    'GET',
    /^\/repos\/acme\/widgets\/contents\/(.+)$/,
    (_req, _body, m) => {
      const content = files[decodeURIComponent(m[1])];
      return content === undefined
        ? null
        : {
            type: 'file',
            sha: 'f',
            size: content.length,
            encoding: 'base64',
            content: Buffer.from(content).toString('base64'),
          };
    },
  ],
  ['GET', /^\/repos\/acme\/widgets\/pulls$/, () => [pull]],
  [
    'GET',
    /^\/repos\/acme\/widgets\/pulls\/7$/,
    (req) => (req.headers.accept.includes('diff') ? diff : pull),
  ],
  [
    'POST',
    /^\/repos\/acme\/widgets\/pulls\/7\/reviews$/,
    (_req, body) => {
      posted.push(body);
      return { id: posted.length, html_url: `${pull.html_url}#review-${posted.length}` };
    },
  ],
  [
    'GET',
    /^\/repos\/acme\/widgets\/pulls\/7\/reviews\/(\d+)\/comments$/,
    (_req, _body, m) => posted[m[1] - 1].comments.map((_c, i) => ({ id: m[1] * 100 + i })),
  ],
  ['GET', /^\/rate_limit$/, () => ({ resources: {}, rate: {} })],
  ['GET', /^\/__posted$/, () => posted],
];

http
  .createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const { pathname } = new URL(req.url, 'http://localhost');
    for (const [method, pattern, handler] of routes) {
      const m = method === req.method && pathname.match(pattern);
      const out = m && handler(req, raw ? JSON.parse(raw) : null, m);
      if (out) {
        const text = typeof out === 'string';
        res.writeHead(200, { 'content-type': text ? 'text/plain' : 'application/json' });
        res.end(text ? out : JSON.stringify(out));
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"message":"Not Found"}');
  })
  .listen(PORT);
