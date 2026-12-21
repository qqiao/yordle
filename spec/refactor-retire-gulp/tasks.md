# Tasks: Retire Gulp and Remove Unnecessary Dependencies

Task list target: Multica issue `QQ-18` (coder sub-issues created after Reviewer approval of planning SHA)  
Source spec: `spec/refactor-retire-gulp/spec.md`  
Contracts: `spec/refactor-retire-gulp/contracts.md`  
Plan: `spec/refactor-retire-gulp/plan.md`

---

## Task T1: Implement Node.js 24 project-task helpers and tooling regression tests

**Description:** Create `scripts/processes.mjs` and `scripts/project-tasks.mjs` using only Node.js 24 built-in ESM modules to implement `clean`, `copy`, `test`, `start`, and `deploy` per `spec/refactor-retire-gulp/contracts.md`, together with comprehensive unit and regression tests in `test/tooling/processes.test.mjs` and `test/tooling/project-tasks.test.mjs`. Leave `package.json`, `gulpfile.mjs`, and docs untouched in this task so `T1` lands cleanly as an additive, independently verified slice.

**Acceptance criteria:**
- [ ] `scripts/processes.mjs` implements `startCommand` and `stopProcessGroup` with POSIX process-group isolation, argument-array spawning (no shell interpolation), graceful `SIGTERM` → `SIGKILL` escalation, and unhandled-rejection safety.
- [ ] `scripts/project-tasks.mjs` implements `cleanBuildArtifacts`, `copyApplication`, `waitForDatastore`, and `runProjectTask` supporting `clean`, `copy`, `test`, `start`, and `deploy` via CLI and named exports:
  - `clean` removes `dist/` and `out-tsc/` idempotently without requiring `CLOUDSDK_CORE_PROJECT`.
  - `copy` runs `app-tools buildinfo generate -f build_info.json` and copies all required root files, `images/**`, and non-test `**/*.go` preserving relative paths while keeping existing Vite files in `dist/` and excluding `dist/`, `node_modules/`, `out-tsc/`, hidden dot-directories (`.dev/`, `.git/`, `.yarn/`), and `**/*_test.go`.
  - `test` and `start` check port `23333` across resolved `localhost` addresses before starting the emulator, poll emulator readiness, run Go (`go test -race -count=1 ./...` or `go run -tags local .`), propagate failures, and reap owned process groups on error, `SIGINT` (exit `130`), or `SIGTERM` (exit `143`).
  - `deploy` invokes `gcloud -q app deploy --no-promote --project=<project>` in `dist/` (verified with a local stub executable only).
- [ ] `test/tooling/processes.test.mjs` and `test/tooling/project-tasks.test.mjs` cover TDD red→green cases for all behaviors above (including `.dev/foo.go` exclusion, Vite output preservation, missing `CLOUDSDK_CORE_PROJECT` rejection for non-`clean` tasks and acceptance for `clean`, occupied port `23333`, early emulator exit, timeout, `SIGINT`/`SIGTERM` cleanup, and stub-only `deploy`).
- [ ] All checks pass: `node --test test/tooling/processes.test.mjs test/tooling/project-tasks.test.mjs`, `yarn lint`, `yarn typecheck`.
- [ ] Scope check: `git diff --name-only <base-sha>..HEAD` contains only `scripts/processes.mjs`, `scripts/project-tasks.mjs`, `test/tooling/processes.test.mjs`, and `test/tooling/project-tasks.test.mjs`.

**Verification:**
- [ ] `node --test test/tooling/processes.test.mjs test/tooling/project-tasks.test.mjs`
- [ ] `yarn lint`
- [ ] `yarn typecheck`
- [ ] `git diff --name-only <base-sha>..HEAD`

**Dependencies:** Reviewer approval of the planning SHA on `refactor/retire-gulp`

**Files likely touched:**
- `scripts/processes.mjs`
- `scripts/project-tasks.mjs`
- `test/tooling/processes.test.mjs`
- `test/tooling/project-tasks.test.mjs`

**Estimated scope:** Medium (4 files)

---

## Task T2: Cut over scripts, retire Gulp, prune unnecessary dependencies, and update docs

