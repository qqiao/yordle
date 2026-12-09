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

## Task T2: Resolve Go module & standard-library vulnerabilities via module updates and coordinated Go 1.26.12 patch bump

**Description:** Update Go module dependencies in `go.mod` and `go.sum` (already implemented on `fix/github-actions-audit-t2` commit `99945df7d177eb9c524c9db66e0c942bc494389d` with `go.opentelemetry.io/otel/trace v1.47.0`, `golang.org/x/net v0.62.0`, `golang.org/x/crypto v0.59.0`) and apply the coordinated Go `1.26.6` → `1.26.12` toolchain patch update across `go.mod`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml` (1-line `GOTOOLCHAIN` pin ONLY), and `README.md` on the same coder branch (`fix/github-actions-audit-t2`) so `govulncheck`, `go vet`, `staticcheck`, and emulator-backed integration tests all exit `0`.

**Acceptance criteria:**
- [ ] Baseline captured before edits (`go list -m go.opentelemetry.io/otel/trace` showing `v1.45.0` and baseline `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` output).
- [ ] `go.opentelemetry.io/otel/trace` (and aligned `go.opentelemetry.io/otel/*` indirect modules as required by `go mod tidy`) upgraded to `>=v1.47.0`, plus any other module flagged by `govulncheck` (`golang.org/x/net >= v0.62.0`, `golang.org/x/crypto >= v0.59.0`).
- [ ] Coordinated Go `1.26.12` patch update applied atomically:
  - `go.mod` preserves `go 1.26.0` and sets `toolchain go1.26.12`; `go mod tidy` produces no further diff.
  - `.go-version` is set to `1.26.12` (matching `go.mod` `toolchain`).
  - `scripts/setup-dev.sh` updates `GO_SHA256` to `625e6b3f7170876645a980a9c5813c1bba8b3182ba2d06f002b8dcbb599b9f1f` (verified from `https://go.dev/dl/?mode=json&include=all` for `go1.26.12.linux-amd64.tar.gz`) and passes `bash -n scripts/setup-dev.sh`.
  - `.github/workflows/build.yml` diff is strictly the 1-line `GOTOOLCHAIN=go1.26.6` → `GOTOOLCHAIN=go1.26.12` change on the Staticcheck step (zero audit-gate or workflow-logic changes).
  - `README.md` updates `Go 1.26.6` → `Go 1.26.12` in the pinned tools list.
- [ ] `GOTOOLCHAIN=go1.26.12 go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` exits `0` with zero vulnerabilities.
- [ ] `GOTOOLCHAIN=go1.26.12 go vet ./...`, `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`, and `GOTOOLCHAIN=go1.26.12 CLOUDSDK_CORE_PROJECT=local-test yarn test` (emulator-backed `go test -race -count=1 ./...`) all exit `0`.
- [ ] Security check results (`govulncheck` + `GHSA-q7gw-24fr-5p69` and Go stdlib CVE resolution) and performance note (test timing or why runtime benchmarking is inapplicable) reported on the sub-issue.

**Verification:**
- [ ] Baseline (before edit): `go list -m go.opentelemetry.io/otel/trace` and `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] Syntax & tidiness checks: `bash -n scripts/setup-dev.sh && go mod tidy && git diff --exit-code`
- [ ] Security check: `GOTOOLCHAIN=go1.26.12 go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] Quality & test checks: `GOTOOLCHAIN=go1.26.12 go vet ./... && GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./... && GOTOOLCHAIN=go1.26.12 CLOUDSDK_CORE_PROJECT=local-test yarn test`
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `go.mod`, `go.sum`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml`, and `README.md`

**Dependencies:** None for module remediation; Go `1.26.12` patch edits require Reviewer approval of the revised V1.1 planning SHA (disjoint from `T1`).

**Files likely touched:**
- `go.mod`
- `go.sum`
- `.go-version`
- `scripts/setup-dev.sh`
- `.github/workflows/build.yml` (1-line `GOTOOLCHAIN` pin ONLY)
- `README.md` (1-line Go version doc ONLY)

**Estimated scope:** Medium (6 files; 2 module manifests + 4 single-line/hash toolchain pin updates)

---

## Integration Checkpoint (Leader-Owned, After `T1` and `T2`)

- [ ] Both `T1` and `T2` individually reviewed, verified, merged serially into `fix/github-actions-audit`, and coder branches deleted.
- [ ] Full `.github/workflows/build.yml` verification suite passes on final `fix/github-actions-audit` tip (`go vet`, `staticcheck`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`, `yarn npm audit --all --recursive --severity high`, `govulncheck`).
- [ ] `git diff origin/main..fix/github-actions-audit -- .github/` contains strictly the 1-line `GOTOOLCHAIN=go1.26.12` pin sync in `.github/workflows/build.yml` (no new files or audit-rule changes).
- [ ] GitHub Actions `build` workflow succeeds on `fix/github-actions-audit`.
