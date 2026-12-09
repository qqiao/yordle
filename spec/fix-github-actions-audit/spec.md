# Spec: Fix GitHub Actions Audit Failures — V1.1

## Conclusion & Confirmed Intent

- **Goal:** Resolve all dependency vulnerabilities causing GitHub Actions `build` workflow failures (as seen on [PR #137](https://github.com/qqiao/yordle/pull/137), run [`47551373818`](https://github.com/qqiao/yordle/actions/runs/47551373818), and open PRs #133–#136) on branch `fix/github-actions-audit` off `main`.
- **Confirmed constraints (from Reviewer Qian Qiao on QQ-13):**
  1. Overall working branch is `fix/github-actions-audit` created from `main`.
  2. `.github/workflows/build.yml` audit and check rules remain strictly unchanged (`yarn npm audit --all --recursive --severity high` and `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`).
  3. Do not add `.github/dependabot.yml` or alter CI workflow logic/gates.
  4. Fix the underlying JS/Yarn and Go dependencies cleanly rather than weakening CI checks.
- **V1.1 Scope Revision (Blocker surfaced during `T2`):**
  - `T2` commit `99945df7d177eb9c524c9db66e0c942bc494389d` cleared `GHSA-q7gw-24fr-5p69` (`go.opentelemetry.io/otel/trace v1.47.0`) and all third-party Go module findings (`golang.org/x/net v0.62.0`, `golang.org/x/crypto v0.59.0`), but `govulncheck` still exits non-zero (exit 3) due to **13 reachable Go `1.26.6` standard-library vulnerabilities** (independently confirmed in [CI run 48218572201](https://github.com/qqiao/yordle/actions/runs/48218572201)), with [GO-2026-6859](https://pkg.go.dev/vuln/GO-2026-6859) requiring Go `>=1.26.11`.
  - V1.1 permits a coordinated Go toolchain patch upgrade from `1.26.6` to `1.26.12` (released `2026-12-08`, which also includes `mime`, `mime/multipart`, and `net/http` security fixes) across `go.mod`, `.go-version`, `scripts/setup-dev.sh`, `README.md`, and the single `GOTOOLCHAIN=go1.26.12` pin line in `.github/workflows/build.yml` (matching the pattern of prior commit `1367fd5`).

## Objective & Current Failure Inventory

Yordle's CI `build` job runs `yarn npm audit --all --recursive --severity high` and `govulncheck`. Single-package Dependabot PRs (#133–#137) currently fail `build` because multiple unrelated high-severity npm advisories exist simultaneously on `main`, and an open Go module advisory exists in `go.opentelemetry.io/otel/trace`.

### Blocking & Tracked Advisories on `main`

| Ecosystem | Package | Current Version | Target Version | Severity | Advisory / Reference | Dependency Path |
| --- | --- | --- | --- | --- | --- | --- |
| npm | `source-map-js` | `1.2.1` | `>=1.2.2` | High | `GHSA-68fv-2mgg-jv7q` (Alert #159, PR #133) | `postcss@8.5.26` |
| npm | `vite` | `8.2.1` | `>=8.2.4` | High (+4 Med, 1 Low) | `GHSA-587h-7wmj-h5pm` (Alerts #160–#165, PR #134) | Direct `devDependency` |
| npm | `cross-spawn` | `7.0.6` | `>=7.1.0` (e.g. `7.1.2`) | High | `GHSA-m6qr-m48x-3xhh` (Alert #188, PR #137) | `eslint` |
| npm | `undici` | `8.11.2` | `>=8.12.2` (e.g. `8.12.3`) | High (+3 Med) | `GHSA-xjj6-f33q-929c`, `GHSA-4w7w-5xrc-9h26`, `GHSA-2m5v-pch6-74hx`, `GHSA-qrxm-fqhp-jwvm` (Alerts #166–#171, #173–#174, PR #135) | `node-gyp@13.0.1` ← optional `fsevents@2.3.3` |
| npm | `tar` | `7.5.22` | `>=8.0.2` | High (+1 Med) | `GHSA-25mm-r35j-6hgm`, `GHSA-mhqm-9wj8-w7r4`, `GHSA-3wwj-8j6r-q339`, `GHSA-98v3-7xjr-fg83`, `GHSA-wpwg-r92p-fjjh`, `GHSA-rgjp-p5j7-w36x`, `GHSA-qv2w-fc3h-pm27`, `GHSA-mpg7-vg3p-wc3m`, `GHSA-ffhw-4r4q-5cwv`, `GHSA-7c32-79xj-j3jp`, `GHSA-72fp-85cc-g945`, `GHSA-ph3c-p786-j4rp`, `GHSA-xm6h-2993-3ch9`, `GHSA-9hmx-4f52-v64x`, `GHSA-9239-v992-p74f` (Alerts #178–#187) | `node-gyp@13.0.1` (`tar: "npm:^7.5.4"`) ← optional `fsevents@2.3.3` |
| Go | `go.opentelemetry.io/otel/trace` | `v1.45.0` | `>=v1.47.0` | Medium | `GHSA-q7gw-24fr-5p69` (Alert #172, PR #136) | Indirect dependency in `go.mod` |
| Go | `golang.org/x/net` | `v0.58.0` | `>=v0.62.0` | Medium | `GO-2026-6860`, `GO-2026-6866` | Indirect dependency in `go.mod` |
| Go | `golang.org/x/crypto` | `v0.55.0` | `>=v0.59.0` | Medium | `GO-2026-5932` (non-called `openpgp`) | Indirect dependency in `go.mod` |
| Go | `stdlib` (Go toolchain) | `1.26.6` | `1.26.12` | High / Med | 13 reachable CVEs (`GO-2026-6859`, `GO-2026-6809`, `GO-2026-6599`–`6617`; plus `1.26.12` `mime`/`net/http` fixes) | `go.mod` `toolchain`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml` |

## Tech Stack

- **Backend / Runtime:** Go `1.26.12` (`go 1.26.0`, `toolchain go1.26.12` in `go.mod`, matching `.go-version`; `app.yaml` remains `runtime: go126`), Google Cloud Datastore emulator (`gcloud` 587.0.0), Java 21 (Temurin on CI).
- **Frontend / Tooling:** Node.js `24.19.0` (`.node-version`), Yarn `4.18.0` (vendored at `.yarn/releases/yarn-4.18.0.cjs`, `nodeLinker: node-modules`), Lit `^3.3.3`, `@material/web ^2.5.0`, Vite `8.x`, Gulp `^5.0.1`, TypeScript `npm:@typescript/typescript6@^6.0.2`, ESLint `^10.8.1`, Prettier `^3.9.6`.
- **Build Metadata Tool:** `github.com/qqiao/app-tools@v1.0.0`.

## Commands

Full verification sequence matching `.github/workflows/build.yml` and `README.md`:

```bash
yarn install --immutable
go vet ./...
GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...
yarn lint
yarn typecheck
CLOUDSDK_CORE_PROJECT=local-test yarn test
CLOUDSDK_CORE_PROJECT=local-test yarn build
yarn npm audit --all --recursive --severity high
go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...
```

Notes:
- On Linux x86_64 environments, bootstrap with `bash scripts/setup-dev.sh && source .dev/env.sh`.
- `CLOUDSDK_CORE_PROJECT=local-test yarn test` starts and stops a temporary Datastore emulator on port `23333` and runs `go test -race -count=1 ./...` alongside Node frontend/tooling tests (`yarn test:frontend`, `yarn test:tooling`).

## Project Structure

- `yordle.go`, `yordle_local.go`, `yordle_prod.go`, `api/`, `shorturl/`, `shortcode/`, `urlutil/`, `config/`, `runtime/`: Go HTTP service and backend packages.
- `src/`, `xliff/`, `index.html`, `admin.html`: Lit/TypeScript frontend and localization sources (`yarn i18n:build` generates `src/locales/`).
- `test/frontend/`, `test/tooling/`, `api_integration_test.go`: Node and Go integration tests.
- `.github/workflows/build.yml`, `.github/workflows/codeql-analysis.yml`: CI definitions (audit gates read-only; `.github/workflows/build.yml` receives only the 1-line `GOTOOLCHAIN=go1.26.12` pin sync).
- `package.json`, `yarn.lock`, `.yarnrc.yml`: Node/Yarn dependency manifests.
- `go.mod`, `go.sum`, `.go-version`, `.node-version`, `scripts/setup-dev.sh`, `README.md`: Go module manifests and pinned toolchain definitions.
- `spec/fix-github-actions-audit/`: Spec-Kit planning artifacts for this initiative.

## Code Style & Dependency Conventions

- Use only the checked-in Yarn 4.18.0 release (`yarn install --immutable` / `yarn up` / `yarn install`); never run `npm install` or introduce `package-lock.json`.
- Preserve existing `package.json` `resolutions` (`"@xmldom/xmldom": "0.8.15"`, `"lit": "^3.3.3"`).
- Keep `go 1.26.0` and `toolchain go1.26.12` in `go.mod` synchronized with `.go-version` (`1.26.12`), `scripts/setup-dev.sh` (`GO_SHA256=625e6b3f7170876645a980a9c5813c1bba8b3182ba2d06f002b8dcbb599b9f1f`), `README.md` (`Go 1.26.12`), and the Staticcheck `GOTOOLCHAIN=go1.26.12` line in `.github/workflows/build.yml` (`scripts/setup-dev.sh` aborts if `.go-version` and `go.mod` diverge).
- Do not update unrelated dependencies or Node/Yarn/gcloud toolchain pins incidentally.
- Keep `.dev/`, `dist/`, `out-tsc/`, `src/locales/`, `build_info.json`, and `entrypoint.hashmanifest.json` untracked/out of commits.
- When editing JSON/YAML/config manifests, adhere to repository formatting rules (`yarn lint`).

## Testing & Verification Strategy

1. **Baseline capture (Red / Pre-fix):**
   - For JS/Yarn: run `yarn npm audit --all --recursive --severity high` before any edits to record the exact failing advisories.
   - For Go: record `go list -m go.opentelemetry.io/otel/trace` (`v1.45.0`) and run `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` before any edits.
2. **Post-edit verification (Green):**
   - Each task runs all checks for its ecosystem (`yarn install --immutable`, `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build` for `T1`; `go mod tidy`, `go vet ./...`, `staticcheck`, `govulncheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test` for `T2`).
3. **Final integration verification:**
   - After serial merge onto `fix/github-actions-audit`, run the complete `.github/workflows/build.yml` command sequence locally and verify GitHub Actions `build` workflow passes on `fix/github-actions-audit`.

## Boundaries

- **Always:**
  - Run full verification checks for the modified ecosystem before submission.
  - Preserve existing `package.json` `resolutions` and `go.mod` `go 1.26.0` directive while keeping `toolchain go1.26.12`, `.go-version`, `scripts/setup-dev.sh`, `README.md`, and `.github/workflows/build.yml` synchronized.
  - Report exact commands, outputs, resolved GHSAs, and any `resolutions` pin rationale.
- **Ask first:**
  - Any application source or test code change required because of a dependency upgrade.
  - Any major-version upgrade of a direct dependency in `package.json` or `go.mod`.
  - Adding or removing any non-security dependency.
- **Never:**
  - Alter audit rules/gates in `.github/workflows/build.yml`, edit `.github/workflows/codeql-analysis.yml`, or add `.github/dependabot.yml`.
  - Edit `.node-version`, `app.yaml` (`runtime: go126`), or `.gitpod.Dockerfile` (outside scope).
  - Run `npm install` or commit `package-lock.json` or generated artifacts (`dist/`, `.dev/`, `src/locales/`).
  - Run `gcloud init`, authenticate to real GCP projects, or run `yarn deploy`.
  - Merge `fix/github-actions-audit` into `main` without separate explicit user direction.

## Success Criteria

1. `yarn npm audit --all --recursive --severity high` exits `0` with zero high or critical vulnerabilities.
2. `GOTOOLCHAIN=go1.26.12 go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` exits `0` with zero vulnerabilities, and `go.opentelemetry.io/otel/trace` is at `>=v1.47.0`.
3. `yarn install --immutable` succeeds cleanly against the updated `yarn.lock`.
4. `go vet ./...`, `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` all exit `0`.
5. `git diff origin/main..fix/github-actions-audit -- .github/` contains ONLY the single-line `GOTOOLCHAIN=go1.26.6` → `GOTOOLCHAIN=go1.26.12` pin sync in `.github/workflows/build.yml` (zero audit-rule or workflow-logic changes, and no new `.github/` files).
6. GitHub Actions `build` workflow passes green on `fix/github-actions-audit`.

## Out of Scope (Deferred)

- Adding `.github/dependabot.yml` or configuring Dependabot update grouping (explicitly deferred by reviewer: "3, leave it, just focus on fixing the issue").
- Modifying CI audit flags or severity thresholds in `.github/workflows/build.yml`.
- Closing, rebasing, or editing existing Dependabot PRs #133–#137 directly.
- Merging `fix/github-actions-audit` into `main`.
- Upgrading medium/low-only npm alerts (`glob`, `minimatch`) unless resolved automatically by upgrading a parent package.
- Upgrading `app.yaml` (`runtime: go126`), `.gitpod.Dockerfile`, Node (`24.19.0`), or Yarn (`4.18.0`) pins.

## Open Questions

None — branch, CI policy, and `.github/` scope were confirmed by Reviewer Qian Qiao during the `QQ-13` requirements interview.
