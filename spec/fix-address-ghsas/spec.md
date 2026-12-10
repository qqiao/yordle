# Spec: Address Open GitHub Security Advisories (GHSAs) — V1

## Conclusion & Confirmed Intent

- **Goal:** Audit all GHSAs referenced in Qian Qiao's GitHub inbox, determine which advisories still apply to `qqiao/yordle`, remediate all applicable open advisories cleanly on branch `fix/address-ghsas` off `main`, mark the respective GitHub inbox item (`24713586325`) read and done once verified, and deliver a complete GHSA triage summary report on `QQ-16`.
- **Confirmed constraints (from Reviewer Qian Qiao on `QQ-16`):**
  1. Overall working branch is `fix/address-ghsas` created from `main` (`24bdbdcf9f4a1c9cfa566b9825b491ee44b17688`).
  2. `.github/workflows/build.yml` audit and check rules remain strictly unchanged (`yarn npm audit --all --recursive --severity high`, `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`); do not add `.github/dependabot.yml` or alter CI workflow logic.
  3. Remediate the open `glob` and `minimatch` advisories cleanly via native in-range upstream upgrades without introducing unnecessary `package.json` `resolutions` overrides.
  4. Once the fixes are integrated and verified on `fix/address-ghsas`, mark the respective GitHub inbox notification thread (`24713586325`) as read and done.
  5. Leave superseded Dependabot PRs (`#133`, `#134`, `#135`), non-Yordle inbox items, and merging `fix/address-ghsas` into `main` to Qian Qiao.

## Objective & GitHub Inbox / GHSA Inventory

### GitHub Inbox Snapshot (`2026-12-09`)

Queried via `gh api --paginate '/notifications?all=true&per_page=100'` (12 total items across inbox/history):

| Thread ID | Unread | Reason | Repository | Type | Subject | Applicability & Status |
| --- | --- | --- | --- | --- | --- | --- |
| `24713586325` | `true` | `security_alert` | `qqiao/yordle` | `RepositoryDependabotAlertsThread` | Your repository has dependencies with security vulnerabilities | **Applicable:** tracks the 4 open `yarn.lock` Dependabot alerts below; mark read & done after fix verification |
| `27877681843` | `false` | `subscribed` | `qqiao/yordle` | `PullRequest` | Bump cross-spawn from 7.0.6 to 7.1.2 (`#137`) | Already fixed by PR `#138` (`QQ-13`), PR `#137` closed; GHSA `#188` fixed on `main` |
| `27202730044` | `false` | `subscribed` | `qqiao/yordle` | `PullRequest` | Bump go.opentelemetry.io/otel/trace from 1.45.0 to 1.47.0 (`#136`) | Already fixed by PR `#138` (`QQ-13`), PR `#136` closed; GHSA `#172` fixed on `main` |
| `27997358001` | `false` | `author` | `qqiao/yordle` | `PullRequest` | QQ-13: Fix GitHub Actions security audit failures (`#138`) | Merged into `main` |
| `26507793057` | `false` | `review_requested` | `qqiao/yordle` | `PullRequest` | Bump vite from 8.2.1 to 8.2.4 (`#134`) | Underlying GHSAs `#160`–`#165` already fixed on `main` by PR `#138` (`vite@8.4.1`); stale PR left to user |
| `26758588251` | `false` | `subscribed` | `qqiao/yordle` | `PullRequest` | Bump undici from 8.11.2 to 8.12.3 (`#135`) | Underlying GHSAs `#166`–`#171`, `#173`–`#174` already fixed on `main` by PR `#138`; stale PR left to user |
| `26237164546` | `false` | `comment` | `qqiao/yordle` | `PullRequest` | Bump source-map-js from 1.2.1 to 1.2.2 (`#133`) | Underlying GHSA `#159` already fixed on `main` by PR `#138`; stale PR left to user |
| `27925352868` | `false` | `subscribed` | `qqiao/apollo-rust-client` | `PullRequest` | Bump rustls from 0.23.46 to 0.23.48 (`#155`) | Out of scope (unrelated repository) |
| `27687768290` | `false` | `subscribed` | `qqiao/apollo-rust-client` | `PullRequest` | Bump env_logger from 0.11.11 to 0.11.12 (`#153`) | Out of scope (unrelated repository) |
| `27825036884` | `false` | `subscribed` | `qqiao/webapp` | `PullRequest` | Bump github.com/golang-jwt/jwt/v5 from 5.3.1 to 5.4.0 (`#257`) | Out of scope (unrelated repository) |
| `27178713736` | `false` | `author` | `qqiao/teemiao` | `PullRequest` | QQ-12: fix Qoder CLI dispatcher detection (`#29`) | Out of scope (unrelated repository) |
| `27326450024` | `false` | `subscribed` | `utmapp/UTM` | `Release` | v5.0.9 | Out of scope (unrelated repository) |

