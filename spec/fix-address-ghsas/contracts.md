# Contracts: Address Open GitHub Security Advisories (GHSAs)

## 1. Runtime & Public Interface Compatibility Contract

- Zero behavioral, schema, or interface changes are permitted in:
  - Go HTTP handlers, URL shortening/redirect logic, Datastore entities, or `app.yaml` (`runtime: go126`).
  - Frontend Lit components, i18n bundles (`xliff/`), Vite build output behavior, or test suites (`src/`, `test/`).
  - CI workflow definitions (`.github/workflows/build.yml`, `.github/workflows/codeql-analysis.yml`) or repository tooling scripts (`scripts/`).

## 2. CI & Security Verification Gate Contract

All commands below must exit `0` against the integrated `fix/address-ghsas` tip without modifying `.github/workflows/build.yml`:

| Step | Command | Required Env / Preconditions | Acceptance Contract |
| --- | --- | --- | --- |
| Immutable Install | `yarn install --immutable` | Yarn `4.18.0` via `.yarn/releases/yarn-4.18.0.cjs` | Exits `0`; `yarn.lock` matches `package.json` without mutation |
| Moderate+ Security Audit | `yarn npm audit --all --recursive --severity moderate` | Clean `yarn.lock` | Exits `0`; zero moderate/high/critical advisories across full tree |
| High+ Security Audit (CI gate) | `yarn npm audit --all --recursive --severity high` | Clean `yarn.lock` | Exits `0`; matches `.github/workflows/build.yml` gate |
| Full Advisory Check (informational) | `yarn npm audit --all --recursive --severity low` | Clean `yarn.lock` | Recorded for final summary report; any residual low advisory documented |
| Frontend Lint | `yarn lint` | Node `24.19.0`, Yarn `4.18.0` | Exits `0` (`lint:filenames`, `eslint .`, `prettier --check`) |
| Typecheck | `yarn typecheck` | Node `24.19.0`, Yarn `4.18.0` | Exits `0` (`tsc --noEmit`) |
| Tests | `CLOUDSDK_CORE_PROJECT=local-test yarn test` | Port `23333` free, Java 21, `gcloud` Datastore emulator | Exits `0` (`test:frontend`, `test:tooling`, `gulp test` Go `-race`) |
| Production Build | `CLOUDSDK_CORE_PROJECT=local-test yarn build` | `app-tools@v1.0.0` / `gcloud` setup | Exits `0` (`clean`, `i18n:build`, `vite build`, `gulp copy`) |
| Go Vet (Leader) | `go vet ./...` | Go `1.26.12` | Exits `0`; zero diagnostics |
| Staticcheck (Leader) | `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...` | Go `1.26.12` | Exits `0`; zero diagnostics |
| Go Vulnerability Scan (Leader) | `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...` | Go `1.26.12`, clean `go.mod`/`go.sum` | Exits `0`; zero vulnerabilities |

## 3. Package Manifest & Lockfile Contract (`package.json`, `yarn.lock`, `.yarnrc.yml`)

- **One-Version / No-Vulnerable-Copies Invariant:**
  - Every `glob@npm:` entry in `yarn.lock` must resolve to `>= 14.0.6` (zero entries `<= 14.0.5`).
  - Every `minimatch@npm:` entry in `yarn.lock` must resolve to `>= 11.0.8` (zero entries `>= 7.0.0, <= 11.0.7`).
- **Preserved Configuration:**
  - `packageManager` remains `"yarn@4.18.0"`.
  - `.yarnrc.yml` (`nodeLinker: node-modules`, `enableGlobalCache: false`) remains untouched.
  - Existing `package.json` `resolutions` (`"@xmldom/xmldom": "0.8.15"`, `"lit": "^3.3.3"`, `"node-gyp/tar": "^8.0.2"`) remain intact.
- **No New Overrides by Default:**
  - Do not add new entries to `package.json` `resolutions`. If an unexpected transitive constraint prevents native resolution, stop and escalate to the Leader for a revised contract before adding any override.
- **Forbidden Artifacts:**
  - Never run `npm install` or create `package-lock.json`.

## 4. GitHub Notification Cleanup Contract (Leader-Owned Post-Integration)

- **Precondition:** Checkpoint 2 passes on the final integrated `fix/address-ghsas` tip (all local CI-equivalent checks + GitHub Actions `build` workflow green).
- **Target Scope:** Strictly thread `24713586325` (`qqiao/yordle`, `RepositoryDependabotAlertsThread`, `reason: security_alert`).
- **Operations & Expected Idempotent Responses:**
  1. Mark thread read: `gh api -X PATCH /notifications/threads/24713586325` (expected HTTP `205 Reset Content`).
  2. Mark thread done: `gh api -X DELETE /notifications/threads/24713586325` (expected HTTP `204 No Content`).
  3. Verify removal: `gh api '/notifications?per_page=100'` no longer includes thread `24713586325`.
- **Failure Contract:** If either API call returns a non-2xx status or error (for example missing `notifications` scope), do not mask or retry destructively; record the exact command, HTTP status, and error body in the final `QQ-16` summary report.
- **Non-Target Invariant:** Do not modify any other notification thread, do not close or merge Dependabot PRs `#133`–`#135`, and do not merge `fix/address-ghsas` into `main`.

## 5. Task Isolation & File-Ownership Contract

| Task ID | Owned Files (Writable) | Forbidden / Read-Only Files |
| --- | --- | --- |
| `T1` | `package.json`, `yarn.lock` | `.github/**`, `go.mod`, `go.sum`, `scripts/**`, `.go-version`, `.node-version`, `.yarnrc.yml`, `README.md`, `spec/**`, all `.go`/`.ts`/`.mts`/`.mjs`/`.html`/`.json` (except `package.json`) files |
