# Tasks: Fix GHSA-42h4-gpjh-8xhf (Replace @open-wc/eslint-config with Direct Plugins)

Task list target: Multica issue `QQ-44` (sub-issue created upon Reviewer approval of planning SHA)  
Source spec: `spec/fix-ghsa-42h4-gpjh-8xhf/spec.md`  
Plan: `spec/fix-ghsa-42h4-gpjh-8xhf/plan.md`  
Contracts: `spec/fix-ghsa-42h4-gpjh-8xhf/contracts.md`

---

## Task T1: Replace `@open-wc/eslint-config` with direct ESLint plugins and add config/lockfile regression test

**Description:** On a dedicated coder branch off the approved `fix/ghsa-42h4-gpjh-8xhf` planning SHA, remove `@open-wc/eslint-config` from `package.json`, add direct `devDependencies` (`eslint-plugin-import-x`, `eslint-plugin-lit`, `eslint-plugin-lit-a11y`, `eslint-plugin-no-only-tests`), refresh `yarn.lock` with Yarn `4.18.0` (eliminating `domutils`, `htmlparser2`, `eslint-plugin-html`, `@open-wc/eslint-config`, and `eslint-plugin-wc` with zero new `resolutions`), migrate `eslint.config.mjs` to exact rule parity per `contracts.md`, and add `test/tooling/eslint-config.test.mjs` following red-green TDD.

**Acceptance criteria:**
- [ ] Red baseline captured before migration: `yarn npm audit --all --recursive --severity high` fails on `GHSA-42h4-gpjh-8xhf` (`domutils@3.2.2`), and `node --test test/tooling/eslint-config.test.mjs` fails against the unmodified `package.json` / `yarn.lock`.
- [ ] `package.json` removes `@open-wc/eslint-config` and adds `"eslint-plugin-import-x": "^4.19.0"`, `"eslint-plugin-lit": "^2.4.0"`, `"eslint-plugin-lit-a11y": "^5.1.1"`, and `"eslint-plugin-no-only-tests": "^3.4.0"` without adding `eslint-plugin-html`, `eslint-plugin-wc`, or any new `resolutions` entry; existing `resolutions` and `packageManager: "yarn@4.18.0"` remain intact; no `package-lock.json` created.
- [ ] `yarn.lock` contains zero entries for `domutils@npm:`, `htmlparser2@npm:`, `eslint-plugin-html@npm:`, `@open-wc/eslint-config@npm:`, or `eslint-plugin-wc@npm:`, and does not regress `minimatch` (`>= 11.0.11`) or `glob` (`>= 14.0.6`).
- [ ] `eslint.config.mjs` registers `lit`, `lit-a11y`, `no-only-tests`, and `import-x` directly with exact rule parity to `@open-wc/eslint-config@13.1.0` (including test/demo/story overrides and `eslintConfigPrettier` ordering) as specified in `contracts.md`.
- [ ] `test/tooling/eslint-config.test.mjs` verifies manifest/lockfile absence & no-regression invariants and programmatically exercises ESLint (`new ESLint()`) across retained rule families (`lit/*`, `lit-a11y/*`, `import-x/*`, `no-only-tests/*`, `class-methods-use-this`, `no-restricted-syntax`) and test overrides, passing under `yarn test:tooling`.
- [ ] All checks exit `0`: `yarn install --immutable`, `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` (also record `yarn npm audit --all --recursive --severity moderate` output for transparency on out-of-scope `#201`/`#198`).
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `package.json`, `yarn.lock`, `eslint.config.mjs`, and `test/tooling/eslint-config.test.mjs`; submission includes TDD red/green evidence, security check summary, and lint/test/build timing comparison (or explanation).

**Verification:**
- [ ] Red baseline: `yarn npm audit --all --recursive --severity high` and `node --test test/tooling/eslint-config.test.mjs`
- [ ] Lockfile invariant check: grep `yarn.lock` for `domutils|htmlparser2|eslint-plugin-html|@open-wc/eslint-config|eslint-plugin-wc` (expect zero matches) and verify `minimatch` / `glob` versions
- [ ] Install & audits: `yarn install --immutable && yarn npm audit --all --recursive --severity high` (plus informational `--severity moderate`)
- [ ] Quality, test & build: `yarn lint && yarn typecheck && CLOUDSDK_CORE_PROJECT=local-test yarn test && CLOUDSDK_CORE_PROJECT=local-test yarn build`
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD`

**Dependencies:** Reviewer approval of planning SHA on `fix/ghsa-42h4-gpjh-8xhf`

**Files likely touched:**
- `package.json`
- `yarn.lock`
- `eslint.config.mjs`
- `test/tooling/eslint-config.test.mjs`

**Estimated scope:** Medium (4 files)

---

## Integration & Finalization Checkpoints (Leader-Owned, After `T1`)

- [ ] **Checkpoint 1:** Leader reviews `T1` with `code-review-and-quality` and `doubt-driven-development`, runs checks directly, merges into `fix/ghsa-42h4-gpjh-8xhf`, and deletes the coder branch locally and on `origin`.
- [ ] **Checkpoint 2:** Leader runs the full `.github/workflows/build.yml` command sequence locally (`go vet ./...`, `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, `CLOUDSDK_CORE_PROJECT=local-test yarn build`, `yarn npm audit --all --recursive --severity high`, `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`) plus informational `yarn npm audit --all --recursive --severity moderate` on the final `fix/ghsa-42h4-gpjh-8xhf` tip, posts the summary report on `QQ-44`, and moves `QQ-44` to `in_review`.