### Applicable Open Dependabot Alerts on `qqiao/yordle` (`main`)

| Alert # | GHSA ID | CVE ID | Severity | Package | Current in `yarn.lock` | Patched Range (Target) | Manifest & Scope | Dependency Path | Summary |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `#176` | `GHSA-g3hv-75wg-m249` | `CVE-2026-118764` | Medium | `minimatch` | `10.2.6` | `>= 11.0.1` (`>= 11.0.8`) | `yarn.lock` (`development`) | `eslint`, `@eslint/config-array`, `@typescript-eslint/typescript-estree`, `eslint-plugin-import-x`, `glob` | Potential denial of service via globparts amplification |
| `#190` | `GHSA-c859-jr93-m5j4` | `CVE-2026-140006` | Medium | `minimatch` | `10.2.6` | `>= 11.0.8` | `yarn.lock` (`development`) | `eslint`, `@eslint/config-array`, `@typescript-eslint/typescript-estree`, `eslint-plugin-import-x`, `glob` | `minimatch.escape()` output matches more or less than the literal input |
| `#177` | `GHSA-qxr8-q827-836c` | `CVE-2026-137196` | Medium | `glob` | `13.0.6` | `>= 14.0.6` | `yarn.lock` (`development`) | `rimraf@^6.1.3` | `ignore` patterns lack the `braceExpandMax` limit applied to `pattern` |
| `#191` | `GHSA-c6wh-w8c3-cv3g` | `CVE-2026-144291` | Medium | `glob` | `13.0.6` | `>= 14.0.6` | `yarn.lock` (`development`) | `rimraf@^6.1.3` | Absolute `ignore` pattern silently bypassed when `root`/`cwd` path contains braces |

### Other Security Surfaces on `qqiao/yordle`

- **Go Dependabot alerts:** 0 open (`#172` `go.opentelemetry.io/otel/trace` fixed by PR `#138`).
- **Code scanning alerts:** 0 open.
- **Secret scanning alerts:** Disabled on repository (GitHub API returns `404`).

## Tech Stack

- **Backend / Runtime:** Go `1.26.12` (`go 1.26.0`, `toolchain go1.26.12` in `go.mod`, `.go-version`, `app.yaml` `runtime: go126`), Google Cloud Datastore emulator (`gcloud`), Java 21 (Temurin on CI).
- **Frontend / Tooling:** Node.js `24.19.0` (`.node-version`), Yarn `4.18.0` (vendored at `.yarn/releases/yarn-4.18.0.cjs`, `nodeLinker: node-modules`, `enableGlobalCache: false`), Lit `^3.3.3`, `@material/web ^2.5.0`, Vite `^8.4.1`, Gulp `^5.0.1`, ESLint `^10.8.1`, `typescript-eslint ^8.66.0`, `rimraf ^6.1.3`.

## Commands

```sh
# Install & lockfile consistency
yarn install --immutable

# Frontend security audits (moderate catches medium+; high matches CI build.yml gate)
yarn npm audit --all --recursive --severity moderate
yarn npm audit --all --recursive --severity high
yarn npm audit --all --recursive --severity low

# Frontend quality, typecheck, test, build
yarn lint
yarn typecheck
CLOUDSDK_CORE_PROJECT=local-test yarn test
CLOUDSDK_CORE_PROJECT=local-test yarn build

# Go verification (Leader end-to-end verification)
go vet ./...
GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...
```

## Project Structure

