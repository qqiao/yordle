# Contracts: Fix GHSA-42h4-gpjh-8xhf (Replace @open-wc/eslint-config with Direct Plugins)

## Conclusion

This contract defines the exact manifest/lockfile invariants, ESLint flat-config rule-parity specification, CI verification gates, and file-ownership boundaries required to replace `@open-wc/eslint-config@13.1.0` with direct ESLint plugins and eliminate `domutils@3.2.2` from `qqiao/yordle`.

## 1. Package Manifest & Lockfile Contract (`package.json`, `yarn.lock`, `.yarnrc.yml`)

### Required `devDependencies` Delta

- **Remove:** `"@open-wc/eslint-config": "^13.1.0"`
- **Add:**
  - `"eslint-plugin-import-x": "^4.19.0"` (must resolve a version whose `minimatch` dependency stays `>= 11.0.8`, never `10.x`)
  - `"eslint-plugin-lit": "^2.4.0"`
  - `"eslint-plugin-lit-a11y": "^5.1.1"`
  - `"eslint-plugin-no-only-tests": "^3.4.0"`
- **Do NOT add:** `eslint-plugin-html` (removed to drop `htmlparser2` → `domutils`) or `eslint-plugin-wc` (registered as `wc-export` in `@open-wc/eslint-config@13.1.0` with zero active rules and zero repo references).
- **Keep:** existing `"globals": "^17.9.0"` and all other `dependencies` / `devDependencies`.

### Lockfile Absence & No-Regression Invariants

- **Must NOT exist anywhere in `yarn.lock`:**
  - `domutils@npm:`
  - `htmlparser2@npm:`
  - `eslint-plugin-html@npm:`
  - `@open-wc/eslint-config@npm:`
  - `eslint-plugin-wc@npm:`
- **Must NOT regress in `yarn.lock`:**
  - Every `minimatch@npm:` entry resolves to `>= 11.0.11`.
  - Every `glob@npm:` entry resolves to `>= 14.0.6`.
- **Preserved fields & forbidden artifacts:**
  - `packageManager` remains `"yarn@4.18.0"`.
  - `.yarnrc.yml` (`nodeLinker: node-modules`, `enableGlobalCache: false`) remains untouched.
  - Existing `package.json` `resolutions` remain intact:
    - `"@lit/localize-tools/parse5": "^8.1.1"`
    - `"@parse5/tools/parse5": "^8.1.1"`
    - `"eslint-plugin-lit-a11y/parse5": "^8.1.1"`
    - `"node-gyp/tar": "^8.0.2"`
  - Zero new `resolutions` entries added.
  - Never run `npm install` or create `package-lock.json`.

## 2. ESLint Flat Config Rule-Parity Contract (`eslint.config.mjs`)

### Plugins Registered

Register exactly these four plugins replacing `@open-wc/eslint-config@13.1.0`:
- `lit`: `eslint-plugin-lit`
- `lit-a11y`: `eslint-plugin-lit-a11y`
- `no-only-tests`: `eslint-plugin-no-only-tests`
- `import-x`: `eslint-plugin-import-x`

### Base Rules Preserved from `@open-wc/eslint-config@13.1.0`

Placed after `pluginJs.configs.recommended` and `...tseslint.configs.recommended`, and **before** `eslintConfigPrettier` so Prettier remains authoritative on formatting:

- `languageOptions`:
  - `parserOptions: { ecmaVersion: 'latest', sourceType: 'module' }`
  - `globals: { ...globals.browser }` (plus repo block adding `...globals.node`)
- Core rules:
  - `'arrow-parens': ['error', 'as-needed', { requireForBlockBody: true }]`
  - `'no-underscore-dangle': 'off'`
  - `'no-restricted-syntax'`: `'error'` with exact selectors/messages from `@open-wc/eslint-config@13.1.0`:
    - `ForInStatement`: `'for..in loops iterate over the entire prototype chain, which is virtually never what you want. Use Object.{keys,values,entries}, and iterate over the resulting array.'`
    - `LabeledStatement`: `'Labels are a form of GOTO; using them makes code confusing and hard to maintain and understand.'`
    - `WithStatement`: `'\`with\` is disallowed in strict mode because it makes code impossible to predict and optimize.'`
  - `'class-methods-use-this'`: `['error', { exceptMethods: ['connectedCallback', 'disconnectedCallback', 'performUpdate', 'shouldUpdate', 'firstUpdated', 'update', 'updated', 'createRenderRoot', 'render'] }]`
