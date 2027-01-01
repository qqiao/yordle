# Spec: Fix GHSA-42h4-gpjh-8xhf by Replacing @open-wc/eslint-config with Direct Plugins — V1

## Conclusion & Confirmed Intent

- **Outcome:** Completely remove vulnerable `domutils@3.2.2` (and its sole parent chain `@open-wc/eslint-config@13.1.0` → `eslint-plugin-html@8.1.4` → `htmlparser2@10.1.0`) from `yarn.lock` on branch `fix/ghsa-42h4-gpjh-8xhf` by replacing `@open-wc/eslint-config` with direct ESLint plugin dependencies, resolving Dependabot alerts `#197` (High, `GHSA-42h4-gpjh-8xhf`), `#196` (Medium, `GHSA-pvqx-4ghw-x6gp`), and `#194` (Medium, `GHSA-qx47-vpjg-465w`) with zero new `package.json` `resolutions`.
- **User / Why now:** Yordle maintainers; CI's `yarn npm audit --all --recursive --severity high` gate is blocked by High-severity alert `#197`, and upstream `eslint-plugin-html@8.2.1` / `@open-wc/eslint-config@13.1.0` still depend on `htmlparser2@^10.0.0` → `domutils@^3.2.2` (with no `3.x` patch).
- **Confirmed decisions (from Reviewer Qian Qiao on `QQ-44`):**
  1. Overall working branch is `fix/ghsa-42h4-gpjh-8xhf` created from `main` (`5ca8c56a5b587d6cc6dee255cf75690e21240ecc`).
  2. Remediation strategy is `replace-open-wc`: replace `@open-wc/eslint-config` with direct ESLint plugins and drop `eslint-plugin-html` (plus unused `eslint-plugin-wc`).
  3. Keep `.github/workflows/build.yml` unchanged and make no unrequested changes to application code or Go toolchain.
- **Out of Scope (Deferred):**
  - Inline `<script>` linting inside `.html` files (`index.html`, `admin.html`) — deferred unless a non-`domutils` HTML linter is desired in a follow-up.
  - Unrelated open Medium Dependabot alerts `#201` (`minimatch@11.0.11`, PR `#141`) and `#198` (`tar@8.1.5`).
  - Merging `fix/ghsa-42h4-gpjh-8xhf` into `main` (requires separate user direction).

## Objective & Advisory Inventory

### Target `domutils@3.2.2` Dependabot Alerts on `qqiao/yordle` (`main`)

All three alerts share the exact same transitive `devDependencies` chain in `yarn.lock`:
`@open-wc/eslint-config@13.1.0` → `eslint-plugin-html@8.1.4` → `htmlparser2@10.1.0` → `domutils@3.2.2`

| Alert # | GHSA ID | CVE ID | Severity | Package | Current in `yarn.lock` | Patched Range | Summary |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `#197` | `GHSA-42h4-gpjh-8xhf` | `CVE-2026-145165` | High | `domutils` | `3.2.2` | `>= 4.1.0` (or removed) | Excessive CPU use in `removeSubsets()` on deeply nested or wide documents |
| `#196` | `GHSA-pvqx-4ghw-x6gp` | — | Medium | `domutils` | `3.2.2` | `>= 4.1.0` (or removed) | Quadratic-time position comparison for deeply nested nodes |
| `#194` | `GHSA-qx47-vpjg-465w` | — | Medium | `domutils` | `3.2.2` | `>= 4.1.0` (or removed) | Quadratic-time `find()` / `findAll()` on deeply nested documents |

### Out-of-Scope Open Alerts on `qqiao/yordle` (`main`)

| Alert # | GHSA ID | Severity | Package | Version | Scope | Note |
| --- | --- | --- | --- | --- | --- | --- |
| `#201` | `GHSA-p9q2-3w37-w9wr` | Medium | `minimatch` | `11.0.11` | `development` | Tracked separately by Dependabot PR `#141` |
| `#198` | `GHSA-4fq2-59rh-c7cw` | Medium | `tar` | `8.1.5` | `runtime` | Separate package/advisory; not part of `QQ-44` |

## Tech Stack

- **Node.js / Package Manager:** Node.js `24.19.0` (`.node-version`), Yarn `4.18.0` (vendored at `.yarn/releases/yarn-4.18.0.cjs`, `nodeLinker: node-modules`, `enableGlobalCache: false`).
- **Lint / Format / Typecheck:** ESLint `^10.16.0`, `@eslint/js ^10.0.1`, `typescript-eslint ^8.75.0`, `eslint-config-prettier ^10.1.8`, `globals ^17.9.0`, Prettier `^3.9.6`, TypeScript `npm:@typescript/typescript6@^6.0.2`.
- **Direct ESLint Plugins (replacing `@open-wc/eslint-config@^13.1.0`):** `eslint-plugin-import-x ^4.19.0`, `eslint-plugin-lit ^2.4.0`, `eslint-plugin-lit-a11y ^5.1.1`, `eslint-plugin-no-only-tests ^3.4.0`.
- **Application / Backend:** Lit `^3.3.3`, `@material/web ^2.5.0`, Vite `^8.4.1`, Go `1.26.12` (unchanged).

## Commands

```sh
# Immutable install check
yarn install --immutable

# Security audits (high matches .github/workflows/build.yml gate; moderate recorded for transparency)
yarn npm audit --all --recursive --severity high
yarn npm audit --all --recursive --severity moderate

# Lint, format, and typecheck
yarn lint
yarn typecheck

# Test and build
yarn test:tooling
CLOUDSDK_CORE_PROJECT=local-test yarn test
CLOUDSDK_CORE_PROJECT=local-test yarn build

# Go checks (Leader final verification checkpoint)
go vet ./...
GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...
```