- `package.json`, `yarn.lock` — **Target files** for `T1` (`devDependencies` and resolved lockfile entries).
- `.github/workflows/build.yml` — **Read-only** CI workflow (audit and build gates stay untouched).
- `go.mod`, `go.sum`, `.go-version`, `.node-version`, `.yarnrc.yml`, `scripts/` — **Read-only**.
- `src/`, `test/`, `admin/`, `api/`, `shortcode/`, `shorturl/`, `urlutil/`, `*.go` — **Read-only** application and test code.
- `spec/fix-address-ghsas/` — Spec-Kit planning documents for this task.

## Code Style & Manifest Conventions

Preserve `packageManager` (`yarn@4.18.0`), caret semver ranges, and existing `package.json` `resolutions` without adding unnecessary overrides:

```json
  "packageManager": "yarn@4.18.0",
  "resolutions": {
    "@xmldom/xmldom": "0.8.15",
    "lit": "^3.3.3",
    "node-gyp/tar": "^8.0.2"
  }
```

## Testing Strategy

1. **Baseline (expected failing check before edits):** Run `yarn npm audit --all --recursive --severity moderate` and inspect `glob@` / `minimatch@` entries in `yarn.lock` to confirm the 4 open medium advisories (`glob@13.0.6`, `minimatch@10.2.6`).
2. **Targeted remediation:** Upgrade direct `devDependencies` (`rimraf`, `eslint`, `typescript-eslint`) and refresh transitive lockfile resolutions (`@eslint/config-array`, `eslint-plugin-import-x`, `glob`, `minimatch`) using checked-in Yarn `4.18.0` so no vulnerable `glob <= 14.0.5` or `minimatch <= 11.0.7` remains anywhere in `yarn.lock`.
3. **Full verification:** Confirm `yarn install --immutable`, `yarn npm audit --all --recursive --severity moderate` (and `--severity high`), `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` all exit `0`, followed by Leader-run Go checks and GitHub Actions `build` verification on `fix/address-ghsas`.

## Boundaries

- **Always:** Use checked-in Yarn `4.18.0` (`yarn` / `node .yarn/releases/yarn-4.18.0.cjs`), run the full verification suite after edits, and keep changes restricted to `package.json` and `yarn.lock`.
- **Ask first:** Any new `package.json` `resolutions` entry, any major-version direct dependency bump, any `.github/` or source/test file modification, or any newly discovered vulnerability outside the 4 open alerts.
- **Never:** Weaken `.github/workflows/build.yml` audit rules, run `npm install` or create `package-lock.json`, remove existing `resolutions` without approval, close PRs `#133`–`#135`, merge into `main`, or touch GitHub inbox notifications from a coder branch.

## Success Criteria

- [ ] All 4 open `qqiao/yordle` GHSAs (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`, `GHSA-qxr8-q827-836c`, `GHSA-c6wh-w8c3-cv3g`) are resolved in `yarn.lock` (`glob >= 14.0.6`, `minimatch >= 11.0.8`, zero vulnerable versions remaining in the lockfile).
- [ ] Zero new `resolutions` entries added to `package.json`.
- [ ] `yarn install --immutable`, `yarn npm audit --all --recursive --severity moderate`, `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` all exit `0` on `fix/address-ghsas`.
- [ ] Go checks (`go vet ./...`, `staticcheck`, `govulncheck`) and GitHub Actions `build` workflow succeed on `fix/address-ghsas`.
- [ ] After verification passes, GitHub inbox thread `24713586325` is marked read and done.
- [ ] A complete GHSA triage summary report is delivered on `QQ-16` and the parent issue moves to `in_review`.

## Out of Scope (Deferred)

- Closing or merging stale Dependabot PRs `#133`, `#134`, and `#135` (handled by Qian Qiao).
- Merging `fix/address-ghsas` into `main` (handled by Qian Qiao; note GitHub Dependabot alerts on `main` close automatically once `fix/address-ghsas` is merged into `main`).
- Modifying `.github/workflows/build.yml` or adding `.github/dependabot.yml`.
- Triaging or modifying notifications in unrelated repositories (`qqiao/apollo-rust-client`, `qqiao/webapp`, `qqiao/teemiao`, `utmapp/UTM`).

## Open Questions

None.