- Plugin rules:
  - `'no-only-tests/no-only-tests': 'error'`
  - `'import-x/no-unresolved': 'error'` (overridden to `'off'` in repo's `**/*.{js,mjs,cjs,ts,mts}` block, preserving current behavior)
  - `'import-x/extensions': ['error', 'always', { ignorePackages: true }]`
  - `'import-x/no-extraneous-dependencies'`: keep repo's existing rule configuration (preserving `.cjs` devDependencies glob)
  - All 13 `lit/*` rules set to `'error'`:
    - `lit/no-template-bind`
    - `lit/no-duplicate-template-bindings`
    - `lit/no-useless-template-literals`
    - `lit/attribute-value-entities`
    - `lit/binding-positions`
    - `lit/no-invalid-html`
    - `lit/no-value-attribute`
    - `lit/no-invalid-escape-sequences`
    - `lit/no-legacy-template-syntax`
    - `lit/no-private-properties`
    - `lit/no-native-attributes`
    - `lit/no-classfield-shadowing`
    - `lit/lifecycle-super`
  - `...litA11yPlugin.configs.recommended.rules`

### Test / Demo / Story Override Block

Files: `['**/test/**/*.{js,mjs,cjs,ts,mts}', '**/demo/**/*.{js,mjs,cjs,ts,mts}', '**/stories/**/*.{js,mjs,cjs,ts,mts}']`

- `'no-console': 'off'`
- `'no-unused-expressions': 'off'`
- `'class-methods-use-this': 'off'`
- `'lit/no-template-bind': 'off'`
- `'lit/no-duplicate-template-bindings': 'off'`
- `'lit/no-useless-template-literals': 'off'`
- `'lit/binding-positions': 'off'`
- `'lit/no-invalid-html': 'off'`
- `'lit/no-private-properties': 'off'`

### Preserved Repo-Specific Config Blocks

- Existing `ignores` array (`.dev/`, `src/locale-codes.ts`, `src/locales/`, `dist/`, `out-tsc/`, `node_modules/`, `**/*.config.{js,mjs,cjs}`).
- `pluginJs.configs.recommended` and `...tseslint.configs.recommended`.
- `eslintConfigPrettier`.
- `**/*.{js,mjs,cjs,ts,mts}` block (`globals.browser` + `globals.node`, `import-x/no-unresolved: 'off'`, `implicit-arrow-linebreak: 'off'`, `no-unused-vars: 'off'`, `import-x/no-extraneous-dependencies`).
- `**/*.{ts,mts}` block (`no-shadow: 'off'`, `@typescript-eslint/no-unused-vars: 'off'`, `@typescript-eslint/no-explicit-any: 'off'`).

### Intentional Non-Parity Delta

- `eslint-plugin-html` processor (inline `<script>` extraction in `.html` files) is removed.
- Unused `eslint-plugin-wc` (`wc-export` plugin registration with zero enabled rules) is removed.

## 3. Runtime, Tooling & CI Verification Gate Contract

- Zero behavioral, schema, or interface changes to `src/`, `scripts/`, `index.html`, `admin.html`, `.github/workflows/*`, `app.yaml`, or Go code.
- Required command outcomes on `fix/ghsa-42h4-gpjh-8xhf`:

| Gate | Command | Owner | Acceptance Contract |
| --- | --- | --- | --- |
| Immutable Install | `yarn install --immutable` | `T1` + Leader | Exits `0`; lockfile matches manifest |
| High+ Audit (CI gate) | `yarn npm audit --all --recursive --severity high` | `T1` + Leader | Exits `0`; zero high/critical advisories |
| Moderate+ Audit (informational) | `yarn npm audit --all --recursive --severity moderate` | `T1` + Leader | Output recorded; zero `domutils` advisories (only out-of-scope `#201`/`#198` may remain) |
| Tooling Regression Test | `yarn test:tooling` | `T1` + Leader | Exits `0`; includes `test/tooling/eslint-config.test.mjs` |
| Frontend Lint | `yarn lint` | `T1` + Leader | Exits `0` (`lint:filenames`, `eslint .`, `prettier --check`) |
| Typecheck | `yarn typecheck` | `T1` + Leader | Exits `0` (`tsc --noEmit`) |
| Full Test Suite | `CLOUDSDK_CORE_PROJECT=local-test yarn test` | `T1` + Leader | Exits `0` (`test:frontend`, `test:tooling`, Go `-race` tests) |
| Production Build | `CLOUDSDK_CORE_PROJECT=local-test yarn build` | `T1` + Leader | Exits `0` (`clean`, `i18n:build`, `vite build`, copy) |
| Go Vet | `go vet ./...` | Leader | Exits `0` |
| Staticcheck | `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...` | Leader | Exits `0` |
| Go Vulnerability Scan | `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` | Leader | Exits `0` |

## 4. Task Isolation & File-Ownership Contract

| Task ID | Owned Files (Writable) | Forbidden / Read-Only Files |
| --- | --- | --- |
| `T1` | `package.json`, `yarn.lock`, `eslint.config.mjs`, `test/tooling/eslint-config.test.mjs` | `.github/**`, `src/**`, `scripts/**`, `go.mod`, `go.sum`, `*.go`, `.yarnrc.yml`, `.node-version`, `.go-version`, `spec/**`, `index.html`, `admin.html`, `package-lock.json` |
