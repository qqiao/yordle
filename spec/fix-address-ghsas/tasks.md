# Tasks: Address Open GitHub Security Advisories (GHSAs)

Task list target: Multica issue `QQ-16` (sub-issue created upon Reviewer approval of planning SHA)  
Source spec: `spec/fix-address-ghsas/spec.md`  
Plan: `spec/fix-address-ghsas/plan.md`  
Contracts: `spec/fix-address-ghsas/contracts.md`

---

## Task T1: Upgrade npm devDependencies to resolve open `glob` and `minimatch` GHSAs

**Description:** Update the vulnerable `devDependencies` (`rimraf`, `eslint`, `typescript-eslint`) and transitive lockfile dependencies (`@eslint/config-array`, `eslint-plugin-import-x`, `glob`, `minimatch`) in `package.json` and `yarn.lock` on a dedicated coder branch from the approved `fix/address-ghsas` planning SHA, using Yarn `4.18.0` native upgrades without adding new `resolutions` entries, so all 4 open medium GHSAs (`#176`, `#177`, `#190`, `#191`) are eliminated and the full frontend audit, lint, typecheck, test, and build suite passes.

**Acceptance criteria:**
- [ ] Failing baseline captured before edits (`yarn npm audit --all --recursive --severity moderate` showing the active advisories and `glob@13.0.6` / `minimatch@10.2.6` in `yarn.lock`).
- [ ] Direct `devDependencies` and `yarn.lock` upgraded natively using Yarn `4.18.0` (`rimraf >= 6.1.4`, `eslint >= 10.16.0`, `typescript-eslint >= 8.75.0`, plus lockfile refresh of `@eslint/config-array >= 0.23.7` and `eslint-plugin-import-x >= 4.19.0`).
- [ ] Every `glob@npm:` entry in `yarn.lock` resolves to `>= 14.0.6` (zero `<= 14.0.5` copies) and every `minimatch@npm:` entry resolves to `>= 11.0.8` (zero `<= 11.0.7` copies).
- [ ] `packageManager` (`yarn@4.18.0`) and existing `resolutions` (`@xmldom/xmldom`, `lit`, `node-gyp/tar`) remain intact; zero new `resolutions` entries added; no `package-lock.json` created.
- [ ] All verification commands exit `0`: `yarn install --immutable`, `yarn npm audit --all --recursive --severity moderate`, `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` (also capture `yarn npm audit --all --recursive --severity low` output).
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `package.json` and `yarn.lock`.
- [ ] TDD/security/performance report posted on the coder sub-issue (baseline failing audit vs. passing audit/suite, resolved GHSAs & lockfile versions, `yarn build` / `yarn test` timing comparison or explanation).

**Verification:**
- [ ] Baseline (before edit): `yarn npm audit --all --recursive --severity moderate`
- [ ] Lockfile invariant check: inspect all `glob@npm:` and `minimatch@npm:` entries in `yarn.lock`
- [ ] Install & audits: `yarn install --immutable && yarn npm audit --all --recursive --severity moderate && yarn npm audit --all --recursive --severity high`
- [ ] Quality, test & build: `yarn lint && yarn typecheck && CLOUDSDK_CORE_PROJECT=local-test yarn test && CLOUDSDK_CORE_PROJECT=local-test yarn build`
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD`

**Dependencies:** Reviewer approval of the planning SHA on `fix/address-ghsas`

**Files likely touched:**
- `package.json`
- `yarn.lock`

**Estimated scope:** Small (2 files)

---

## Integration & Finalization Checkpoints (Leader-Owned, After `T1`)

- [ ] **Checkpoint 1:** `T1` reviewed with `code-review-and-quality` and `doubt-driven-development`, merged into `fix/address-ghsas`, and coder branch deleted locally and on `origin`.
- [ ] **Checkpoint 2:** Full `.github/workflows/build.yml` suite (`go vet ./...`, `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, `CLOUDSDK_CORE_PROJECT=local-test yarn build`, `yarn npm audit --all --recursive --severity high`, `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`) plus `yarn npm audit --all --recursive --severity moderate` pass on final `fix/address-ghsas` tip, and GitHub Actions `build` workflow passes.
- [ ] **Checkpoint 3:** GitHub inbox notification thread `24713586325` marked read (`PATCH`) and done (`DELETE`) and verified cleared; comprehensive GHSA summary report posted on `QQ-16`; `QQ-16` moved to `in_review`.
