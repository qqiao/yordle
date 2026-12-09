# Implementation Plan: Address Open GitHub Security Advisories (GHSAs)

Source spec: `spec/fix-address-ghsas/spec.md`  
Contracts: `spec/fix-address-ghsas/contracts.md`  
Task list: `spec/fix-address-ghsas/tasks.md` (mirrored on parent issue `QQ-16` and dispatched via Multica coder sub-issue after Reviewer approval)

## Conclusion & Overview

Remediate all 4 open medium-severity Dependabot advisories on `qqiao/yordle` (`GHSA-g3hv-75wg-m249` and `GHSA-c859-jr93-m5j4` in `minimatch`; `GHSA-qxr8-q827-836c` and `GHSA-c6wh-w8c3-cv3g` in `glob`) on branch `fix/address-ghsas` via one focused coder task (`T1`) updating `package.json` and `yarn.lock` using native in-range upstream releases, followed by Leader review/merge, full CI-equivalent verification, Leader-owned GitHub inbox cleanup (marking thread `24713586325` read and done), and delivery of the final GHSA summary report on `QQ-16`.

## Architecture Decisions

1. **Single focused coder task (`T1`: `package.json`, `yarn.lock`):**
   - All 4 open Dependabot alerts exist solely in `yarn.lock` (`devDependencies`), while Go has 0 open Dependabot alerts (`#172` already resolved by PR `#138`) and code scanning has 0 open alerts.
   - Keeping all JS/Yarn manifest and lockfile updates in one atomic task avoids duplicate lockfile resolution passes and enables full `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`, and `yarn npm audit` verification in one step.
2. **Native in-range upgrades without new `resolutions` overrides:**
   - Upstream npm releases resolve every affected dependency chain cleanly within existing semver caret ranges:
     - `rimraf` `^6.1.3` → `6.1.4` (depends on `glob@^14.0.3` → resolves `glob >= 14.0.6`).
     - `eslint` `^10.8.1` → `10.16.0` (depends on `minimatch@^11.0.5`) and `@eslint/config-array` `0.23.5` → `0.23.7` (depends on `minimatch@^11.0.5`).
     - `typescript-eslint` `^8.66.0` → `8.75.0` (`@typescript-eslint/typescript-estree` depends on `minimatch@^11.0.1`).
     - `eslint-plugin-import-x` `^4.16.2` → `4.19.0` (depends on `minimatch@^9.0.3 || ^10.1.2 || ^11.0.8` under `@open-wc/eslint-config@^13.1.0`).
   - Upgrading `eslint-plugin-import-x` to `>= 4.19.0` (and refreshing `glob`/`rimraf`/`eslint`/`typescript-eslint`) eliminates any lingering `minimatch@10.x` or `glob@13.x` entries so `minimatch` converges on a single `>= 11.0.8` resolution and `glob` converges on `>= 14.0.6` with zero new `package.json` `resolutions`.
3. **Leader-owned post-integration GitHub inbox cleanup and reporting:**
   - Only after `T1` merges onto `fix/address-ghsas` and passes the full local CI-equivalent suite plus GitHub Actions `build`, the Leader marks notification thread `24713586325` as read and done via `gh api` and posts the final GHSA summary report on `QQ-16`.

## Dependency Graph

```text
Approved planning SHA on fix/address-ghsas
  └── T1: Upgrade npm devDependencies & refresh yarn.lock (package.json, yarn.lock)
         │
         ▼
Checkpoint 1: Leader review (`code-review-and-quality` + `doubt-driven-development`),
              merge T1 into fix/address-ghsas, delete coder branch
         │
         ▼
Checkpoint 2: Full local CI-equivalent suite (JS + Go) + GitHub Actions `build` green
         │
         ▼
Checkpoint 3: Mark GitHub inbox thread 24713586325 read & done, post GHSA summary report on QQ-16, move QQ-16 to in_review
```

## Phases & Checkpoints

### Phase 1: Dependency Remediation (`T1`)
- Dispatch `T1` to one coder on an isolated branch from the approved `fix/address-ghsas` planning SHA.
- Coder captures failing baseline (`yarn npm audit --all --recursive --severity moderate`), applies native upgrades, verifies zero vulnerable `glob`/`minimatch` versions in `yarn.lock`, and runs the full frontend audit, lint, typecheck, test, and build checks.

### Checkpoint 1: Review & Integration
- Leader reviews the coder SHA against `spec.md`, `contracts.md`, and `tasks.md`, runs verification checks directly, merges `T1` into `fix/address-ghsas`, and deletes the coder branch locally and on `origin`.

### Checkpoint 2: Final End-to-End Verification
- Leader runs the complete `.github/workflows/build.yml` command sequence (Go + Frontend) plus `yarn npm audit --all --recursive --severity moderate` on the final `fix/address-ghsas` tip and confirms GitHub Actions `build` succeeds.

### Checkpoint 3: Inbox Cleanup & Reporting
- Leader marks GitHub notification thread `24713586325` as read (`PATCH`) and done (`DELETE`) and verifies it is cleared from unread/inbox notifications.
- Leader posts the comprehensive GHSA summary report on `QQ-16` and moves `QQ-16` to `in_review`.

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| ESLint `10.16.0` or `typescript-eslint@8.75.0` minor release flags new lint warnings | Medium | Run `yarn lint` and `yarn typecheck` in `T1` and Checkpoint 2; escalate to Leader before touching any source/config files if a rule breaks |
| Duplicate older `minimatch@10.x` or `glob@13.x` remains in `yarn.lock` alongside `11.0.8+`/`14.0.6+` | High | Explicitly inspect all `glob@npm:` and `minimatch@npm:` blocks in `yarn.lock` and verify `yarn npm audit --all --recursive --severity moderate` exits `0` |
| GitHub notification `PATCH`/`DELETE` fails due to token scope or API error | Medium | Surface exact HTTP status/error in the `QQ-16` summary report rather than ignoring it; never mask failures |
| Datastore emulator port `23333` busy during `yarn test` | Low | Ensure no leftover emulator occupies `23333` before running `CLOUDSDK_CORE_PROJECT=local-test yarn test` |
| GitHub Dependabot UI keeps alerts #176, #177, #190, #191 `open` until `fix/address-ghsas` merges into `main` | Low | Document clearly in the final summary report that alerts are fixed on `fix/address-ghsas` and auto-close on GitHub once merged to `main` |

## Open Questions

None.
