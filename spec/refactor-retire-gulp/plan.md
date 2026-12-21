# Implementation Plan: Retire Gulp and Remove Unnecessary Dependencies

Source spec: `spec/refactor-retire-gulp/spec.md`  
Contracts: `spec/refactor-retire-gulp/contracts.md`  
Task list target: Multica issue `QQ-18` (coder sub-issues created after Reviewer approval of planning SHA)

## Overview

Retire Gulp and `rimraf` cleanly in two sequential, independently verifiable slices on overall branch `refactor/retire-gulp` off `main` (`118d86ba419a4ca8853d0601d0809272f2edbe37`). First (`T1`), land the zero-dependency Node.js 24 process and project-task helpers plus thorough TDD regression coverage without disturbing the existing build. Second (`T2`), cut over `package.json` scripts, delete `gulpfile.mjs`, prune `gulp`, `@types/gulp`, `rimraf`, and any other verified unnecessary dependencies, regenerate `yarn.lock`, and update repository docs and ESLint config.

## Architecture Decisions

1. **Pure Node.js 24 built-ins (`node:fs/promises`, `node:child_process`, `node:net`, `node:dns/promises`)** — Eliminates both `gulp` (and its ~1,300-line dependency graph) and `rimraf` (`fs.rm` replaces `rimraf dist/ out-tsc/`) without adding any third-party task runner or glob library.
2. **Two-module split (`scripts/processes.mjs` + `scripts/project-tasks.mjs`)** — Isolates POSIX process-group / signal reaping logic from task orchestration so both layers have focused, deterministic unit tests.
3. **Explicit dot-directory exclusions in `copyApplication`** — Explicitly excludes hidden directories (`.dev/`, `.git/`, `.yarn/`), generated directories (`dist/`, `out-tsc/`, `node_modules/`), and `**/*_test.go` so CI's `.dev/` Go toolchain cache is never copied into `dist/`.
4. **Evidence-based dependency audit in `T2`** — `gulp`, `@types/gulp`, and `rimraf` are definite removals; `@typescript/native`, `@types/node`, `resolutions`, and `go.mod` are audited empirically against `yarn install --immutable`, `yarn lint`, `yarn typecheck`, `yarn npm audit`, and `go mod tidy` so we neither leave dead packages nor break peer/type/security invariants.
5. **Fresh PR and clean PR `#133` retirement** — Open a new PR from `refactor/retire-gulp` to `main` (without carrying over PR `#133`'s stale `dependabot/*` branch or `tasks/` scratch files), then close PR `#133` and mark GitHub inbox thread `26237164546` done.

## Task List (Ordered Index)

### Phase 1: Task Helpers & Regression Tests
- `T1`: Implement Node.js 24 process and project-task helpers (`scripts/processes.mjs`, `scripts/project-tasks.mjs`) and regression tests (`test/tooling/processes.test.mjs`, `test/tooling/project-tasks.test.mjs`).

### Checkpoint 1 (Leader-Owned)
- Review `T1` with `code-review-and-quality` and `doubt-driven-development`; verify tooling tests and `yarn lint` pass; merge `T1` into `refactor/retire-gulp` and clean up `T1` branch.

### Phase 2: Cutover, Dependency Pruning & Documentation
- `T2` (depends on `T1`): Wire `package.json` scripts to `scripts/project-tasks.mjs`, delete `gulpfile.mjs`, remove `gulp`, `@types/gulp`, `rimraf` and any audited unnecessary dependencies, regenerate `yarn.lock`, update `eslint.config.mjs`, `AGENTS.md`, and `README.md`, and run full verification.

### Checkpoint 2 (Leader-Owned Finalization)
- Review `T2` with `code-review-and-quality` and `doubt-driven-development`; merge `T2` into `refactor/retire-gulp` and clean up `T2` branch.
- Run full verification suite on final `refactor/retire-gulp` tip; confirm zero Gulp/`rimraf` remnants and clean dependency audit.
- Push `refactor/retire-gulp`, open new PR (`QQ-18: Retire Gulp and remove unnecessary dependencies`) targeting `main`, close superseded PR `#133` referencing the new PR, mark GitHub notification thread `26237164546` read (`PATCH`) and done (`DELETE`), report results on `QQ-18`, and move `QQ-18` to `in_review`.

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| `.dev/` Go files copied into `dist/` during CI build | High (broken App Engine bundle / bloated `dist/`) | Explicitly exclude hidden/dot directories in `copyApplication` and cover `.dev/x.go` in `project-tasks.test.mjs` |
| Removing `@typescript/native` triggers Yarn `YN0002` or ESLint failure | Medium | Test removal empirically in `T2` with `yarn install --immutable` and `yarn lint`; keep only if required and record evidence |
| Orphaned Datastore emulator or Go server child processes on failure/Ctrl-C | High (port `23333` stuck, hanging CI) | Isolate children in POSIX process groups (`detached: true`) and test `SIGTERM`/`SIGKILL` reaping in `processes.test.mjs` and `project-tasks.test.mjs` |
| Local macOS/Linux environment missing Datastore emulator or `app-tools` | Medium | Check local toolchain availability and report any environment-blocked check honestly alongside CI run verification |

## Open Questions

None.
