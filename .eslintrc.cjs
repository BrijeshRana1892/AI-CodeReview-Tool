/** Shared ESLint config for the monorepo. Workspace configs extend this. */
module.exports = {
  root: true,
  env: {
    es2023: true,
    node: true,
  },
  extends: ['eslint:recommended', 'prettier'],
  parserOptions: {
    ecmaVersion: 2023,
    sourceType: 'module',
  },
  ignorePatterns: ['node_modules', 'dist', 'build', 'coverage', '.vite'],
  rules: {
    'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    eqeqeq: ['error', 'smart'],
  },
};
