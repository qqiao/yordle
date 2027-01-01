import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import-x';
import litPlugin from 'eslint-plugin-lit';
import litA11yPlugin from 'eslint-plugin-lit-a11y';
import noOnlyTestsPlugin from 'eslint-plugin-no-only-tests';
import eslintConfigPrettier from 'eslint-config-prettier';

const noExtraneousDependencies = [
  'error',
  {
    devDependencies: [
      '**/test/**/*.{html,js,mjs,ts}',
      '**/stories/**/*.{html,js,mjs,ts}',
      '**/demo/**/*.{html,js,mjs,ts}',
      '**/*.config.{html,js,mjs,ts,cjs}',
      '**/*.conf.{html,js,mjs,ts,cjs}',
      '**/.storybook/*.{html,js,mjs,cjs,ts}',
    ],
  },
];

export default [
  {
    ignores: [
      '.dev/',
      'src/locale-codes.ts',
      'src/locales/',
      'dist/',
      'out-tsc/',
      'node_modules/',
      '**/*.config.js',
      '**/*.config.mjs',
      '**/*.config.cjs',
    ],
  },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  // Rules formerly provided by @open-wc/eslint-config@13.1.0, which pulled in a
  // vulnerable domutils release through eslint-plugin-html.
  {
    languageOptions: {
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      lit: litPlugin,
      'lit-a11y': litA11yPlugin,
      'no-only-tests': noOnlyTestsPlugin,
      'import-x': importPlugin,
    },
    rules: {
      'arrow-parens': ['error', 'as-needed', { requireForBlockBody: true }],
      'no-underscore-dangle': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ForInStatement',
          message:
            'for..in loops iterate over the entire prototype chain, which is virtually never what you want. Use Object.{keys,values,entries}, and iterate over the resulting array.',
        },
        {
          selector: 'LabeledStatement',
          message:
            'Labels are a form of GOTO; using them makes code confusing and hard to maintain and understand.',
        },
        {
          selector: 'WithStatement',
          message:
            '`with` is disallowed in strict mode because it makes code impossible to predict and optimize.',
        },
      ],
      'class-methods-use-this': [
        'error',
        {
          exceptMethods: [
            // Web component lifecycle
            'connectedCallback',
            'disconnectedCallback',
            // LitElement lifecycle
            'performUpdate',
            'shouldUpdate',
            'firstUpdated',
            'update',
            'updated',
            'createRenderRoot',
            'render',
          ],
        },
      ],

      'no-only-tests/no-only-tests': 'error',

      'import-x/no-unresolved': 'error',
      'import-x/extensions': ['error', 'always', { ignorePackages: true }],
      'import-x/no-extraneous-dependencies': noExtraneousDependencies,

      'lit/no-template-bind': 'error',
      'lit/no-duplicate-template-bindings': 'error',
      'lit/no-useless-template-literals': 'error',
      'lit/attribute-value-entities': 'error',
      'lit/binding-positions': 'error',
      'lit/no-invalid-html': 'error',
      'lit/no-value-attribute': 'error',
      'lit/no-invalid-escape-sequences': 'error',
      'lit/no-legacy-template-syntax': 'error',
      'lit/no-private-properties': 'error',
      'lit/no-native-attributes': 'error',
      'lit/no-classfield-shadowing': 'error',
      'lit/lifecycle-super': 'error',

      ...litA11yPlugin.configs.recommended.rules,
    },
  },
  {
    files: [
      '**/test/**/*.{js,mjs,cjs,ts,mts}',
      '**/demo/**/*.{js,mjs,cjs,ts,mts}',
      '**/stories/**/*.{js,mjs,cjs,ts,mts}',
    ],
    rules: {
      'no-console': 'off',
      'no-unused-expressions': 'off',
      'class-methods-use-this': 'off',
      'lit/no-template-bind': 'off',
      'lit/no-duplicate-template-bindings': 'off',
      'lit/no-useless-template-literals': 'off',
      'lit/binding-positions': 'off',
      'lit/no-invalid-html': 'off',
      'lit/no-private-properties': 'off',
    },
  },
  eslintConfigPrettier,
  {
    files: ['**/*.{js,mjs,cjs,ts,mts}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'import-x/no-unresolved': 'off',
      'implicit-arrow-linebreak': 'off',
      'no-unused-vars': 'off',

      'import-x/no-extraneous-dependencies': noExtraneousDependencies,
    },
  },
  {
    files: ['**/*.{ts,mts}'],
    rules: {
      'no-shadow': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off', // Disable for now to fix store.ts issue easily
    },
  },
];
