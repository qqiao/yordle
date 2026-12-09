# Implementation Plan: Fix GitHub Actions Audit Failures

Source spec: `spec/fix-github-actions-audit/spec.md`  
Contracts: `spec/fix-github-actions-audit/contracts.md`  
Task list: `spec/fix-github-actions-audit/tasks.md` (mirrored on parent issue `QQ-13` and dispatched via Multica coder sub-issues after approval)

## Conclusion & Overview

Resolve all failing CI security gates on `fix/github-actions-audit` (off `main`) by splitting dependency remediation into two parallel, disjoint-file tasks—`T1` (Node/Yarn dependencies in `package.json` + `yarn.lock`) and `T2` (Go modules in `go.mod` + `go.sum`)—while leaving `.github/` and all application source code untouched, followed by serial Leader review/merge and full CI verification.

## Architecture Decisions

1. **Parallel disjoint-file split (`T1` JS/Yarn vs. `T2` Go):**
   - `T1` modifies only `package.json` and `yarn.lock`; `T2` modifies only `go.mod` and `go.sum`.
   - Neither task depends on the other, allowing concurrent execution on isolated coder branches off the approved `fix/github-actions-audit` SHA and conflict-free serial integration.
2. **Prefer native resolution over overrides for `node-gyp` → `tar`/`undici`, fallback to scoped Yarn `resolutions`:**
   - Check whether bumping `node-gyp` natively resolves `tar >= 8.0.2` and `undici >= 8.12.2`.
   - If upstream `node-gyp` still pins `tar: "npm:^7.5.4"`, use scoped `package.json` `resolutions` (`"node-gyp/tar": "^8.0.2"`, and `"node-gyp/undici": "^8.12.3"` if still needed) while preserving existing `@xmldom/xmldom` and `lit` resolutions.
3. **Keep `.github/` untouched:**
   - Per reviewer confirmation, `.github/workflows/build.yml` keeps `--all --recursive --severity high` and no `.github/dependabot.yml` is added.
4. **Preserve toolchain pins:**
   - Keep `.go-version` (`1.26.6`), `go.mod` `toolchain go1.26.6`, `.node-version` (`24.19.0`), and `packageManager` (`yarn@4.18.0`) unchanged so `scripts/setup-dev.sh` and CI behave identically.

## Dependency Graph

```text
Approved planning SHA on fix/github-actions-audit
  ├── T1: JS/Yarn audit remediation (package.json, yarn.lock)   [independent]
  └── T2: Go module remediation (go.mod, go.sum)                [independent]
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
- Confirm `.github/` has zero diff against `main` and GitHub Actions `build` workflow succeeds on `fix/github-actions-audit`.
- Move `QQ-13` to `in_review` (do not merge to `main` without explicit user direction).

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| `node-gyp@13` incompatibility with forced `tar@8` | Medium | `node-gyp` is only pulled by macOS-optional `fsevents@2.3.3`; verify `yarn install --immutable`, `yarn test`, and `yarn build` locally and on Linux CI, and document the resolution pin clearly. |
| `vite` `8.2.1` → `>=8.2.4` config/bundle regression | Low | Run `yarn lint`, `yarn typecheck`, `yarn test`, and `CLOUDSDK_CORE_PROJECT=local-test yarn build` and compare bundle output. |
| `go.opentelemetry.io/otel` multi-module version skew | Low | Use `go get go.opentelemetry.io/otel/trace@v1.47.0` + `go mod tidy`; verify with `go vet`, `staticcheck`, `govulncheck`, and emulator-backed `yarn test`. |
| Local macOS host vs. Linux x86_64 CI runner environment differences | Medium | Ensure local checks use matching Node/Go/gcloud/Java tools where available and verify the final GitHub Actions `build` run on `ubuntu-latest` for `fix/github-actions-audit`. |
| New high-severity advisories published between planning and merge | Low | Both `T1` and `T2` acceptance criteria require `yarn npm audit --all --recursive --severity high` and `govulncheck` to exit `0` at submission and merge time. |

## Task Index

- `T1`: Fix high-severity Node/Yarn dependency vulnerabilities (`package.json`, `yarn.lock`) — no prerequisites.
- `T2`: Fix Go module vulnerability (`go.mod`, `go.sum`) — no prerequisites.

(See `spec/fix-github-actions-audit/tasks.md` for full task descriptions, acceptance criteria, and verification commands.)
