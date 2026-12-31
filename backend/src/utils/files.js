'use strict';

const path = require('node:path');

const LANGUAGES = {
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'tsx',
  '.py': 'python',
};

const IGNORED_DIRS =
  /(^|\/)(node_modules|dist|build|out|vendor|coverage|\.next|\.venv|venv|__pycache__|__snapshots__)\//;
const GENERATED = /(\.min\.(js|css)|\.bundle\.js|\.map|\.snap|\.lock|\.d\.ts)$/;
const LOCKFILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'npm-shrinkwrap.json', 'go.sum']);

function detectLanguage(filePath) {
  return LANGUAGES[path.posix.extname(filePath).toLowerCase()] || null;
}

function isGenerated(filePath) {
  return (
    IGNORED_DIRS.test(filePath) ||
    GENERATED.test(filePath) ||
    LOCKFILES.has(path.posix.basename(filePath))
  );
}

module.exports = { detectLanguage, isGenerated };
