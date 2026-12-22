# Contracts: Retire Gulp and Remove Unnecessary Dependencies

## 1. Module Contract: `scripts/processes.mjs`

Exports (ESM, Node.js built-ins only):

- `startCommand(command: string, args: string[], options?: SpawnOptions): { child: ChildProcess, completion: Promise<void> }`
  - Spawns `command` with `args` (argument array; never `shell: true`), default `stdio: 'inherit'`, and `detached: process.platform !== 'win32'` (POSIX process-group isolation so `go run` and `gcloud`/Java emulator descendants are reaped together).
  - `completion` resolves when `child` exits with `code === 0`.
  - `completion` rejects with an `Error` on spawn `'error'` or non-zero exit / signal termination; on non-zero exit or signal, `error.exitCode` is set to `code || 1`.
  - Attaches an internal no-op `.catch(() => {})` on `completion` so early companion failure before `await` never causes an unhandled rejection.
- `stopProcessGroup(child: ChildProcess, options?: { graceMs?: number }): Promise<void>`
  - Safe no-op if `child.pid === undefined`.
  - Sends `SIGTERM` to `-child.pid` on POSIX (`child.kill('SIGTERM')` on Windows), ignoring `ESRCH`.
  - Waits up to `graceMs` (default `5000`) for `child` exit; sends `SIGKILL` to the process group (also reaping any remaining descendants even if parent exited early, ignoring `ESRCH`) and awaits `child` exit, clearing its timer in `finally`.

## 2. Module & CLI Contract: `scripts/project-tasks.mjs`

CLI invocation: `node scripts/project-tasks.mjs <clean|copy|test|start|deploy>`

- Invalid or missing task name: throws `Error('Usage: node scripts/project-tasks.mjs clean|copy|test|start|deploy')` and exits with code `1`.
- `CLOUDSDK_CORE_PROJECT` requirement:
  - `clean`: does **NOT** require `CLOUDSDK_CORE_PROJECT`.
  - `copy`, `test`, `start`, `deploy`: MUST fail fast with `Error('No CLOUDSDK_CORE_PROJECT environmental variable set!')` and exit code `1` when unset or empty.
- Exported functions:
  - `cleanBuildArtifacts({ cwd = process.cwd() } = {}): Promise<void>`
    - Removes `join(cwd, 'dist')` and `join(cwd, 'out-tsc')` using `fs.promises.rm(..., { recursive: true, force: true })`. Idempotent when directories do not exist.
  - `copyApplication({ cwd = process.cwd() } = {}): Promise<void>`
    - Preserves existing Vite bundle output already present in `dist/`.
    - Copies all required root files into `dist/` preserving relative paths: `app.yaml`, `build_info.json`, `go.sum`, `go.mod`, `favicon.ico`, `lit-localize.json`, `manifest.json`, `robots.txt` (fails if any required file is missing).
    - Uses `node:fs/promises` `glob` to copy `images/**` and `**/*.go` preserving relative paths while explicitly excluding:
      - `dist`, `dist/**`, `**/dist/**`
      - `node_modules`, `node_modules/**`, `**/node_modules/**`
      - `out-tsc`, `out-tsc/**`, `**/out-tsc/**`
      - hidden/dot directories and files (`.*/**`, `**/.*/**`, e.g. `.dev/`, `.git/`, `.yarn/`)
      - `**/*_test.go`
  - `waitForDatastore(child, { timeoutMs = 30_000, fetchHealth = fetch, signal } = {}): Promise<void>`
    - Polls `http://localhost:23333/` (1s per-request timeout combined with `signal` via `AbortSignal.any` when `signal` is provided) every up to 250ms until `response.ok`.
    - Throws immediately if `signal` aborts, if `child.exitCode !== null || child.signalCode !== null` (`'Datastore emulator exited before becoming ready'`), or once `timeoutMs` expires (`'Timed out waiting for the Datastore emulator'`).
  - `runProjectTask(task: 'clean' | 'copy' | 'test' | 'start' | 'deploy'): Promise<void>`
    - `clean`: runs `cleanBuildArtifacts({ cwd })`.
    - `copy`: runs `app-tools buildinfo generate -f build_info.json`, then `copyApplication({ cwd })`.
    - `deploy`: runs `gcloud -q app deploy --no-promote --project=<project>` with `cwd: join(cwd, 'dist')`.
    - `test` / `start`:
      1. Checks all resolved `localhost` addresses on port `23333` (`ipv6Only: address.includes(':')`, ignoring `EADDRNOTAVAIL`/`EAFNOSUPPORT`) and fails before spawning if port `23333` is occupied.
      2. Spawns `gcloud beta emulators datastore start --no-store-on-disk --use-firestore-in-datastore-mode --host-port=localhost:23333 --project=<project>` with `CLOUDSDK_CORE_PROJECT`, `DATASTORE_EMULATOR_HOST=localhost:23333`, `DATASTORE_PROJECT_ID`, and `GOOGLE_CLOUD_PROJECT`.
      3. Races `waitForDatastore` against unexpected emulator exit.
      4. Runs `go test -race -count=1 ./...` in `cwd` (for `test`) or `go run -tags local .` in `join(cwd, 'dist')` (for `start`), racing against unexpected emulator exit.
      5. Installs `SIGINT` (exit code `130`) and `SIGTERM` (exit code `143`) handlers, always stops all launched child process groups in `finally`, and removes signal listeners in `finally`.

## 3. Package Scripts & Dependency Contract (`package.json` & `yarn.lock`)

- Public script compatibility:
  - `clean`: `"node scripts/project-tasks.mjs clean"`
  - `build`: `"yarn clean && yarn i18n:build && vite build && node scripts/project-tasks.mjs copy"`
  - `deploy`: `"yarn build && node scripts/project-tasks.mjs deploy"`
  - `start`: `"yarn build && node scripts/project-tasks.mjs start"`
  - `test`: `"yarn test:frontend && yarn test:tooling && node scripts/project-tasks.mjs test"`
  - `test:tooling`: `"node --test test/tooling/*.test.mjs test/tooling/*.test.mts"`
- Required removals: `gulp`, `@types/gulp`, `rimraf` removed from `package.json` and absent from `yarn.lock`; `gulpfile.mjs` deleted; `gulpfile.mjs` exception removed from `eslint.config.mjs`.
- Dependency audit rule: No unused direct dependency may remain in `package.json` (`dependencies`, `devDependencies`, `resolutions`) or `go.mod`. Every retained entry must have verified usage or peer/security necessity, and `yarn install --immutable` must exit `0` without introducing missing-peer errors (`YN0002`).

## 4. Task Isolation & File-Ownership Contract

| Task ID | Owned Files (Writable) | Forbidden / Read-Only Files |
| --- | --- | --- |
| `T1` | `scripts/processes.mjs`, `scripts/project-tasks.mjs`, `test/tooling/processes.test.mjs`, `test/tooling/project-tasks.test.mjs` | `package.json`, `yarn.lock`, `gulpfile.mjs`, `eslint.config.mjs`, `AGENTS.md`, `README.md`, `.github/**`, `src/**`, `*.go`, `spec/**` |
| `T2` | `gulpfile.mjs` (delete), `package.json`, `yarn.lock`, `eslint.config.mjs`, `AGENTS.md`, `README.md` (and `go.mod`/`go.sum` ONLY if `go mod tidy` proves an unused module exists) | `.github/**`, `src/**`, `scripts/**`, `test/**`, `.go-version`, `.node-version`, `.yarnrc.yml`, `spec/**` |
