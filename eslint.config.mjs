// @ts-check
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
import { builtinModules } from 'node:module';

// `buffer` and `events` stay importable: the SDK depends on their npm packages, which browser
// bundlers resolve to while Node keeps its own built-ins.
const nodeBuiltins = builtinModules
  .filter((name) => !name.startsWith('_') && name !== 'buffer' && name !== 'events')
  .flatMap((name) => [name, `node:${name}`]);
const nodeOnlyPackages = [
  'ws',
  'undici',
  'https-proxy-agent',
  'proxy-from-env',
  'yauzl',
  '@limrun/xdelta3-wasm',
];
const browserSafeMessage =
  'The SDK must bundle for browsers: import Node built-ins from src/internal/node-builtins.ts and WebSockets from src/internal/ws.ts.';

export default tseslint.config(
  {
    ignores: ['**/dist/', '**/node_modules/', 'packages/xdelta3-wasm/native/xdelta/**'],
  },
  {
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { sourceType: 'module' },
    },
    files: ['**/*.ts', '**/*.mts', '**/*.cts', '**/*.js', '**/*.mjs', '**/*.cjs'],
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'unused-imports': unusedImports,
    },
    rules: {
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@limrun/api(/.*)?',
              message: 'Use a relative import, not a package import.',
            },
          ],
        },
      ],
    },
  },
  {
    // The SDK must bundle for browsers. Code there reaches Node's built-ins through
    // src/internal/node-builtins.ts and WebSockets through src/internal/ws.ts, which browser bundles
    // swap for stand-ins. Files listed in ignores are themselves swapped whole for a .browser.ts twin.
    files: ['src/**/*.ts'],
    ignores: [
      'src/**/*.test.ts',
      'src/**/*.browser.ts',
      'src/internal/node-builtins.ts',
      'src/internal/ws.ts',
      'src/internal/proxy-transport.ts',
      'src/app-archive.ts',
      'src/folder-sync.ts',
      'src/folder-sync-watcher.ts',
    ],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [...nodeBuiltins, ...nodeOnlyPackages].map((name) => ({
            name,
            allowTypeImports: true,
            message: browserSafeMessage,
          })),
          patterns: [
            {
              regex: '^@limrun/api(/.*)?',
              message: 'Use a relative import, not a package import.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'Buffer',
          message: "Import it: `import { Buffer } from 'buffer'`. Browsers have no global Buffer.",
        },
      ],
    },
  },
  {
    files: ['tests/**', 'examples/**', 'packages/**'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
);
