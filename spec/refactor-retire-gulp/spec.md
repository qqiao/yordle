# Spec: Retire Gulp and Remove Unnecessary Dependencies — V1

## Conclusion & Confirmed Intent

- **Goal:** Retire Gulp (`gulp`, `@types/gulp`, `gulpfile.mjs`) from `qqiao/yordle` on branch `refactor/retire-gulp` off `main` (`118d86ba419a4ca8853d0601d0809272f2edbe37`), replace its task orchestration with small Node.js 24 built-in ESM helpers and regression tests, remove all unnecessary dependencies (`gulp`, `@types/gulp`, `rimraf`, plus any verified unused direct dependencies or redundant lockfile/module entries), open a fresh PR targeting `main`, and close superseded PR `#133` (and mark GitHub inbox thread `26237164546` done).
- **Confirmed constraints (from Reviewer Qian Qiao on `QQ-18`):**
  1. Overall working branch is `refactor/retire-gulp` off `main` (`118d86ba419a4ca8853d0601d0809272f2edbe37`).
  2. Open a brand-new PR to `main` (do not reuse PR `#133`'s `dependabot/npm_and_yarn/source-map-js-1.2.2` branch); close superseded PR `#133` and mark its GitHub notification thread (`26237164546`) read and done once the replacement PR is opened.
  3. Remove all unnecessary dependencies while keeping all public Yarn commands, CI security gates, and toolchain pins intact.
  4. Do not commit temporary scratch directories (such as `tasks/` from PR `#133`).

## Objective

`gulpfile.mjs` currently wraps only four lightweight tasks (generating `build_info.json` and copying runtime files to `dist/`, running the Datastore emulator for `go test -race`, starting the local emulator + Go server, and invoking `gcloud app deploy`), while pulling ~1,300 lines of legacy transitive dependencies into `yarn.lock`. Similarly, `rimraf` is used solely by `yarn clean` to remove `dist/` and `out-tsc/`, which Node.js 24 handles natively via `node:fs/promises`.

Replacing Gulp and `rimraf` with zero-dependency Node.js 24 ESM helpers (`scripts/processes.mjs`, `scripts/project-tasks.mjs`) and auditing remaining direct dependencies (`package.json`, `resolutions`, `go.mod`) eliminates legacy dependency maintenance and audit surface while preserving every public command and behavior.

## Dependency Audit Baseline (`main` at `118d86ba`)

| Ecosystem | Package / Entry | Current Role | Planned Action |
| --- | --- | --- | --- |
| npm (`devDependencies`) | `gulp` (`^5.0.1`) | Task runner in `gulpfile.mjs` | **Remove** — replaced by `scripts/project-tasks.mjs` |
| npm (`devDependencies`) | `@types/gulp` (`^4.0.18`) | Type defs for Gulp; pulls `chokidar` | **Remove** — unused once Gulp is retired |
| npm (`devDependencies`) | `rimraf` (`^6.1.4`) | Only used by `yarn clean` (`rimraf dist/ out-tsc/`) | **Remove** — replaced by native `fs.rm` in `scripts/project-tasks.mjs clean` |
| npm (`devDependencies`) | `@typescript/native` (`npm:typescript@^7.0.2`) | Declared peer (`"*"`) of `@typescript-eslint/typescript-estree@8.75.0` | **Audit in `T2`** — remove only if `yarn install --immutable` (no `YN0002` peer errors), `yarn lint`, and `yarn typecheck` stay clean; otherwise keep and record evidence |
| npm (`devDependencies`) | `@types/node` (`^26.2.0`) | Node types for `vite.config.mjs` and `.mts` tooling/frontend tests | **Audit in `T2`** — verify whether required by `yarn typecheck` / `yarn lint` / editor tooling; keep if needed and document evidence |
| npm (`devDependencies`) | `@eslint/js`, `@open-wc/eslint-config`, `eslint`, `eslint-config-prettier`, `globals`, `typescript-eslint`, `prettier`, `@lit/localize-tools`, `typescript`, `vite` | Active lint, format, i18n, typecheck, and Vite build tooling | **Keep** — actively used |
| npm (`dependencies`) | `@lit/context`, `@lit/localize`, `@lit/task`, `@material/web`, `lit`, `pwa-helpers` | All 6 directly imported under `src/` | **Keep** — actively used |
| npm (`resolutions`) | `@xmldom/xmldom` (`0.8.15`), `lit` (`^3.3.3`), `node-gyp/tar` (`^8.0.2`) | `@lit/localize-tools`, `@material/web`/`lit`, and `vite` → optional `fsevents` → `node-gyp` | **Audit in `T2`** — remove any resolution whose target disappears from `yarn.lock` without breaking audits; keep those still required |
| Go (`go.mod`) | `datastore`, `purell`, `buildinfo`, `webapp/v2` | All 4 imported by Go packages | **Audit in `T2`** — verify with `go mod tidy` (expect clean no-op; prune only if genuinely unused) |

## Tech Stack

- **Backend / Runtime:** Go `1.26.12` (`go 1.26.0`, `toolchain go1.26.12`), Google Cloud Datastore emulator (`gcloud` 587.0.0), Java 21.
- **Frontend / Tooling:** Node.js `24.19.0` (`.node-version`), Yarn `4.18.0` (`.yarn/releases/yarn-4.18.0.cjs`), Vite `^8.4.1`, Lit `^3.3.3`, ESLint `^10.16.0`, Prettier `^3.9.6`, `github.com/qqiao/app-tools@v1.0.0`.
- **Task Helpers:** Node.js 24 built-in ESM modules only (`node:child_process`, `node:dns/promises`, `node:fs/promises`, `node:net`, `node:path`, `node:timers/promises`, `node:url`).

## Commands

All existing public Yarn scripts preserve their names and semantics:
- `yarn clean` — remove `dist/` and `out-tsc/` (does **not** require `CLOUDSDK_CORE_PROJECT`)
- `CLOUDSDK_CORE_PROJECT=local-test yarn build` — `yarn clean && yarn i18n:build && vite build && node scripts/project-tasks.mjs copy`
- `CLOUDSDK_CORE_PROJECT=local-test yarn test` — `yarn test:frontend && yarn test:tooling && node scripts/project-tasks.mjs test`
- `CLOUDSDK_CORE_PROJECT=local-test yarn start` — `yarn build && node scripts/project-tasks.mjs start`
- `CLOUDSDK_CORE_PROJECT=<project> yarn deploy` — `yarn build && node scripts/project-tasks.mjs deploy` (verified via local stub only; never executed against a real GCP project)
- `yarn lint`, `yarn lint:filenames`, `yarn format`, `yarn typecheck`, `yarn i18n:extract`, `yarn i18n:build`, `yarn test:frontend`, `yarn test:tooling` — preserved and passing
- Full CI verification:
  - `go vet ./...`
  - `GOTOOLCHAIN=go1.26.12 go run honnef.co/go/tools/cmd/staticcheck@2026.1 ./...`
  - `yarn install --immutable`
  - `yarn lint`
  - `yarn typecheck`
  - `CLOUDSDK_CORE_PROJECT=local-test yarn test`
  - `CLOUDSDK_CORE_PROJECT=local-test yarn build`
  - `yarn npm audit --all --recursive --severity high`
  - `yarn npm audit --all --recursive --severity moderate`
  - `go run golang.org/x/vuln/cmd/govulncheck@v1.6.0 ./...`

## Project Structure

- `scripts/processes.mjs` — process spawning (`startCommand`) and POSIX process-group / Windows process termination (`stopProcessGroup`)
- `scripts/project-tasks.mjs` — CLI and exported functions for `clean`, `copy`, `test`, `start`, and `deploy`
- `test/tooling/processes.test.mjs` — regression tests for `startCommand` and `stopProcessGroup`
- `test/tooling/project-tasks.test.mjs` — regression tests for `clean`, `copy`, Datastore readiness/port conflict, signal cleanup, and stub-only `deploy`
- `gulpfile.mjs` — deleted in `T2`
- `package.json`, `yarn.lock`, `eslint.config.mjs`, `AGENTS.md`, `README.md` — updated in `T2`

## Code Style

- GPL-2.0 Yordle license header at the top of new `.mjs` files (matching `scripts/check-typescript-filenames.mjs` / existing files).
- ESM with explicit `node:` specifiers (`import { spawn } from 'node:child_process';`), Prettier defaults (`singleQuote: true`, `arrowParens: 'avoid'`), camelCase functions/variables, lowercase kebab-case filenames.
- Argument arrays passed directly to `spawn` (never shell string interpolation).

```js
import { spawn } from 'node:child_process';

export function startCommand(command, args, options = {}) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    ...options,
    detached: process.platform !== 'win32',
  });
  // ...
}
```

## Testing Strategy

- Framework: Node.js 24 built-in `node:test` + `node:assert/strict`.
- Unit & regression coverage in `test/tooling/processes.test.mjs` and `test/tooling/project-tasks.test.mjs` using isolated temp directories, mock health fetchers, and stub executables on `PATH` (never real GCP projects or deployments).
- End-to-end verification against the local Datastore emulator (`CLOUDSDK_CORE_PROJECT=local-test yarn test` and `CLOUDSDK_CORE_PROJECT=local-test yarn build`) plus all CI Go/frontend checks.

## Boundaries

- **Always:** Use Yarn `4.18.0` (`yarn install --immutable` / `yarn remove` / `yarn install`), pass argument arrays to `spawn`, preserve GPL headers and formatting, clean up owned child process groups on error/`SIGINT`/`SIGTERM`, verify with full test/build/audit commands.
- **Ask first:** Changing `.github/workflows/build.yml`, changing toolchain pins (`.go-version`, `.node-version`, `packageManager`, `scripts/setup-dev.sh`), adding any third-party dependency, modifying runtime application code under `src/` or `*.go`, or merging into `main`.
- **Never:** Run `npm install` or create `package-lock.json`, add `tasks/` scratch files, weaken audit/lint/test checks, run a real `gcloud app deploy` or connect tests to a real GCP project, or leave orphaned emulator/Go child processes running.

## Success Criteria

1. `gulpfile.mjs` is deleted; `gulp`, `@types/gulp`, and `rimraf` (and their exclusive transitive chains including `chokidar`, `gulp-cli`, `glob-watcher`, `vinyl-fs`) are absent from `package.json` and `yarn.lock`.
2. Every remaining direct dependency and `resolutions` entry in `package.json` and direct `require` in `go.mod` is verified necessary with documented audit evidence; zero unused dependencies remain.
3. `yarn clean` removes `dist/` and `out-tsc/` without requiring `CLOUDSDK_CORE_PROJECT`.
4. `CLOUDSDK_CORE_PROJECT=local-test yarn build` preserves Vite outputs in `dist/` and copies all required root files, `images/**`, and non-test `**/*.go` files with source-relative paths while excluding `dist/`, `node_modules/`, `out-tsc/`, hidden directories (`.dev/`, `.git/`, `.yarn/`, etc.), and `**/*_test.go`.
5. `CLOUDSDK_CORE_PROJECT=local-test yarn test` and `yarn start` fail fast if port `23333` is already occupied, wait for Datastore emulator readiness before running Go, propagate non-zero exit codes, and terminate owned child process groups cleanly on failure, `SIGINT`, or `SIGTERM`.
6. All CI verification commands (`go vet`, `staticcheck`, `yarn install --immutable`, `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`, `yarn npm audit` at `high` and `moderate`, `govulncheck`) exit `0`.

## Out of Scope (Deferred)

- Replacing `pwa-helpers` or refactoring frontend UI/routing under `src/` — separate product refactor unrelated to Gulp retirement.
- Upgrading Node.js, Yarn, Go, or gcloud toolchain pins — already up to date and out of scope.
- Eliminating transitive dependencies owned solely by `@lit/localize-tools` or `vite` (e.g. `fsevents` → `node-gyp`) — upstream tool dependencies, not Gulp.

## Open Questions

None — branch name (`refactor/retire-gulp`) and Gulp retirement scope were explicitly confirmed by Qian Qiao on `QQ-18`.
