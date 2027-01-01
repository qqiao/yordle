# Implementation Plan: Fix GHSA-42h4-gpjh-8xhf (Replace @open-wc/eslint-config with Direct Plugins)

Source spec: `spec/fix-ghsa-42h4-gpjh-8xhf/spec.md`  
Contracts: `spec/fix-ghsa-42h4-gpjh-8xhf/contracts.md`  
Task list: `spec/fix-ghsa-42h4-gpjh-8xhf/tasks.md` (mirrored on parent issue `QQ-44`; coder sub-issue dispatched after Reviewer approval)

## Conclusion & Overview

Eliminate `domutils@3.2.2` (`GHSA-42h4-gpjh-8xhf` / `#197` High, plus `#196` and `#194` Medium) from `qqiao/yordle` on `fix/ghsa-42h4-gpjh-8xhf` via one atomic coder task (`T1`) that replaces `@open-wc/eslint-config` with direct ESLint plugin dependencies in `package.json`, `yarn.lock`, and `eslint.config.mjs`, guarded by a new `node:test` regression suite at `test/tooling/eslint-config.test.mjs`, followed by Leader review/merge (`Checkpoint 1`) and full local CI-equivalent verification (`Checkpoint 2`).

## Architecture Decisions

1. **Single atomic coder task (`T1`, 4 files):**
   - `package.json`, `yarn.lock`, `eslint.config.mjs`, and `test/tooling/eslint-config.test.mjs` must land together so every commit on `fix/ghsa-42h4-gpjh-8xhf` passes `yarn install --immutable` and `yarn lint`.
2. **Direct plugin composition with exact rule parity:**
   - Import and configure `eslint-plugin-import-x`, `eslint-plugin-lit`, `eslint-plugin-lit-a11y`, and `eslint-plugin-no-only-tests` directly in `eslint.config.mjs`, preserving every JS/TS rule from `@open-wc/eslint-config@13.1.0` while omitting `eslint-plugin-html` (sole path to `htmlparser2@10.1.0` → `domutils@3.2.2`) and unused `eslint-plugin-wc` (`wc-export` enabled zero rules).
   - Keep `eslintConfigPrettier` placed after semantic plugin rules and before repo-specific overrides.
3. **Automated lockfile & ESLint API regression test (`test/tooling/eslint-config.test.mjs`):**
   - Runs automatically under `yarn test:tooling`.
   - Enforces red-green TDD (fails on baseline before edits, passes after migration) and guards against reintroducing `domutils`/`htmlparser2`/`eslint-plugin-html`/`@open-wc/eslint-config`/`eslint-plugin-wc` or silently dropping any retained ESLint rule family.

## Dependency Graph

```text
Approved planning SHA on fix/ghsa-42h4-gpjh-8xhf
  └── T1: Replace @open-wc/eslint-config with direct plugins & add eslint-config.test.mjs
          (package.json, yarn.lock, eslint.config.mjs, test/tooling/eslint-config.test.mjs)
         │
         ▼
Checkpoint 1: Leader review (`code-review-and-quality` + `doubt-driven-development`),
              merge T1 into fix/ghsa-42h4-gpjh-8xhf, delete coder branch locally & on origin
         │
         ▼
Checkpoint 2: Full local CI-equivalent suite (JS + Go) on final fix/ghsa-42h4-gpjh-8xhf tip,
              report results on QQ-44, move QQ-44 to in_review
```

## Phases & Checkpoints

### Phase 1: Direct Plugin Migration & Regression Test (`T1`)
- Capture failing baseline (`yarn npm audit --all --recursive --severity high` and new `test/tooling/eslint-config.test.mjs`).
- Update `package.json`, refresh `yarn.lock` with Yarn `4.18.0`, migrate `eslint.config.mjs` to direct plugins per `contracts.md`.
- Run full frontend verification suite (`yarn install --immutable`, audits, `yarn lint`, `yarn typecheck`, `CLOUDSDK_CORE_PROJECT=local-test yarn test`, `CLOUDSDK_CORE_PROJECT=local-test yarn build`).

### Checkpoint 1: Review & Integration
- Leader reviews exact coder SHA using `code-review-and-quality` and `doubt-driven-development` against `spec.md`, `contracts.md`, and `tasks.md`.
- Leader merges verified submission into `fix/ghsa-42h4-gpjh-8xhf`, records resulting SHA, and deletes the completed coder branch locally and on `origin`.

### Checkpoint 2: Final End-to-End Verification & Handoff
- Leader runs full `.github/workflows/build.yml` command sequence locally (Go + Frontend) plus `yarn npm audit --all --recursive --severity moderate` on the final `fix/ghsa-42h4-gpjh-8xhf` tip.
- Leader reports branch, final SHA, integrated tasks, audit/check results, and moves `QQ-44` to `in_review`.

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Missing or misconfigured ESLint rule after removing `@open-wc/eslint-config` | Medium | Match exact rule table in `contracts.md` and assert rule families fire/allow via `new ESLint()` in `test/tooling/eslint-config.test.mjs` |
| `eslint-plugin-import-x` resolves an older version pulling `minimatch@10.x` | High | Pin `"eslint-plugin-import-x": "^4.19.0"` in `package.json` and assert `minimatch >= 11.0.11` and `glob >= 14.0.6` in `yarn.lock` |
| Existing `test/` or `src/` files fail lint after including `.mts` in test override globs | Low | Run `yarn lint` and `yarn typecheck` in `T1`; escalate to Leader before touching `src/` |
| Datastore emulator port `23333` busy during `yarn test` | Low | Confirm port `23333` is free before running `CLOUDSDK_CORE_PROJECT=local-test yarn test` |
| GitHub Dependabot UI shows alert `#197` as `open` until `fix/ghsa-42h4-gpjh-8xhf` merges into `main` | Low | Note explicitly in the final `QQ-44` handoff comment that alert `#197` (plus `#196` and `#194`) close automatically upon merge to `main` |

## Open Questions

None.
