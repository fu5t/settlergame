import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/dist-standalone/**', '**/dist-harness/**', '**/node_modules/**', '**/*.tsbuildinfo', 'saves/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // The sim must be deterministic: Math.random is banned everywhere in sim.
      'no-restricted-properties': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['packages/sim/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The sim must be deterministic. Use the seeded RNG instead.' },
        { object: 'Date', property: 'now', message: 'The sim has no clock. Time comes from ticks.' },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'setTimeout', message: 'The sim has no clock.' },
        { name: 'setInterval', message: 'The sim has no clock.' },
        { name: 'WebSocket', message: 'The sim has no networking.' },
        { name: 'document', message: 'The sim has no rendering.' },
        { name: 'window', message: 'The sim has no rendering.' },
      ],
    },
  },
);
