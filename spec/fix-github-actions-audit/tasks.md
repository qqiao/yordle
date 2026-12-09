# Task Breakdown: Fix GitHub Actions Audit Failures

## Task T1: Resolve high-severity frontend/Node dependency vulnerabilities

**Description:** Update JS/Node dependencies in `package.json` and `yarn.lock` on a fresh coder branch off `fix/github-actions-audit` so `yarn npm audit --all --recursive --severity high` exits `0` without breaking linting, typechecking, tests, or the production Vite/Gulp build.

**Acceptance criteria:**
- [ ] Baseline failure captured before edits (`yarn npm audit --all --recursive --severity high` fails on `source-map-js`, `vite`, `cross-spawn`, `undici`, and `tar`).
- [ ] `source-map-js >= 1.2.2`, `vite >= 8.2.4`, `cross-spawn >= 7.1.0` (e.g. `7.1.2`), `undici >= 8.12.2` (e.g. `8.12.3`), and `tar >= 8.0.2` (plus any other high/critical advisories active at execution time) are resolved using the checked-in Yarn `4.18.0`; upgrade `node-gyp` natively if a release supporting `tar@^8` exists, otherwise add scoped `resolutions` in `package.json` while preserving existing `@xmldom/xmldom` and `lit` resolutions.
- [ ] `yarn install --immutable` exits `0`; no `package-lock.json`, no `.github/` or source/test edits, and no incidental toolchain or unrelated dependency bumps.
- [ ] `yarn npm audit --all --recursive --severity high` exits `0`.
- [ ] `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` all exit `0`.
- [ ] Security check results (resolved GHSAs + any residual `resolutions` pins) and before/after build output/bundle comparison reported on the sub-issue.

**Verification:**
- [ ] Baseline (before edit): `yarn npm audit --all --recursive --severity high` (non-zero exit with listed advisories)
- [ ] Install check: `yarn install --immutable`
- [ ] Audit check: `yarn npm audit --all --recursive --severity high`
- [ ] Quality & build checks: `yarn lint && yarn typecheck && CLOUDSDK_CORE_PROJECT=local-test yarn test && CLOUDSDK_CORE_PROJECT=local-test yarn build`
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `package.json` and `yarn.lock`

**Dependencies:** None (ready immediately after Reviewer approves planning SHA)

**Files likely touched:**
- `package.json`
- `yarn.lock`

**Estimated scope:** Small (2 files)

---

## Task T2: Resolve Go module vulnerability and verify Go security/quality checks

**Description:** Update Go module dependencies in `go.mod` and `go.sum` on a fresh coder branch off `fix/github-actions-audit` to upgrade `go.opentelemetry.io/otel/trace` to `>=v1.47.0` (resolving `GHSA-q7gw-24fr-5p69`) and ensure `govulncheck`, `go vet`, `staticcheck`, and emulator-backed integration tests all pass cleanly.

**Acceptance criteria:**
- [ ] Baseline captured before edits (`go list -m go.opentelemetry.io/otel/trace` showing `v1.45.0` and baseline `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` output).
- [ ] `go.opentelemetry.io/otel/trace` (and aligned `go.opentelemetry.io/otel/*` indirect modules as required by `go mod tidy`) upgraded to `>=v1.47.0`, plus any other module flagged by `govulncheck`.
- [ ] `go.mod` preserves `go 1.26.0` and `toolchain go1.26.6` (matching `.go-version`); `go mod tidy` produces no further diff; no `.github/` or Go source/test edits.
- [ ] `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` exits `0` with zero vulnerabilities.
- [ ] `go vet ./...`, `GOTOOLCHAIN=go1.26.6 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`, and `CLOUDSDK_CORE_PROJECT=local-test yarn test` (emulator-backed `go test -race -count=1 ./...`) all exit `0`.
- [ ] Security check results (`govulncheck` + `GHSA-q7gw-24fr-5p69` resolution) and performance note (test timing or why runtime benchmarking is inapplicable) reported on the sub-issue.

**Verification:**
- [ ] Baseline (before edit): `go list -m go.opentelemetry.io/otel/trace` and `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] Tidiness check: `go mod tidy && git diff --exit-code`
- [ ] Security check: `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] Quality & test checks: `go vet ./... && GOTOOLCHAIN=go1.26.6 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./... && CLOUDSDK_CORE_PROJECT=local-test yarn test`
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `go.mod` and `go.sum`

**Dependencies:** None (ready immediately after Reviewer approves planning SHA; parallel with `T1`)

**Files likely touched:**
- `go.mod`
- `go.sum`

**Estimated scope:** Small (2 files)

---

## Integration Checkpoint (Leader-Owned, After `T1` and `T2`)

- [ ] Both `T1` and `T2` individually reviewed, verified, merged serially into `fix/github-actions-audit`, and coder branches deleted.
- [ ] Full `.github/workflows/build.yml` verification suite passes on final `fix/github-actions-audit` tip (`go vet`, `staticcheck`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`, `yarn npm audit --all --recursive --severity high`, `govulncheck`).
- [ ] `git diff origin/main..fix/github-actions-audit -- .github/` is empty.
- [ ] GitHub Actions `build` workflow succeeds on `fix/github-actions-audit`.
