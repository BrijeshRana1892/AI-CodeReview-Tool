module.exports = {
  root: false,
  extends: ['../.eslintrc.cjs'],
  env: {
    node: true,
    jest: true,
  },
  rules: {
    'no-process-exit': 'off',
  },
};
