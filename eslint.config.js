import globals from 'globals';

export default [
  { ignores: ['_site/', 'js/vendor/'] },
  {
    files: ['js/*.js', 'sw.js', 'scripts/*.js', 'tests/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.serviceworker, ...globals.node, XRRay: 'readonly', XRWebGLBinding: 'readonly' },
    },
    rules: { 'no-undef': 'error', 'no-unused-vars': 'error', 'no-const-assign': 'error', 'no-redeclare': 'error' },
  },
];