**Description:** Delete `gulpfile.mjs`, wire `package.json` scripts (`clean`, `build`, `deploy`, `start`, `test`, `test:tooling`) to `scripts/project-tasks.mjs`, remove `gulp`, `@types/gulp`, `rimraf`, and any other demonstrably unnecessary direct dependencies/resolutions after auditing `package.json` and `go.mod`, regenerate `yarn.lock` with Yarn `4.18.0`, remove the `gulpfile.mjs` exception from `eslint.config.mjs`, and update `AGENTS.md` and `README.md`.

**Acceptance criteria:**
- [ ] `gulpfile.mjs` is deleted; `eslint.config.mjs` no longer references `gulpfile.mjs`.
- [ ] `package.json` scripts match `spec/refactor-retire-gulp/contracts.md` (`clean`, `build`, `deploy`, `start`, `test`, `test:tooling`), with `gulp`, `@types/gulp`, and `rimraf` removed and absent from `yarn.lock` (along with their exclusive transitive chains such as `chokidar`, `gulp-cli`, `glob-watcher`, `vinyl-fs`).
- [ ] Dependency audit completed and reported in the sub-issue comment:
  - Verified whether `@typescript/native`, `@types/node`, each `resolutions` entry (`@xmldom/xmldom`, `lit`, `node-gyp/tar`), and each direct `go.mod` module (`go mod tidy`) is needed; removed any that are unnecessary without introducing `YN0002` peer errors, lint/typecheck/test/build regressions, or security advisories, and documented the exact reason for every retained entry.
  - No `package-lock.json` or `tasks/` scratch files created.
- [ ] `AGENTS.md` and `README.md` updated to replace `gulpfile.mjs` with `scripts/project-tasks.mjs` (and remove stale Redux reference in `README.md` if present).
- [ ] Full verification passes:
  - `yarn install --immutable`
  - `yarn clean` (without `CLOUDSDK_CORE_PROJECT` set!)
  - `yarn lint`
  - `yarn typecheck`
  - `yarn test:frontend && yarn test:tooling`
  - `CLOUDSDK_CORE_PROJECT=local-test yarn test`
  - `CLOUDSDK_CORE_PROJECT=local-test yarn build`
  - `yarn npm audit --all --recursive --severity high`
  - `yarn npm audit --all --recursive --severity moderate`
  - `go vet ./...`
  - `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`
  - `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] Before/after dependency footprint (`yarn.lock` line/package count, `yarn build` / `yarn test` timings) reported on the sub-issue.

**Verification:**
- [ ] `yarn install --immutable && yarn clean && yarn lint && yarn typecheck`
- [ ] `CLOUDSDK_CORE_PROJECT=local-test yarn test && CLOUDSDK_CORE_PROJECT=local-test yarn build`
- [ ] `yarn npm audit --all --recursive --severity high && yarn npm audit --all --recursive --severity moderate`
- [ ] `go vet ./... && GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./... && go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`
- [ ] `git diff --name-only <base-sha>..HEAD`

**Dependencies:** `T1` verified and merged into `refactor/retire-gulp`

**Files likely touched:**
- `gulpfile.mjs` (deleted)
- `package.json`
- `yarn.lock`
- `eslint.config.mjs`
- `AGENTS.md`
- `README.md`

**Estimated scope:** Medium (6 files)

---

## Integration & Finalization Checkpoints (Leader-Owned, After `T1` and `T2`)

- [ ] **Checkpoint 1:** `T1` reviewed, merged into `refactor/retire-gulp`, coder branch deleted locally and on `origin`.
- [ ] **Checkpoint 2:** `T2` reviewed, merged into `refactor/retire-gulp`, coder branch deleted locally and on `origin`.
- [ ] **Checkpoint 3:** Final `doubt-driven-development` verification on `refactor/retire-gulp` tip; push `refactor/retire-gulp`; open fresh PR `QQ-18: Retire Gulp and remove unnecessary dependencies` targeting `main`; close superseded PR `#133` referencing the new PR; mark GitHub inbox thread `26237164546` read (`PATCH`) and done (`DELETE`); report final summary on `QQ-18` and move `QQ-18` to `in_review`.
