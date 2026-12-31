'use strict';

const { jsonResponse, textResponse, repoFixture, pullFixture } = require('./github');

const HEAD = 'headsha1234567';

const riskyDiff = `diff --git a/src/users.js b/src/users.js
--- a/src/users.js
+++ b/src/users.js
@@ -1,3 +1,4 @@
 export async function findUser(db, name) {
-  return db.query('SELECT * FROM users WHERE name = ?', [name]);
+  console.log(name);
+  return db.query(\`SELECT * FROM users WHERE name = '\${name}'\`);
 }
diff --git a/package-lock.json b/package-lock.json
--- a/package-lock.json
+++ b/package-lock.json
@@ -1 +1 @@
-{ }
+{}
diff --git a/src/old.js b/src/old.js
deleted file mode 100644
--- a/src/old.js
+++ /dev/null
@@ -1 +0,0 @@
-old();
`;

const fn = (n) =>
  `export function helper${n}(items) {\n${Array.from({ length: 10 }, (_, i) => `  items.push(items.length * ${n} + ${i});`).join('\n')}\n  return items;\n}\n`;

/** A URL-routed fetch stub covering every GitHub call the app makes. */
function githubFetch({ pull = pullFixture(), diff = riskyDiff, files, onReview } = {}) {
  const contents = files || {
    'src/users.js': 'export async function findUser(db, name) {\n  return null;\n}\n',
    'src/helpers.js': [1, 2, 3, 4].map(fn).join('\n'),
    'README.md': '# hi',
    'dist/bundle.js': 'x',
  };
  return jest.fn(async (url, init = {}) => {
    const { pathname } = new URL(url);
    const p = decodeURIComponent(pathname.replace('/repos/acme/widgets', ''));
    if (p === '') return jsonResponse(repoFixture());
    if (p === '/branches/main') return jsonResponse({ commit: { sha: 'treesha' } });
    if (p.startsWith('/git/trees/')) {
      return jsonResponse({
        truncated: false,
        tree: Object.entries(contents).map(([path, c]) => ({
          type: 'blob',
          path,
          size: c.length,
        })),
      });
    }
    if (p.startsWith('/contents/')) {
      const c = contents[p.slice('/contents/'.length)];
      if (c === undefined) return jsonResponse({ message: 'Not Found' }, 404);
      return jsonResponse({
        type: 'file',
        sha: 's',
        size: c.length,
        encoding: 'base64',
        content: Buffer.from(c).toString('base64'),
      });
    }
    if (p === `/pulls/${pull.number}`) {
      return init.headers.accept.includes('diff') ? textResponse(diff) : jsonResponse(pull);
    }
    if (p === `/pulls/${pull.number}/reviews`) {
      const body = JSON.parse(init.body);
      return onReview
        ? onReview(body)
        : jsonResponse({ id: 900, html_url: 'https://github.test/r/900' });
    }
    if (p.endsWith('/comments')) return jsonResponse([{ id: 11 }, { id: 12 }]);
    return jsonResponse({ message: `unstubbed ${p}` }, 404);
  });
}

module.exports = { githubFetch, riskyDiff, HEAD };
