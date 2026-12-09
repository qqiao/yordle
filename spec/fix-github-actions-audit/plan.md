# Implementation Plan: Fix GitHub Actions Audit Failures

Source spec: `spec/fix-github-actions-audit/spec.md`  
Contracts: `spec/fix-github-actions-audit/contracts.md`  
Task list: `spec/fix-github-actions-audit/tasks.md` (mirrored on parent issue `QQ-13` and dispatched via Multica coder sub-issues after approval)

## Conclusion & Overview

Resolve all failing CI security gates on `fix/github-actions-audit` (off `main`) by splitting dependency remediation into two parallel, disjoint-file tasks—`T1` (Node/Yarn dependencies in `package.json` + `yarn.lock`) and `T2` (Go modules in `go.mod` + `go.sum` plus a coordinated Go `1.26.6` → `1.26.12` security patch bump)—while leaving CI audit rules, Dependabot config, and all application source code untouched, followed by serial Leader review/merge and full CI verification.

## Architecture Decisions

1. **Parallel disjoint-file split (`T1` JS/Yarn vs. `T2` Go):**
   - `T1` modifies only `package.json` and `yarn.lock`; `T2` modifies `go.mod`, `go.sum`, `.go-version`, `scripts/setup-dev.sh`, `README.md` (1-line Go version doc), and `.github/workflows/build.yml` (1-line `GOTOOLCHAIN` pin).
   - Keeping the Go `1.26.12` toolchain patch update inside `T2` avoids overlapping `go.mod` edits with another task, preserves strict file disjointness with `T1`, and allows `govulncheck` to pass atomically without weakening CI gates.
2. **Prefer native resolution over overrides for `node-gyp` → `tar`/`undici`, fallback to scoped Yarn `resolutions`:**
   - Check whether bumping `node-gyp` natively resolves `tar >= 8.0.2` and `undici >= 8.12.2`.
   - If upstream `node-gyp` still pins `tar: "npm:^7.5.4"`, use scoped `package.json` `resolutions` (`"node-gyp/tar": "^8.0.2"`, and `"node-gyp/undici": "^8.12.3"` if still needed) while preserving existing `@xmldom/xmldom` and `lit` resolutions.
3. **Keep CI audit rules & Dependabot config untouched:**
   - Per reviewer confirmation, `.github/workflows/build.yml` keeps `--all --recursive --severity high` and `govulncheck` unchanged, and no `.github/dependabot.yml` is added. Only the single `GOTOOLCHAIN=go1.26.12` pin line in `.github/workflows/build.yml` updates to stay aligned with `.go-version` and `scripts/setup-dev.sh`.
4. **Coordinated Go `1.26.6` → `1.26.12` security patch bump (while keeping Node/Yarn pins unchanged):**
   - `99945df7d177eb9c524c9db66e0c942bc494389d` cleared all third-party Go module findings, leaving 13 reachable Go `1.26.6` stdlib CVEs (`GO-2026-6859` requires `>=1.26.11`; `1.26.12` released `2026-12-08` also patches `mime`/`net/http`).
   - Update `go.mod` (`go 1.26.0` kept, `toolchain go1.26.12`), `.go-version` (`1.26.12`), `scripts/setup-dev.sh` (`GO_SHA256`), `README.md`, and `.github/workflows/build.yml` (`GOTOOLCHAIN=go1.26.12`), while keeping `.node-version` (`24.19.0`), `packageManager` (`yarn@4.18.0`), and `app.yaml` (`runtime: go126`) unchanged.

## Dependency Graph

```text
Approved planning SHA on fix/github-actions-audit
  ├── T1: JS/Yarn audit remediation (package.json, yarn.lock)                    [independent]
  └── T2: Go modules + Go 1.26.12 patch (go.mod, go.sum, .go-version, setup-dev) [independent]
         │
         ▼
Checkpoint 1: Leader code review & serial merge (T1, then T2) + coder branch cleanup
         │
         ▼
Checkpoint 2: Full .github/workflows/build.yml local suite + GitHub Actions build green on fix/github-actions-audit
```

## Phases & Checkpoints

### Phase 1: Parallel Dependency Remediation (`T1`, `T2`)
- Dispatch `T1` and `T2` simultaneously to idle coders on dedicated branches from the approved `fix/github-actions-audit` tip.

### Checkpoint 1: Review & Serial Integration
- Leader reviews each coder SHA with `code-review-and-quality` and `doubt-driven-development` against `spec.md`, `contracts.md`, and `tasks.md`.
- Merge one task at a time into `fix/github-actions-audit`, re-run affected checks after each merge, and delete merged coder branches locally and remotely.

### Checkpoint 2: Final End-to-End Verification
- Run the full `.github/workflows/build.yml` command sequence on the merged `fix/github-actions-audit` tip.
- Confirm `.github/` diff against `main` contains only the 1-line `GOTOOLCHAIN=go1.26.12` pin sync in `.github/workflows/build.yml` and GitHub Actions `build` workflow succeeds on `fix/github-actions-audit`.
- Move `QQ-13` to `in_review` (do not merge to `main` without explicit user direction).

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| `node-gyp@13` incompatibility with forced `tar@8` | Medium | `node-gyp` is only pulled by macOS-optional `fsevents@2.3.3`; verify `yarn install --immutable`, `yarn test`, and `yarn build` locally and on Linux CI, and document the resolution pin clearly. |
| `vite` `8.2.1` → `>=8.2.4` config/bundle regression | Low | Run `yarn lint`, `yarn typecheck`, `yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` and compare bundle output. |
| `go.opentelemetry.io/otel` multi-module version skew | Low | Use `go get go.opentelemetry.io/otel/trace@v1.47.0` + `go mod tidy`; verify with `go vet`, `staticcheck`, `govulncheck`, and emulator-backed `yarn test`. |
| Toolchain drift across `go.mod`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml`, and `README.md` | Medium | Require atomic update of all 5 files in `T2`, verify `GO_SHA256` against `go.dev/dl/?mode=json&include=all`, run `bash -n scripts/setup-dev.sh`, and verify in CI `ubuntu-latest` bootstrap. |
| Local macOS host vs. Linux x86_64 CI runner environment differences | Medium | Run local checks with `GOTOOLCHAIN=go1.26.12` and verify the final GitHub Actions `build` run on `ubuntu-latest` for `fix/github-actions-audit`. |
| New high-severity advisories published between planning and merge | Low | Both `T1` and `T2` acceptance criteria require `yarn npm audit --all --recursive --severity high` and `govulncheck` to exit `0` at submission and merge time. |

## Task Index

- `T1`: Fix high-severity Node/Yarn dependency vulnerabilities (`package.json`, `yarn.lock`) — no prerequisites.
- `T2`: Fix Go module & stdlib vulnerabilities (`go.mod`, `go.sum`, `.go-version`, `scripts/setup-dev.sh`, `.github/workflows/build.yml` 1-line pin, `README.md`) — no prerequisites.

(See `spec/fix-github-actions-audit/tasks.md` for full task descriptions, acceptance criteria, and verification commands.)
