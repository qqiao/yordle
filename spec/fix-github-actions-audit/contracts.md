# Contracts: Fix GitHub Actions Audit Failures

## Conclusion

No public HTTP, Datastore, or frontend UI API changes are permitted in this work. This contract defines the backward-compatibility guarantees, CI workflow execution interface, manifest/toolchain invariants, and strict disjoint file-ownership boundaries governing `T1` and `T2`.

## 1. Runtime & Public API Compatibility Contract

- **HTTP / Backend (`yordle*.go`, `api/`, `shorturl/`, `shortcode/`, `urlutil/`, `config/`, `runtime/`):** Existing routes, request/response JSON schemas, status codes, error formats, and Datastore entity keys/properties must remain 100% unchanged and backward-compatible.
- **Frontend & i18n (`src/`, `xliff/`, `index.html`, `admin.html`):** Existing Lit components, Redux state shape, bundle entry points, and localization extraction/build outputs must remain unchanged.
- **Escalation Rule:** If any dependency upgrade introduces a breaking API or behavior change requiring source, test, or build-script edits, implementation must stop and escalate the proposed contract change to Leader before modifying code.

## 2. CI Workflow Interface Contract (`.github/workflows/build.yml`)

`.github/workflows/build.yml` audit gates, steps, and check rules remain immutable. Under the V1.1 Go toolchain patch contract, ONLY the single Staticcheck pin line updates from `GOTOOLCHAIN=go1.26.6` to `GOTOOLCHAIN=go1.26.12` (matching `.go-version` and `scripts/setup-dev.sh`, consistent with prior commit `1367fd5`). Every step below must exit `0`:

| Step | Command | Required Env / Preconditions | Acceptance Contract |
| --- | --- | --- | --- |
| Immutable Install | `yarn install --immutable` | Yarn `4.18.0` via `.yarn/releases/yarn-4.18.0.cjs` | Exits `0`; lockfile matches `package.json` without mutation |
| Go Vet | `go vet ./...` | Go `1.26.12` (`toolchain` matches `.go-version`) | Exits `0`; zero diagnostics |
| Staticcheck | `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...` | Go `1.26.12` | Exits `0`; zero diagnostics |
| Frontend Lint | `yarn lint` | Node `24.19.0`, Yarn `4.18.0` | Exits `0` (`lint:filenames`, `eslint .`, `prettier --check`) |
| Typecheck | `yarn typecheck` | Node `24.19.0`, Yarn `4.18.0` | Exits `0` (`tsc --noEmit`) |
| Tests | `CLOUDSDK_CORE_PROJECT=local-test yarn test` | Port `23333` free, Java 21, `gcloud` Datastore emulator | Exits `0` (frontend + tooling + Go `-race` tests pass) |
| Production Build | `CLOUDSDK_CORE_PROJECT=local-test yarn build` | `app-tools@v1.0.0` on `PATH` | Exits `0` (`clean`, `i18n:build`, `vite build`, `gulp copy`) |
| Frontend Security Audit | `yarn npm audit --all --recursive --severity high` | Clean `yarn.lock` | Exits `0`; zero high/critical advisories across full tree |
| Go Vulnerability Scan | `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` | Clean `go.mod` / `go.sum`, Go `1.26.12` | Exits `0`; zero vulnerabilities |

## 3. Package Manifest & Toolchain Contracts

### 3.1 Node / Yarn Manifests (`package.json`, `yarn.lock`, `.yarnrc.yml`)

- **Package manager invariant:** `packageManager` remains `"yarn@4.18.0"`; `.yarnrc.yml` (`nodeLinker: node-modules`, `enableGlobalCache: false`) remains untouched.
- **Preserved resolutions:** Existing entries in `package.json` `resolutions` (`"@xmldom/xmldom": "0.8.15"` and `"lit": "^3.3.3"`) must be preserved.
- **Transitive override rule (`node-gyp` → `tar` / `undici`):**
  1. First check whether updating `node-gyp` natively via Yarn resolves `tar >= 8.0.2` and `undici >= 8.12.2`.
  2. If upstream `node-gyp` still constrains `tar` to `^7.x` (or `undici < 8.12.2`), apply narrowly scoped `resolutions` in `package.json` (e.g. `"node-gyp/tar": "^8.0.2"` and/or `"node-gyp/undici": "^8.12.3"`) rather than an unscoped global override unless required by another package.
  3. Document any added resolution key, target range, and upstream reason in the task submission.
- **Forbidden artifacts:** Never create `package-lock.json` or run `npm install`.

### 3.2 Go Module & Toolchain Manifests (`go.mod`, `go.sum`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml`, `README.md`)

- **Toolchain synchronization invariant:** Keep `go 1.26.0` in `go.mod` (compatible with `app.yaml` `runtime: go126`) and update the Go patch pin coherently to `1.26.12` across all five synchronized locations:
  - `go.mod`: `toolchain go1.26.12`
  - `.go-version`: `1.26.12`
  - `scripts/setup-dev.sh`: `GO_SHA256=625e6b3f7170876645a980a9c5813c1bba8b3182ba2d06f002b8dcbb599b9f1f` (verified from `https://go.dev/dl/?mode=json&include=all` for `go1.26.12.linux-amd64.tar.gz`) and `bash -n scripts/setup-dev.sh` exits `0`. `scripts/setup-dev.sh` enforces `.go-version` ↔ `go.mod` `toolchain` equality.
  - `.github/workflows/build.yml`: update ONLY the 1-line `GOTOOLCHAIN=go1.26.6` → `GOTOOLCHAIN=go1.26.12` pin on the Staticcheck step.
  - `README.md`: update `Go 1.26.6` → `Go 1.26.12` in the pinned tools list.
- **Module upgrade rule:** Upgrade `go.opentelemetry.io/otel/trace` to `>=v1.47.0` (and align related `go.opentelemetry.io/otel/*` and `golang.org/x/*` indirect modules via `go mod tidy` as needed so `govulncheck` passes with zero third-party or standard-library findings).
- **Tidiness invariant:** Running `go mod tidy` after the final edit must produce zero diff on `go.mod` and `go.sum`.

## 4. Task Isolation & Disjoint File-Ownership Contract

| Task ID | Owned Files (Writable) | Forbidden / Read-Only Files | Parallelizability |
| --- | --- | --- | --- |
| `T1` | `package.json`, `yarn.lock` | `.github/**`, `go.mod`, `go.sum`, `scripts/**`, `.go-version`, `.node-version`, `README.md`, `spec/**`, all `.go`/`.ts`/`.mts`/`.mjs` source & test files | Independent; parallel with `T2` |
| `T2` | `go.mod`, `go.sum`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml` (1-line `GOTOOLCHAIN` pin ONLY), `README.md` (1-line Go version doc ONLY) | `.github/workflows/codeql-analysis.yml`, `.github/dependabot.yml`, `package.json`, `yarn.lock`, `.node-version`, `app.yaml`, `.gitpod.Dockerfile`, `spec/**`, all `.go`/`.ts`/`.mts`/`.mjs` source & test files | Independent; parallel with `T1` |

Because `T1` and `T2` own strictly disjoint file sets, both branches can be implemented in parallel from the approved planning SHA on `fix/github-actions-audit` and merged serially without merge conflicts.
