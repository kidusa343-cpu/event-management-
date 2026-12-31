import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.next-e2e/**',
      '**/coverage/**',
      'backend/src/generated/**',
      'frontend/next-env.d.ts',
      'frontend/playwright-report/**',
      'frontend/test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name='only']", message: 'Committed .only() is forbidden (tdd.md §4).' },
      ],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['backend/src/**/*.ts'],
    rules: {
      // security.md §3: raw SQL only via tagged templates; no shelling out with user input.
      'no-restricted-properties': [
        'error',
        { property: '$queryRawUnsafe', message: 'Use the tagged $queryRaw template (parameterized).' },
        { property: '$executeRawUnsafe', message: 'Use the tagged $executeRaw template (parameterized).' },
      ],
      'no-restricted-imports': [
        'error',
        { name: 'child_process', message: 'No child processes in request-serving code.' },
        { name: 'node:child_process', message: 'No child processes in request-serving code.' },
      ],
      'no-console': 'error',
    },
  },
  {
    files: ['backend/src/server.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'XSS risk: dangerouslySetInnerHTML is banned (security.md §3).' },
        { selector: "CallExpression[callee.property.name='only']", message: 'Committed .only() is forbidden (tdd.md §4).' },
      ],
    },
  },
  {
    files: ['**/tests/**/*.{ts,tsx}', '**/*.test.{ts,tsx}', '**/*.spec.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    files: ['backend/tests/load/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' } },
  },
);
