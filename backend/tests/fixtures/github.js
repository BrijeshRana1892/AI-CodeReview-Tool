'use strict';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function textResponse(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain', ...headers },
  });
}

const repoFixture = ({ owner = 'acme', name = 'widgets' } = {}) => ({
  id: 42,
  name,
  full_name: `${owner}/${name}`,
  owner: { login: owner, id: 1, avatar_url: 'https://example.test/a.png' },
  default_branch: 'main',
  private: false,
});

const pullFixture = (overrides = {}) => ({
  number: 7,
  title: 'Add cool feature',
  state: 'open',
  draft: false,
  user: { login: 'alice', avatar_url: 'https://example.test/alice.png' },
  head: { sha: 'headsha1234567', ref: 'feature/cool' },
  base: { sha: 'basesha7654321', ref: 'main' },
  body: 'Please review.',
  html_url: 'https://github.test/acme/widgets/pull/7',
  created_at: '2026-04-18T12:00:00Z',
  updated_at: '2026-04-18T12:30:00Z',
  merged_at: null,
  closed_at: null,
  commits: 3,
  additions: 40,
  deletions: 5,
  changed_files: 2,
  ...overrides,
});

const unifiedDiff = `diff --git a/src/hello.js b/src/hello.js
index 1111111..2222222 100644
--- a/src/hello.js
+++ b/src/hello.js
@@ -1,3 +1,4 @@
 function hello() {
-  return 'hi';
+  return 'hello';
+  // greeting
 }
`;

module.exports = { jsonResponse, textResponse, repoFixture, pullFixture, unifiedDiff };