## Project Structure

- `package.json` — direct `devDependencies` manifest (remove `@open-wc/eslint-config`, add 4 direct plugins; preserve existing `resolutions` and `packageManager`).
- `yarn.lock` — Yarn `4.18.0` lockfile (must contain zero entries for `domutils`, `htmlparser2`, `eslint-plugin-html`, `@open-wc/eslint-config`, `eslint-plugin-wc`).
- `eslint.config.mjs` — ESLint flat config composing direct plugins with exact rule parity to `@open-wc/eslint-config@13.1.0` (minus `eslint-plugin-html` and unused `wc-export`).
- `test/tooling/eslint-config.test.mjs` — `node:test` regression suite executed by `yarn test:tooling`.
- `src/`, `scripts/`, `.github/workflows/build.yml`, `index.html`, `admin.html` — unchanged read-only files.
- `spec/fix-ghsa-42h4-gpjh-8xhf/` — Spec-Kit planning documents for `QQ-44`.

## Code Style

Follow existing ESM flat-config conventions in `eslint.config.mjs` (Prettier formatting, single quotes, trailing commas, explicit plugin imports, `eslintConfigPrettier` placed after semantic plugin rules and before repo-specific overrides):

```js
import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import-x';
import litPlugin from 'eslint-plugin-lit';
import litA11yPlugin from 'eslint-plugin-lit-a11y';
import noOnlyTestsPlugin from 'eslint-plugin-no-only-tests';
import eslintConfigPrettier from 'eslint-config-prettier';

export default [
  // ignores, pluginJs.configs.recommended, ...tseslint.configs.recommended,
  // direct plugin rules (exact @open-wc/eslint-config@13.1.0 parity),
  // test/demo/story overrides, eslintConfigPrettier, repo-specific overrides
];
```

Tooling tests live in `test/tooling/` using kebab-case `*.test.mjs` filenames and `node:test` + `node:assert/strict`.

## Testing Strategy

Use red-green TDD via `test/tooling/eslint-config.test.mjs` (automatically executed by `yarn test:tooling`):

1. **Red baseline (before modifying `package.json`, `yarn.lock`, or `eslint.config.mjs`):**
   - `yarn npm audit --all --recursive --severity high` fails citing `GHSA-42h4-gpjh-8xhf` (`domutils@3.2.2`).
   - `node --test test/tooling/eslint-config.test.mjs` fails because `@open-wc/eslint-config`, `eslint-plugin-html`, `htmlparser2`, `domutils`, and `eslint-plugin-wc` are still present in `package.json` / `yarn.lock`.
2. **Green verification (after migration):**
   - Manifest/lockfile assertions confirm zero entries for `@open-wc/eslint-config`, `eslint-plugin-html`, `htmlparser2`, `domutils`, and `eslint-plugin-wc`, and no regression of `minimatch` (`>= 11.0.11`) or `glob` (`>= 14.0.6`).
   - Programmatic ESLint API checks (`new ESLint()` + `lintText()`) verify retained rule families (`lit/*`, `lit-a11y/*`, `import-x/*`, `no-only-tests/*`, `class-methods-use-this`, `no-restricted-syntax`) catch known violations in source snippets and allow valid Lit component and test patterns (including relaxed rules under `test/`).

## Boundaries

- **Always:**
  - Use Yarn `4.18.0` via the vendored release (`.yarn/releases/yarn-4.18.0.cjs`).
  - Preserve existing `package.json` `resolutions` (`@lit/localize-tools/parse5`, `@parse5/tools/parse5`, `eslint-plugin-lit-a11y/parse5`, `node-gyp/tar`) and `packageManager: "yarn@4.18.0"`.
  - Follow red-green TDD, report security checks, and report lint/install/test timing or explain inapplicable performance checks.
- **Ask first:**
  - Any change to `.github/workflows/build.yml` or CI gates.
  - Adding any new entry to `package.json` `resolutions`.
  - Relaxing or dropping any active ESLint rule beyond `eslint-plugin-html` and unused `wc-export`.
  - Modifying any file under `src/`, `scripts/`, `index.html`, `admin.html`, or Go code.
- **Never:**
  - Run `npm install` or create `package-lock.json`.
  - Attempt to fix unrelated Dependabot alerts `#201` (`minimatch`) or `#198` (`tar`).
  - Alter runtime application behavior.
  - Merge `fix/ghsa-42h4-gpjh-8xhf` into `main` without separate user direction.

## Success Criteria

- [ ] `package.json` omits `@open-wc/eslint-config` and declares direct `devDependencies` for `eslint-plugin-import-x`, `eslint-plugin-lit`, `eslint-plugin-lit-a11y`, and `eslint-plugin-no-only-tests` (without `eslint-plugin-html` or `eslint-plugin-wc`).
- [ ] `yarn.lock` contains zero entries for `@open-wc/eslint-config`, `eslint-plugin-html`, `htmlparser2`, `domutils`, or `eslint-plugin-wc`.
- [ ] `yarn.lock` does not regress `minimatch` below `11.0.11` or `glob` below `14.0.6`.
- [ ] Existing `package.json` `resolutions` and `.yarnrc.yml` remain unchanged; zero new `resolutions` added; zero `package-lock.json`.
- [ ] `eslint.config.mjs` matches every JS/TS rule from `@open-wc/eslint-config@13.1.0` per `contracts.md`.
- [ ] `test/tooling/eslint-config.test.mjs` demonstrates red-before / green-after and passes under `yarn test:tooling`.
- [ ] `yarn install --immutable`, `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` all exit `0` (plus `go vet`, `staticcheck`, and `govulncheck` at Leader Checkpoint 2).

## Open Questions

None.
