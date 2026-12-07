# TODO — Clavis

## v1.3.9 (2026-12-07) — vitest 5 upgrade + maintenance

- [x] **PR #13 — vitest 5 upgrade** — `vitest` 4.1.11 → 5.1.2, `@vitest/coverage-v8` 4.1.11 → 5.1.2, `@vitest/browser-playwright` 4.1.11 → 5.1.2; `vitest.config.mts` adds `configDefaults.exclude` for v5 compatibility. All gates pass: 616/616 vitest, coverage 83.1/73.34/82.15/84.26 (thresholds 80/70/75/80 ✅), typecheck:all 0, lint 0, build OK, e2e 20/20 against packaged AppImage.
- [x] **PR #11 — TypeScript 7 upgrade** — **CLOSED 2026-12-07 (wontfix)**: `@typescript-eslint` v8 peerDep requires TS `<6.1.0`; v9 (TS 7 support) not released. Blockers: 1) `@typescript-eslint/eslint-plugin@8.x` peerDep `typescript: >=4.8.4 <6.1.0`; 2) TS 7 removes `moduleResolution: node` alias. Revisit when @typescript-eslint v9 lands (Dependabot will auto-create new PR).
- [x] **Release** — `v1.3.9` tagged/pushed (`f02697b`). CI run `47847691968`: quality ✅, e2e (en/pt) ✅, e2e-cross (win/mac) ✅, build (ubuntu/win) ✅, build (macos) **cancelled** (runner queue — known gap). Release job skipped. Recover with `gh run rerun --failed`.

**Gates:** 616/616 vitest, coverage thresholds met, typecheck:all 0, lint 0, build OK, e2e 20/20 (Linux + cross-platform).

---

## v1.0.1 (2026-11-09) — Medium audit sweep + release

- [x] **SEC-02/03/04** — password buffer zeroing, dir permissions, import TOCTOU+token cap (`5ef85d0`)
- [x] **DATA-02/03** — saveDrawer schema validation, discriminated store errors (`4c66d41`, `d4ea93a`)
- [x] **QA-02/03/04** — windowOptions factory, coverage thresholds, lint scripts+max-warnings (`85f066d`, `db4430d`, `de3688f`)
- [x] **YAML fix** — quote Coverage step name (`ec3044d`)
- [x] **Release** — `v1.0.1` tagged/pushed/published (6 assets, 9/9 green) (`9fab766` → `ec3044d`)

**Gates:** 588/588 vitest, 14/14 e2e (Linux), e2e-cross macOS/Windows ✅, lint 0, typecheck clean.

---

## Release hygiene — version drift (2026-10-27)

- [x] **The published `v0.6.13-beta` is not `0.6.13`.** Measured: `git show v0.6.13-beta:package.json` reads
      `0.6.12-beta`, and all six assets are named `clavis-0.6.12-beta*`. The in-app update check compares
      `tag_name` with `app.getVersion()`, so every 0.6.12 user is offered a byte-identical "update".
      The tag was also force-moved to `30c019c` **after** publication — the assets came from `831c20a`
      (run `40236278956`) and the moved tag's run (`40334908599`) was **cancelled**, so QA-03, UX-02 and
      the e2e teardown are in `main` but in no binary. **Fixed in `v0.6.14-beta` (2026-10-27):** version
      bumped, the asar's own `package.json` verified to read `0.6.14-beta` (that check covers the version
      only — Forge strips `config.forge` from the copied `package.json`, so it is verified in the source:
      5 makers, ad-hoc-sign plugin, icon), shipped from the tip of `main`.
- [x] **The version bump is manual, so it can be forgotten again.** `scripts/check-tag-version.sh` + `npm run check:tag`; step `Tag/version guard (CI)` added to `quality` in `.github/workflows/release.yml`. Fails when `github.ref_name` is `v*` and does not match `package.json` (the `v0.6.13-beta` class); exits 0 on PR/branch (no tag ref). Tested: `v0.6.15-beta` → OK; `v0.6.13-beta` → MISMATCH exit 1.

## Code audit 2026-10-30 — v1.0.0 readiness (`audits/audit_2026-10-30.md`)

45 findings: **0 Critical · 4 High · 21 Medium · 20 Low**. The report is the source of truth for evidence
(file:line) and fix snippets; this section is the actionable checklist. No project file was changed by the audit.

**Measured gate state (working tree, 2026-10-30):** `lint` 0 errors / 2 warnings · `typecheck` 0 ·
`typecheck:test` **2 errors** · **573/573** vitest across **58** files · coverage 82.53 / 72.04 / 80.06 / 83.77 ·
e2e **14/14** · `npm audit --omit=dev` **1 high** · `npm audit` **43** (4 critical / 32 high / 7 moderate) ·
`bash -n scripts/release-phase.sh` exit 2.

### Blockers — the tag is blocked until these are green

- [x] **QA-01 — `typecheck:test` red (working tree only).** `tests/types-smoke.test.ts:16-17` reads
      `DrawerMetadata`/`Result` as runtime properties of a module where they are type-only → `TS2339`.
      HEAD `f4c73ad` passes. Fix: cast the imported module to `Record<string, unknown>` (or drop the
      erasure test), and commit the fix **with** the P3.31b work. Also commit the still-untracked
      `scripts/check-tag-version.sh` that `.github/workflows/release.yml:56` already calls.
      **VERIFIED CLOSED 2026-10-30:** `typecheck:test` exit 0; the test now asserts only runtime values;
      the guard script is tracked; `v1.0.0`→exit 0, `v0.6.15-beta`→exit 1, branch→exit 0.
- [x] **DATA-01 — Concurrent saves lose the newer edit.** `saveDrawer` is an unsynchronized
      read-modify-write (`store.ts:576-660`) and `ViewDrawer.handleSave` (`ViewDrawer.tsx:73-97`) has no
      `saving` guard, so Ctrl+S can start a second save that renames over the first. Fix: `withDrawerLock(id, …)`
      promise chain shared by save/delete/import + `if (saving || deleting) return;`. Regression test: two
      un-awaited saves must not lose the second content.
      **VERIFIED CLOSED 2026-10-30 (reported defect):** `withDrawerLock` at `store.ts:16-23`, used by
      `saveDrawer` (`:580`); renderer guard `ViewDrawer.tsx:74`. Measured I/O `read→rename→read→rename` for
      two same-tick saves. **Residual closed before the re-issued tag:** `deleteDrawer` and `importDrawerRaw`
      now take the same lock, and `tests/store-concurrent-save.test.ts` pins the serialization.
- [x] **SEC-01 — Production dependency advisory + no audit gate.** `zod 4.5.4` → GHSA-mrhx-c7xc-m3w5 (memory
      exhaustion on oversized constrained collections) in the module that parses untrusted `.clavis` files.
      Fix: `"zod": "^4.6.6"`, lockfile refresh, and `npm audit --omit=dev --audit-level=high` in `quality`.
      **VERIFIED CLOSED 2026-10-30:** `zod ^4.6.7` in manifest and lock, installed and suite re-run
      (573/573), `npm audit --omit=dev` 0, CI step at `release.yml:60-61`. Note: local `node_modules` was
      stale at 4.5.4 until refreshed — the pre-verification "gates green" run used the vulnerable copy;
      CI's `npm ci` installs 4.6.7.
- [x] **UX-01 — A backdrop click defeats Escape and the focus trap** in 4 of 5 modals (listeners were on the
      overlay; focus falls to `<body>`). **CLOSED 2026-10-30 (re-issued v1.0.0):** `useModalKeyboard` and
      `useFocusTrap` now both listen on `document`, so Escape closes the dialog and Tab / Shift+Tab pull focus
      back to the first / last control inside it; `tests/ux01-backdrop-focus.test.tsx` covers the three keys
      from `<body>`, and `tests/ux08-cancellable-unlock.test.tsx` pins the Escape case.
- [x] **REL-08 — v1.0.0 is tagged but NOT published.** The tag `v1.0.0` (`9709abf`) was pushed and tag run
      `41101945946` ran: 8/8 jobs green (`quality`, both `e2e` locales, both `e2e-cross` legs, three `build`
      targets), **`release` failed** in 3m59s at `Verify downloaded artifacts` with
      `FAIL name mismatch: clavis.dmg (expected version 1.0.0)` — `maker-dmg` emits the unversioned `clavis.dmg`,
      and the check (added 2026-10-30, after `v0.6.15-beta` shipped) had never run on a tag before.
      **FIXED AND PUBLISHED 2026-10-30:** the macOS build step now renames the `.dmg` to
      `clavis-${version}.dmg`; the tag was re-created at `c4404d2` after the fixes (safe — no Release object had
      been created), and tag run `41105274767` is **9/9 green**. Release `v1.0.0` published at 18:22Z with 6
      assets, all versioned (`clavis-1.0.0.dmg` included), `prerelease: false`; `/releases/latest` = `v1.0.0`.

### Medium — close before the 1.0 tag (evidence + snippets in the report)

- [x] **SEC-02** — `createDrawer` does not zero the password buffer on the policy-throw and encrypt-throw
      paths; wrap the body in `try/finally { passwordBuffer.fill(0) }`.
      **DONE 2026-11-09** (`5ef85d0`): entire body wrapped in `try/finally`; buffer zeroed on any throw.
- [x] **SEC-03** — `ensureDataDir` never tightens an existing `drawers/` directory; `chmod 0o700` on POSIX and
      correct the SECURITY.md claim. (Ties into DOC-01.)
      **DONE 2026-11-09** (`5ef85d0`): `chmod 0o700` on POSIX after mkdir; `SECURITY.md` line refs corrected, `atomicWrite` creates new `0o600` inode on every save.
- [x] **SEC-04** — Import has an `lstat`→`readFile` symlink TOCTOU, an uncapped `allowedImportPaths` map, and an
      `access`→write race; open once with `O_NOFOLLOW`, cap the map, move the existence check under the lock.
      **DONE 2026-11-09** (`5ef85d0`): `fs.open(O_RDONLY|O_NOFOLLOW)` + `handle.stat()` + `handle.readFile()`; `MAX_IMPORT_TOKENS=8` oldest-out; `withDrawerLock` already serializes concurrent imports.
- [x] **DATA-02** — `saveDrawer` casts `JSON.parse` (no `EncryptedDrawerSchema`) and reports a corrupt IV/tag as
      `wrong_password`; parse with the schema, add `parse_failed`/`corrupt_metadata` to `SaveFailureReason`.
      **DONE 2026-11-09** (`4c66d41`): `EncryptedDrawerSchema.safeParse`; `parse_failed`/`corrupt_metadata` added to `SaveFailureReason`, mapped to `INVALID_JSON` in `SAVE_ERRORS`; 3 new tests.
- [x] **DATA-03** — Store errors are swallowed (`listDrawers` → `[]`, `readDrawerRaw` → `null` for three causes),
      so an unreadable vault renders empty; return discriminated results and map them to distinct messages.
      **DONE 2026-11-09** (`d4ea93a`): `ListDrawersResult`/`ReadDrawerRawResult`/`DeleteDrawerResult` discriminated unions; new `ErrorCode` values `DIRECTORY_UNREADABLE`, `DRAWER_UNREADABLE`, `PERMISSION_DENIED`; IPC handlers map reasons; i18n keys added.
- [x] **DATA-04** — No drawer backup/versioning and no main-process crash hooks; add `uncaughtException` /
      `unhandledRejection` / `render-process-gone` logging and decide the `.bak` policy.
      **DONE 2026-11-24** (`beb9d09`, `ce0ba40`): three generations of backup (`.bak`, `.bak.1`, `.bak.2`) rotated on every save;
      auto-recovery on startup renames `.bak` → `.clavis` when the live file is missing; crash hooks
      (`uncaughtException`, `unhandledRejection`, `render-process-gone`) registered on the primary instance
      only; `deleteDrawer` removes all backup files; `docs/user-guide.md` §Backups documents manual recovery;
      `SECURITY.md` documents the backup policy. 14 unit tests + 5 e2e tests; 602/602 vitest, 19/19 e2e,
      coverage 82.51/71.07/79.93/83.77 (thresholds 80/70/75/80 ✅).
- [x] **QA-02** — `src/main/index.ts` is 26.78 % covered and its window security options are untested; extract
      `windowOptions()` and assert `sandbox` / `contextIsolation` / `nodeIntegration`.
      **DONE 2026-11-09** (`85f066d`): `src/main/window-options.ts` pure factory; 5 new tests in `tests/window-options.test.ts`; coverage for `sandbox`/`contextIsolation`/`nodeIntegration`/`devTools`/icon paths.
- [x] **QA-03** — No coverage block or thresholds in `vitest.config.mts`; add `test:coverage` + thresholds
      (80/70/75/80, just below today's numbers) and a CI step.
      **DONE 2026-11-09** (`db4430d`): `coverage` block in `vitest.config.mts` (provider v8, thresholds 80/70/75/80); `test:coverage` script; CI step in `quality` job.
- [x] **QA-04** — `scripts/**` is not linted and `lint` cannot fail on warnings; add the config block and
      `--max-warnings 0`, then clear the 2 existing `any` warnings.
      **DONE 2026-11-09** (`de3688f`): `eslint.config.cjs` block for `scripts/**/*.{mjs,js,cjs}` + `no-eval: error`; `lint` script `--ext .ts,.tsx,.mjs,.js,.cjs --max-warnings 0`; 2 `as any` → `as Record<string, unknown>`.
- [x] **REL-01** — `scripts/release-phase.sh` does not parse (`bash -n` exit 2) and would bump only
      `package.json`; delete it (not referenced by any doc) or rewrite around `npm version` and stop before push.
      **DONE 2026-11-19:** script already deleted; not referenced in CI workflow (uses `check-tag-version.sh` instead).
- [x] **REL-02** — Windows/macOS legs are informational; add `windows-latest` to `quality` and gate the 1.0 tag
      on a green cross run (or record a manual green run in the release notes).
      **DONE 2026-11-27:** `release` job now has `needs: [build, e2e-cross]` — a tag whose Windows or macOS
      e2e leg is red (or skipped) does not publish. On a push to `main`/PR both `e2e-cross` and `release`
      are skipped, so the gate never blocks a non-release run. Comments updated in `release.yml`.
- [x] **REL-03** — Dev supply chain: remove the dead Storybook stack (7 packages, 4 critical advisories, no
      `.storybook/`), pin `latest`, add `engines.node >= 22.12`, add Dependabot, document the Forge 6.4.2 risk.
      **DONE 2026-11-27:** removed 7 Storybook packages + `storybook`/`build-storybook` scripts + `eslint-plugin-storybook`;
      pinned `@playwright/test`/`playwright` → `1.65.1`, `@vitejs/plugin-react` → `6.1.1`, `vite` → `8.2.2`;
      added `engines.node >= 22.12`; added `.github/dependabot.yml` (npm + github-actions, weekly, ignores Forge major/minor);
      documented the Forge 6.4.2 pin in `SECURITY.md` §"Electron Forge 6.4.2 pin". 602/602 vitest, `npm audit --omit=dev` 0.
- [x] **REL-04** — Release trust boundary: per-job `permissions`, SHA-pinned actions, drop the
      `test/downgrade-forge-6.4.2` clauses, publish `SHA256SUMS`, remove or implement the Windows cert env vars.
      **DONE 2026-11-30** (`db01a95`): workflow-global `permissions: contents: write` → `contents: read`,
      raised to `write` **only** on the `release` job; all 12 `uses:` lines pinned to commit SHAs with a
      `# v7`/`# v3` comment (checkout `3d3c42e5`, setup-node `949feb24`, upload-artifact `cf430e03`,
      download-artifact `37930b1c`, action-gh-release `88b78393`) — Dependabot proposes the bumps; the
      `test/downgrade-forge-6.4.2` clauses in `push`/`pull_request`/`if` removed and the branch deleted
      (remote + local, `7225821`, already in `main`); `dist/SHA256SUMS` written in the verify step
      (hashed from inside `dist/`, bare names, `set -o pipefail` so `tee` cannot mask a `sha256sum`
      failure) and published by the existing `files: dist/**/*` — **this also closes DOC-03**; the dead
      `WINDOWS_CERT_FILE`/`WINDOWS_CERT_PASSWORD` env vars removed, `SECURITY.md` and
      `docs/clavis-ci-cd-setup.md` corrected. Gates: lint 0, both typechecks 0, 602/602 vitest.
      **Not yet exercised by a tag** — the first release after this commit is the real test.
- [x] **ARCH-01** — `registerIpcHandlers` is 604 lines of duplicated try/catch/Zod branches; extract
      `handleValidated()` and delete the dead bilingual strings (`ipc-handlers.ts:540,568,578`).
      **DONE 2026-12-01** (`364ab33`): `handleValidated()` is the one owner of the Zod → `Result`
      mapping (optional `mapZodError` for create-drawer's password policy and save-drawer's
      code-point cap, optional `context` so the debug log keeps `id`/`titleLength`); six channels
      converted, the non-schema channels left alone. `getLocale()` and the three bilingual strings
      are gone — the renderer translates by `ErrorCode` via `tError()`. 820 → 751 lines.
      Gates: lint 0 · both typechecks 0 · 602/602.
- [x] **ARCH-02** — `getUnlockDelay` / `getAppVersion` / `checkUpdate` bypass `Result<T>`; wrap them so the
      renderer can tell "no update" from "GitHub unreachable".
      **DONE 2026-12-01** (`4531df5`): `checkUpdate` → `Result<{tag_name?}|null>` with the new
      `UPDATE_CHECK_FAILED` code for a timeout, refused redirect, non-2xx or unparseable payload;
      `ok:true,data:null` means up to date. `getUnlockDelay`/`getAppVersion` carry the same envelope;
      the renderer treats a non-ok delay as "no wait". `CreditsModal` renders a `role="status"` notice
      (new i18n keys in both locales; `Record<ErrorCode,string>` makes a missing translation a build
      error). Gates: lint 0 · both typechecks 0 · **603/603** · build OK.
- [x] **UX-02** — `PasswordModal` declares the focus trap after the input-focus effect, so it snapshots the
      input and restores focus to `<body>`; move `useFocusTrap` first. Test focus return.
      **DONE 2026-11-19:** moved `useFocusTrap` before the input-focus effect in `PasswordModal.tsx:42-48`; all 588 unit + 14 e2e pass.
- [x] **UX-03** — Four failure toasts end in a dangling colon (`msg.error_save`, `msg.error_load_drawers`,
      `msg.error_export`, `msg.error_import`); add complete-sentence keys where no detail follows.
      **DONE 2026-11-19:** all four keys rewritten to full sentences in both locales (`src/i18n/index.ts`).
- [x] **UX-04** — `text-amber-600` near-limit warning is 3.05:1 on `gray-50`; use `amber-700` (4.65:1).
      **DONE 2026-11-19:** both occurrences in `ViewDrawer.tsx` updated; tests updated to assert `text-amber-700`.
- [x] **UX-05** — Ctrl+S fires through open delete/discard dialogs and repeated Ctrl+S starts concurrent saves;
      guard on `saving || deleting || showDeleteConfirm || showDiscardConfirm`.
      **DONE 2026-11-19:** guard added in `ViewDrawer.tsx:handleKeyDown` before `handleSave()` call.
- [x] **UX-06** — Export: `cancelled` is shown as a failure; a second export overwrites the pending map and
      leaks a blob; a duplicate filename (`x (1).clavis`) makes a successful export report failure. Key the
      pending entry on a token returned by main, and refuse a second export while one is pending.
      **DONE 2026-11-19:** `exportDrawer` returns `{ token, content }`; renderer uses token as pendingExports key and download filename; `cancelled` outcome is neutral (no toast); second export refused while pending; tests updated — `src/main/ipc-handlers.ts`, `src/main/downloads.ts`, `src/renderer/pages/HomeScreen.tsx`, `src/shared/types.ts`, `src/i18n/index.ts`.
- [x] **UX-07** — The plaintext password lives in `HomeScreen.viewState` until Back; move it to a ref cleared
      on unmount (or a main-process session handle post-1.0).
      **DONE 2026-11-19:** `ViewState` no longer contains password; `viewPasswordRef` holds it only during ViewDrawer lifetime, cleared in `onBack` (`HomeScreen.tsx:52-53, 285, 329-330`).

### Low — post-1.0 polish (full table in report §6)

- [x] **DOC-04 — `SHA256SUMS` publishes CI-layout paths, not bare asset names (found 2026-11-30, on the first release that shipped it).**
      - **What shipped:** v1.3.2's six lines read `AppImage/x64/…`, `deb/x64/…`, `squirrel.windows/x64/…` (plus one bare `.dmg`); v1.3.3 fixed the directories but left the maker's space in `clavis-1.3.3 Setup.exe` while GitHub's asset is `clavis-1.3.3.Setup.exe`.
      - **Cause:** `upload-artifact` is given `path: out/make/**/*`, so the matrix layout is preserved and `download-artifact --merge-multiple` recreates it under `dist/`; a `cd dist` + basename cannot work because the files are not directly in `dist/`. Separately, **GitHub replaces spaces with dots in release asset names**, so the checksum line must carry the post-upload name.
      - **Impact (then):** the digests were always **correct** (all re-verified after download), but `sha256sum -c SHA256SUMS` needed `sed` in v1.3.2 and a rename in v1.3.3.
      - **CLOSED 2026-11-30 (`45a381b` → tag `v1.3.4`):** the verify step now prints `hash  basename` with `${BASENAME// /.}`; the published file verifies **6/6 `SUCESSO`** with a verbatim `sha256sum -c SHA256SUMS` from a plain download folder (measured on the real v1.3.4 assets).
      - **Residual, deliberate:** the `.exe` asset name is now a dot-name, so it no longer matches the maker's filename in any local build log — that is GitHub's normalisation, not a defect.

- [x] `ARCH-03` `require()` inside functions + `as string`; `ARCH-04` duplicated types and dead `DrawerMetadata`.
      **DONE 2026-12-02:** ARCH-03 — `initializeLogger(logDir)` takes the path from `index.ts`; `resolveDataDir()` throws if `setDataDir()` was not called (no `require`, no cast); `userDataWasOverridden()` reads a flag set by `setUserDataOverridden()`; `tryImportArgon2()` isolates the optional native require. ARCH-04 — new `src/shared/schemas.ts` holds `EncryptedDrawerSchema` + `isBoundedIconData` and derives `EncryptedDrawer` via `z.infer`; `DrawerMetadata` deleted; `EncryptedDrawerMetadata` alias removed; `shared/types.ts` re-exports the derived type (type-only, no Zod in renderer bundle). Gates: lint 0 · both typechecks 0 · 603/603.
- [x] `QA-05` vacuous smoke tests inflate the count; `QA-06` `npm run typecheck` excludes `src/renderer`.
      **DONE 2026-12-02:** QA-05 — deleted `CreditsModal-smoke.test.ts` and `SkeletonLoader-smoke.test.ts` (shape-only, behavioural tests exist); kept `ToastProvider-smoke.test.tsx` (only test covering that module). QA-06 — renamed `typecheck:test` → `typecheck:all` in `package.json`; CI `quality` job now runs `typecheck:all` first (covers renderer + main + shared + tests), then `typecheck` (build config); updated BUILD_MANUAL.md, CONTRIBUTING.md, docs/clavis-ci-cd-setup.md, PR template. Gates: lint 0 · typecheck 0 · typecheck:all 0 · **601/601** (61 files, −2 vacuous tests).
- [x] `REL-05` e2e has no trace/screenshot on failure; `REL-06` Windows signing is theatre; `REL-07` `rm -rf`
      in `clean` runs on the Windows matrix.
      - **REL-06 — ACCEPTED 2026-12-03 (owner decision: no funding → stays unsigned).** No code change: the dead
        `WINDOWS_CERT_FILE`/`WINDOWS_CERT_PASSWORD` env vars were already removed in REL-04, and `SECURITY.md`
        §"Code signing and notarization" documents the Windows `.exe` as deliberately unsigned (SmartScreen
        "unknown publisher"). Same accepted-gap class as macOS notarisation and the arm64-only `.dmg`.
      - **REL-07 — DONE 2026-12-03 (`9e90254`, on `main`, no tag):** `package.json` `clean` now uses
        `node -e "fs.rmSync(..., { recursive: true, force: true })"` over `out/ release/ release_artifacts dist`
        (was `rm -rf`, absent on the Windows matrix). Verified `npm run clean` exit 0; lint 0 · typecheck:all 0 · build OK.
      - **REL-05, concrete flake (2026-12-01):** the docs run `46706287930` failed in `e2e (en)` at *Package
        application* with `Response code 618 (jwt:expired)` — `electron-winstaller`'s `select-7z-arch.js`
        downloads 7-Zip from GitHub with a time-limited JWT, and an expired token fails the job with no retry
        and no diagnostic artifact. The next run (`46706662076`) passed, and `e2e (pt)` in the failing run
        passed too, so the failure is external and transient. The fix is a retry around the packaging step (and
        the trace/screenshot this item already asks for), not a code change.
      - **DONE 2026-12-02:** `playwright.config.ts` — `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`, html reporter (`open: 'never'`); `release.yml` — retry loop (3×, 10s) around `npm run package` in both `e2e` and `e2e-cross` jobs (exits 1 after last attempt, does not mask real failures); `Upload test artifacts` step (`if: failure()`) publishes `playwright-report/` + `test-results/` per matrix leg. Gates: lint 0 · typecheck 0 · typecheck:all 0 · 601/601.
- [x] `UX-08` row actions lack per-item names + delete dialog does not name the drawer; `UX-09` toast emoji
      announced; `UX-10` no `prefers-reduced-motion`; `UX-11` "1 caracteres" and `String(pct)`; `UX-12`
      invalid `overscroll-behave-contain`; `UX-13` capacity bar has no `progressbar` semantics; `UX-14` dead
      i18n keys; `UX-15` update badge compares strings; `UX-16` nameless `tabIndex={0}` page root.
      **DONE 2026-12-03 (`e9f6bb0`, `fb2a9f4`, tag `v1.3.7`):** UX-08 — row export/delete buttons carry
      `aria-label` with the drawer title; `DeleteConfirmModal` adds `id="delete-confirm-drawer"` to
      `aria-describedby` when a title is present. UX-09 — toast emoji wrapped in `aria-hidden`. UX-10 —
      `@media (prefers-reduced-motion: reduce)` in `index.css`. UX-11 — new `tPlural()` (Intl.PluralRules),
      `label.characters_one`/`_other`, percent via `formatNumber`. UX-12 — `overscroll-contain`. UX-13 —
      `role="progressbar"` + `aria-valuenow/min/max` + `label.capacity`, inline height/radius → `h-full
      rounded-full`. UX-14 — `msg.import_overwrite`/`msg.import_too_large` deleted (verified unreferenced).
      UX-15 — new `src/renderer/utils/semver.ts` (`isNewerVersion`, no dep). UX-16 — root `tabIndex` removed,
      Ctrl/Cmd+S bound on `document`, Save gains `aria-keyshortcuts`. E2e selectors for the row buttons
      updated to the new accessible-name prefix. Gates: lint 0 · typecheck 0 · typecheck:all 0 · **614/614**
      vitest (62 files) · build OK · e2e **19/19** against local AppImage.
- [x] `DOC-01` SECURITY.md stale line refs and wrong `content_too_large` reason; `DOC-02` CONTRIBUTING 568/57
      vs 573/58, DESIGN 50 % overlays vs 60 % code, stale `scripts/test-functional-local.sh`.
      **DONE 2026-12-03 (working tree, por commitar; inclui a copy "notas encriptadas" em `src/i18n/index.ts`):**
      DOC-01 — removidas todas as refs `store.ts:NNN` (voláteis; ARCH-01/03/04 moveram código) e passadas a
      símbolos (`isCiphertextOverCap`/`unlockDrawer`, `atomicWrite`, `ensureDataDir`); enum já lia `too_large`
      (sem `content_too_large` em contexto de reason). DOC-02 — CONTRIBUTING 601/61 → **614/62 (v1.3.7)**;
      DESIGN.md `PasswordModal`/`CreateDrawerModal`/`CreditsModal` → `bg-opacity-60` (código usa 60% nos 5 modais);
      `scripts/test-functional-local.sh` → `out/clavis-linux-x64/clavis` + `npm run test:e2e` (spec morto removido).
      Gates: lint 0 · typecheck:all 0 · i18n 37/37 · `bash -n` ok. **Junta-se à futura v1.3.8 com os restantes Low.**
- [x] `PERF-01` `toast-vendor` chunk unreachable and `uuid` replaceable by `crypto.randomUUID`; `OBS-01`
      duplicated store/handler logging.
      **DONE 2026-12-03 (`3df2060`, on `main`, no tag):** PERF-01 — `store.ts` `uuidv4()` → `crypto.randomUUID()`,
      dep `uuid` removida (lockfile limpo); `vite.config.mts` `manualChunks` reordenado (`react-hot-toast` antes do
      check `react`), build passa a emitir `toast-vendor-*.js` (~12 kB) separado do `react-vendor`. OBS-01 —
      removidos 6 `logger.info` de sucesso duplicados no `ipc-handlers.ts` (listed/created/unlocked/saved/deleted/imported);
      store é o dono único (promovido "Drawers listed" a info). Gates: lint 0 · typecheck 0 · typecheck:all 0 ·
      **614/614** · build OK (toast-vendor chunk). **Junta-se à v1.3.8 com DOC-01/02 + copy.**

- [x] **DOC-03 — `README.md` says every release publishes SHA-256 checksums; the workflow only prints them
      to the run log.** **Registered 2026-11-30** from a direct read of both files — found outside the
      2026-10-30 audit, so it brought the Low list to **21** (20 from the audit + this one) and is not one of
      its 45 findings. **CLOSED 2026-11-30** (`db01a95`) by REL-04's option (a): the verify step now writes
      `dist/SHA256SUMS`, so `README.md:30` is true and the Low list is back to **20**.
      - **The claim:** `README.md:30` — *"the build is reproducible on GitHub Actions, and every release
        publishes SHA-256 checksums"*. (`README.md:137` is **accurate** and is not the defect: the workflow
        does verify hashes + names before publishing.)
      - **What the workflow does:** `.github/workflows/release.yml:435-452`, step
        `Verify downloaded artifacts (checksum + name match)`, runs `sha256sum "$f" || exit 1` at **`:451`**
        inside the `while` loop and writes the digest to **stdout only** — nothing is redirected to a file, so
        it never enters `dist/`.
      - **What ships:** `.github/workflows/release.yml:461-463` — `softprops/action-gh-release@v3` with
        `files: dist/**/*`. `dist/` holds exactly the six binaries downloaded from the build matrix, so the
        release page carries binaries and no checksum file.
      - **Evidence that no such file exists anywhere:** `grep -rn "sha256sum"` outside `dist/`,
        `node_modules/` and `MEMORY/snapshots/` matches **one** line (`.github/workflows/release.yml:451`);
        no `SHA256SUMS` or `checksums.txt` is produced, referenced or uploaded by any script or workflow.
      - **Impact:** a user who wants to verify a download must open the Actions log of the tag run and scroll
        to that step. The README's integrity argument currently rests on an artifact that is not there.
      - **Relationship to existing items:** the substance is already implied by **REL-04** ("publish
        `SHA256SUMS`") and by `audits/audit_2026-10-30.md:583` ("users cannot verify downloads … the
        verification step already computes the hashes"); this item exists so that the README↔CI divergence is
        not lost inside the larger trust-boundary work, and so that closing REL-04 closes this too.
      - **Fix (one of):** (a) `sha256sum "$f" >> dist/SHA256SUMS` in that same loop — `files: dist/**/*`
        then publishes it automatically, and the README becomes true; or (b) correct `README.md:30` to say
        the digests appear in the workflow log. **(a) is preferred**, because the documentation already
        promises it and nothing else in the pipeline needs to change.

## Code audit 2026-10-17 — `audits/audit_2026-10-17.md`

- [x] **QA-01/QA-02 (P0):** make the gates green again — `vitest` 549/549 passing, `typecheck:test` 0 errors; `tests/store.test.ts`, `tests/ViewDrawer.test.tsx`, `tests/encryption.test.ts`, `tests/ipc-handlers.test.ts`, `tests/CreateDrawerModal.test.tsx` reconciled. **Done 2026-10-26** (`tests/encryption.test.ts`: `importActual` spread fixed; fixtures e mocks atualizados).
- [x] **SEC-01 (P0):** KDF fallback writes `algorithm: "argon2id"` without recording the backend. **Done — `createDrawer()` grava `encrypted.algorithm` (`store.ts:370`, `648`); `KDFParams` (`encryption.ts:63`) e `storedKdfParams()` (`store.ts:410`) respeitam o valor gravado; `SECURITY.md` corrigido.** Done 2026-10-26.
- [x] **SEC-02 (P0):** legacy 8-char drawers unlock but cannot save (`password_too_weak`). **Done — policy already create-time only:** `CreateDrawerSchema` enforces `isPasswordCompliant`; `SaveDrawerSchema` (`min(1)` only) and `store.ts` (`saveDrawer`) never call it; `store.ts:98-101` documents this explicitly. **Done 2026-10-26.**
- [x] **REL-01 (P0):** non-atomic drawer writes — add temp file + `fsync` + `rename` and keep one previous version. **Done (commit `b09ee8c`, hardened in `554385e`):** `atomicWrite()` (`store.ts:22-52`) writes `.tmp-<uuid>-<name>.clavis`, `fd.sync()`s the temp inode, `rename`s it over the live path in one metadata operation, then fsyncs the **directory** (skipped where the platform refuses, i.e. Windows); a refused rename unlinks the temp file so no full copy of a drawer is left behind. The temp name uses `randomUUID()` **not** `Date.now()` — two saves inside one millisecond resolved to the same temp path and one renamed a half-written file over the good one. The "keep one previous version" half was **rejected on purpose**: the old `.prev` dance is what made the path absent between renames. `tests/store-atomic-write.test.ts`.
- [x] **SEC-04 (P1):** verify the current password (decrypt existing ciphertext) before `saveDrawer` overwrites it. **Done (commit `be6e8fb`):** `saveDrawer` decrypts the stored ciphertext with the supplied password before re-encrypting and returns `wrong_password` (`store.ts:552`, `:612`) — a save with the wrong password can no longer destroy a drawer the user still has the right password for.
- [x] **QA-03/QA-04 (P0):** exclude `tests/e2e/**` from Vitest (`vitest.config.mts`: `exclude` adicionado); fix Playwright config/`testDir` (`playwright.config.ts` movido para raiz com `testDir: './tests/e2e'`). **Done 2026-10-26.**
- [x] **SEC-03 (P1):** one shared password-policy module; typed weak-password failure; remove dead `"8 characters"` IPC branch. **Done 2026-10-26** (`password-policy.ts` único módulo; `SaveDrawerSchema`/`CreateDrawerSchema` sincronizadas; `ipc-handlers.ts`: `SAVE_ERRORS` sem `password_too_weak`, `isPasswordPolicyIssue` mapeia `PASSWORD_TOO_SHORT`).
- [x] **SEC-05/SEC-07 (P1):** validate crypto field lengths and full drawer metadata schema at import/list/unlock; `decrypt()` zeroes key when `createDecipheriv`/`setAuthTag` throw. **Done.** `salt`/`iv`/`authTag` 32 hex chars; `encryptedData` even-length hex; `iconData` bounded to 64 strings; `listDrawers`/`unlockDrawer` validate with `EncryptedDrawerSchema` and skip/return `corrupt_metadata`; `decrypt()` `try` envolve `createDecipheriv` + `setAuthTag` com `fill(0)` no `catch`. `tests/encryption.test.ts`: 2 testes (guardas de erro). **Done 2026-10-26.**
- [x] **SEC-09 (P1):** single-instance lock (`app.requestSingleInstanceLock`) — **released as `v0.6.6-beta`** (tag run `39294150563`, 7 jobs green, 6 artifacts). `src/main/single-instance.ts` holds the decision, `src/main/index.ts` requests the lock at module scope before `app.whenReady()` and quits on refusal, `tests/single-instance.test.ts` has 9 unit tests, and `tests/e2e/single-instance.spec.ts` proves it on the packaged binary: the second instance on the same profile exits 0 in ~450ms while the primary stays alive, and a control on a private profile must keep running.
- [x] **REL-02 (P1):** a cancelled unlock still opens the drawer — invalidate pending attempts on close — **released as `v0.6.7-beta`** (tag run `39304464489`, 7 jobs green, 6 artifacts). The attempt counter in `src/renderer/pages/HomeScreen.tsx` lets the cancel side invalidate the attempt and the stale result is dropped; `tests/rel02-cancelled-unlock.test.tsx` covers it in jsdom; `tests/e2e/rel02-cancelled-unlock.spec.ts` proves it on the **packaged** binary — the window is built out of the application's own rate limiter (5 wrong passwords → the 5 s tier, sleeping *before* the derivation), the prompt is dismissed with a **real Escape press** — since UX-08 the focus lands on the Cancel button while the unlock runs, so the press reaches the listener on the modal container (before that the dismissal had to be synthetic: the input was `disabled`, the focus was on `<body>`, and a keydown on `<body>` never reaches a descendant) — and a control with the identical flow opens the drawer. **Mutation-verified:** reverting the counter and the guard fails Test 1 and leaves the control green. **Owner decision:** ships as the safety net it is — the state is unreachable in the current interface (measured), and the consequence is **UX-08**.
- [x] **UX-08 (P2) — DONE 2026-10-20 (main half and renderer half, both gated) — released as `v0.6.8-beta`:** the unlock wait is cancellable and counted. **Planned in `PLANO-REL-02-CANCELABLE-UNLOCK-2026-10-19.md`; the owner decisions are taken (2026-10-19):** cancelling is a **renderer-only** affair (the main process finishes its wait and its derivation and the result is discarded — no new IPC to abort it), the user cancels with **both** the Cancel button and Escape, and the **remaining seconds are shown**. This is also what makes **REL-02's** shipped fix reachable instead of a safety net. **Found while fixing REL-02, and measured rather than assumed.** The unlock prompt cannot be closed while the unlock is in flight: the password input is `disabled` (`PasswordModal.tsx:64`), the browser moves the focus to `<body>`, and the Escape listener of `useModalKeyboard` is on the modal **container** (`useModalKeyboard.ts:26`) — a keydown on `<body>` propagates upward and never reaches a descendant. Measured in the packaged app during an unlock: `{"activeTag":"BODY","inputDisabled":true,"focusInsideModal":false}`, and an Escape press left the dialog on screen. The Cancel button is disabled too (`PasswordModal.tsx:92`). Under the rate limiter (`ipc-handlers.ts:66-80`, 3 failures → 1 s, 5 → 5 s, 10 → 30 s, per drawer, reset after 2 min of inactivity) the prompt is therefore **frozen for up to 30 s** with no way out. **How likely, measured:** the 30 s tier needs **10 consecutive wrong passwords on the same drawer**, a path that already costs ~37 s of the user's own time (10 derivations ≈ 10 s plus 27 s of prior delays) and still fits inside the 2-minute window. The 1 s tier (3 attempts) is a plain typo and is imperceptible; the 5 s tier (5 attempts) is plausible and mildly annoying. The user who actually suffers is the one who **knows** the password and just failed 10 times for another reason (caps lock, keyboard layout, a wrong autofill) — rare, but the cost is 30 s. A user who has forgotten the password reaches the 30 s tier almost certainly, but the wait changes nothing for them. **Not a silent freeze:** the button reads "Decrypting" (`btn.decrypting`), so there is feedback — what is missing is a countdown and the ability to cancel. **Owner decision 2026-10-19:** REL-02 ships as the safety net it is; this is a separate UX item, and it is the next session's priority. **Main half done (2026-10-20):** the read-only `GET_UNLOCK_DELAY` channel (channel + preload + `ElectronAPI` + handler) exists and is covered by **8 unit tests** in `tests/ipc-handlers.test.ts` (`describe('get-unlock-delay')`) — the three tiers, the **agreement** between the channel's answer and the delay the unlock path actually applies, the **one-owner** proof through the injected seam, the invalid-id answer and the non-password rule. Mutation-verified (3 mutations, measured). `src/main/**` untouched by the test work.
**Renderer half (2026-10-20):** `src/renderer/components/PasswordModal.tsx` takes a `drawerId`, asks the main process **how long the next attempt would wait** *before* the submit goes out, and shows a countdown computed from a **deadline** (`Date.now() + delay`, recomputed on an interval, `Math.max(0, …)` so it cannot go negative, cleared when the attempt ends and on unmount). The **Cancel button is no longer disabled** during the wait, and **the focus moves to it** when the attempt starts — that is the whole fix: the Escape listener lives on the modal **container** (`useModalKeyboard.ts:26`), and a keydown that starts on `<body>` travels upward and never reaches a descendant. The focus goes back to the password input when the attempt ends, in an **effect** and not in the `finally` (focusing a still-disabled input is a no-op). The delay query is **defensive on purpose**: a missing bridge, a rejection or an answer that is not a finite positive number all mean "no wait" — never "do not unlock". The countdown is rendered accessibly: a **static** sentence in a `role="status"` region and the ticking number in an `aria-hidden` span outside it. Two new i18n keys in **both** catalogues (`msg.unlock_wait` with `{seconds}`, `msg.unlock_wait_hint`). **14 new tests** in `tests/ux08-cancellable-unlock.test.tsx` — the real hooks, the real `HomeScreen` and the real `PasswordModal`; only `unlockDrawer` and the delay answer are stubbed — and `tests/rel02-cancelled-unlock.test.tsx` now dismisses with a **real Escape press on the focused element** instead of a keydown on the disabled input. **Mutation-verified (4, measured):** removing the focus move → **3** red; re-disabling the Cancel button → **6** red; removing the delay query → **5** red; removing the countdown clearing → **2** red. The **e2e now presses a real Escape** (`tests/e2e/rel02-cancelled-unlock.spec.ts`, header rewritten): re-disabling the Cancel button in the **packaged** app makes it fail with *"The focus was on `<BODY>` while the unlock was in flight"* — the measurement that started this — while the control stays green.
- [ ] **arm64-only macOS, e architectures nobody has (P2):** CI `macos-latest` (`arm64`) produz `.dmg`; `macos-13` (`x64`) indisponível no GitHub Actions (fila >24h, timeout). `.dmg` `x64` não viável no CI atual. Documentado em `SECURITY.md`/`README`. **Aceito 2026-10-26.**
- [x] **e2e nos três sistemas (P2) — DONE 2026-10-21 and **released as `v0.6.9-beta`** (tag run `39668721144`, 8 jobs green, both `e2e-cross` legs green); plan `PLANO-E2E-3-SISTEMAS-2026-10-21.md`:** the app is **built** for Windows and macOS and had **never been run** on either. **What is done:** all eight blockers are implemented (B1 the platform-scoped locator · B2 the log relocation, one line + a harness assertion · B4 `removeDir` with retries · B5 the Windows tree-kill with a `child.kill()` fallback · B6 the conditional `--no-sandbox` · B8 `ControlOrMeta`), the `e2e-cross` job and the `workflow_dispatch` trigger are in the workflow, the **new KDF assertion** (`tests/e2e/kdf-backend.spec.ts`) proves the drawer records `argon2id` rather than the silent scrypt fallback, and **B3 is resolved** — the macOS bundle is **ad-hoc signed** by `scripts/forge-plugin-adhoc-sign.js` (guarded by `tests/forge-plugin-adhoc-sign.test.ts`, 10 tests, mutation-checked). **Local gates on the final tree:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **499/499** vitest across 49 files · `npm run package` OK · `npm run make` OK (deb + AppImage) · e2e **15/15** against `out/clavis-linux-x64` in **both locales**. **THE RUNNERS ANSWERED ALL THREE QUESTIONS (2026-10-21, run `39664705492`, a `workflow_dispatch` on `main`; `main` pushed as `cb47c27` — and again in the tag run `39668721144`, where **both legs were green**):** **15/15 on `windows-latest`** and **15/15 on `macos-latest`**, with `quality` and both Linux `e2e` locales green and `build`/`release` **skipped** (a dispatch publishes nothing). **So the app now launches on macOS** — the plugin log reads *"ad-hoc signed …/out/clavis-darwin-arm64/clavis.app"*, and without it the arm64 kernel would have killed it; **the native Argon2 module loads on both** (the KDF spec reads `argon2id`, so the silent scrypt fallback is not happening); and **the single-instance lock refuses a second instance on both**. The macOS log relocation is confirmed by the outcome, not by a claim: the "exactly one 'Clavis started'" assertion counts launches across the whole job, so it can only pass if the log lives inside the throwaway profile. (What **is** proven locally: the plugin resolves, fires in `postPackage`, finds the bundle inside `out/clavis-darwin-arm64/`, runs `codesign --force --deep --sign -`, and **fails the build** when `codesign` fails — proven with a real darwin cross-package on Linux, where `codesign` is absent and the build exits 1.) **What is still NOT proven:** the **published** `.zip`/`Setup.exe`/`.dmg` — the suite drives the packager output, not the maker output, so the files users download remain unexecuted (the Linux job is the only one that also runs against the maker output, the AppImage). **Still open, deliberately:** the cross job is **informational**, in **neither** `build`'s nor `release`'s `needs` — making it a gate is a fresh decision now that it can pass; and the published `v0.6.8-beta` `.dmg` carries a bundle with **no resource seal** — measured against the published one: `v0.6.8-beta` has no `Contents/_CodeSignature/CodeResources`, while `v0.6.9-beta` carries a complete one. (The review that blocked the release is resolved: `e2e-cross` no longer sits in `build`'s `needs`, so the macOS leg cannot block a release.) **Owner decisions (2026-10-21):** the Windows and macOS legs run **only on tags** (the Linux `e2e` job stays on every push/PR); the single-instance spec **runs on macOS and we measure** what it says rather than excluding it; the macOS bundle is **ad-hoc signed** (free, no certificate) while a paid certificate and **notarisation stay out of scope**; plan first. **The audit that scoped it (read of all 8 files in `tests/e2e/` + `playwright.config.ts`): 13 of the 15 tests are structurally platform-neutral** — no `which`/`chmod`/`pkill`/POSIX shell/hardcoded `/tmp` anywhere, and `launch.ts:113-122` already canonicalises `/var/folders` vs `/private/var/folders` for macOS. The blockers are in the **shared helpers**, not the specs. **Eight blockers, in the order they bite:** **B1** (🔴 macOS) `artifact.ts:48` probes a hardcoded list for a **flat file** — the runner is arm64 (`clavis-darwin-arm64`) and the layout is a **bundle** (`clavis.app/Contents/MacOS/clavis`), so the locator finds nothing and **all 15 tests fail at launch**; **B2** (🔴 macOS) `logger.ts:6` writes to `app.getPath('logs')`, which on macOS is `~/Library/Logs/<app>` — **outside** the throwaway profile — so `single-instance.spec.ts:253` ("the refusal line must be absent") and `:302-307` ("exactly one 'Clavis started'") fail on a **shared** log; the fix is one line (`app.setAppLogsPath(<userData>/logs)` when `--user-data-dir` is present) because `getPath('logs')` stays truthful and **no test changes**; **B3** (🔴 macOS) the `.app` was **never signed** (`packagerConfig` has no `osxSign`; `electron-packager/src/mac.js:336-358` signs only when asked, and the renames invalidate Electron's own signature) — **RESOLVED 2026-10-21: the bundle is signed AD-HOC** by a local Forge plugin (`scripts/forge-plugin-adhoc-sign.js`, registered in `config.forge.plugins`), whose `postPackage` hook runs `codesign --force --deep --sign -` followed by `codesign --verify --deep` on every `.app` in the packaged output, and **fails the build** if `codesign` fails. `osxSign` is deliberately NOT used: `identity: null` is falsy, so `@electron/osx-sign` 1.3.3 searches the keychain for a `Developer ID Application` certificate, finds none, and throws — invisibly, because Forge hardcodes `quiet: true`. The ad-hoc identity `-` needs **no certificate, no Apple account and no money**, which is why it was chosen; a paid Apple Developer ID and **notarisation stay out of scope** (no budget), so the Gatekeeper quarantine warning remains — that part is unchanged. The macOS leg is now **expected to be green**, and the job is still **informational, not a gate** (the legs run only on tags). The **published `v0.6.8-beta` `.dmg` carries a bundle with **no resource seal** (measured against the published file: no `Contents/_CodeSignature/CodeResources`, while the v0.6.9 one carries a complete one) — it was cut before this change; **B4** (🟠 Windows) `fs.rmSync` defaults to `maxRetries: 0` and a file held open by a live Chromium child fails `EBUSY` **from `afterEach`**, failing the test it just ran; **B5** (🟠 Windows) Node maps SIGTERM/SIGKILL to one forceful kill, and `TerminateProcess` leaves the renderer children alive — orphaned `clavis.exe` holding the `SingletonLock`; **B6** (🟠 Win/mac) `--no-sandbox` is passed unconditionally at `single-instance.spec.ts:135`, but Playwright adds it **only on Linux** (`playwright-core/lib/coreBundle.js:45669-45671`), so the two instances are not the same programme — the spec's own stated premise; **B7** (🟡 Win/mac) the `language: [en, pt]` matrix would be a **no-op** off Linux (`LANGUAGE` is a Linux-only lever; the Chromium `--lang` switch does **not** move `navigator.language` in this build — measured) — **deferred**, and the portable lever (`addInitScript` stub) must be proven on Linux first; **B8** (🟡 macOS) `clavis.spec.ts:128` presses `Control+s` and the app's accelerator there is ⌘S. **The CI shape:** a **separate** `e2e-cross` job (matrix `os: [windows-latest, macos-latest]`, `if:` the same condition as `build` plus the manual `workflow_dispatch` channel, `npm ci --ignore-scripts` on Windows, no `xvfb-run`), and it is **informational** — it is in **neither** `build`'s nor `release`'s `needs`, so it does **not** gate the release: the legs run only on tags, and a release must not depend on whether a runner was available when the tag was pushed. The release gate stays `quality` + the Linux `e2e`. **The tension, stated:** "only on tags" and "must be verifiable" pull against each other — the proposal is a **`workflow_dispatch` trigger** for manual verification, which publishes nothing (the `release` job stays tag-gated). **The headline deliverable is a new assertion, not a new job:** the drawer file records the KDF backend (`keyDerivation.algorithm` is `'argon2id' | 'scrypt'`, `store.ts:369`) and **nothing asserts which KDF ran**, while the fallback is **silent** (`encryption.ts:36-41`) — so a Windows build quietly using scrypt is invisible today. With the assertion, the runner says it out loud. **The original finding stands:** the `e2e` job is `runs-on: ubuntu-latest` (line 61) and the `build` job's e2e step is `if: runner.os == 'Linux'` (line 170) — so the published Windows and macOS artifacts have **never been executed once**. **Why the lock is the sharpest case (unchanged):** the single-instance lock is the one control whose mechanism is genuinely platform-specific (Chromium's `ProcessSingleton` is a lock file in the userData dir on Linux, a named mutex on Windows, and the same POSIX lock file plus a unix socket on macOS), and the `second-instance` handler's `restore()`/`focus()` half is platform-sensitive too (on macOS `focus()` does not reliably raise a window; Windows has foreground-lock rules). **Corrected 2026-10-21 — the OS-handoff case is OUT OF SCOPE for this harness:** the earlier note said that on macOS a second copy might be handed off at the OS level, so the `second-instance` path might never fire. That is **not** what happens here: Chromium's `ProcessSingleton` has **two** implementations — a named mutex on Windows and the **POSIX lock file + unix socket on every POSIX platform, macOS included** — and the OS-level handoff is LaunchServices' behaviour (Finder / `open`), which this harness never triggers, because the locator execs `clavis.app/Contents/MacOS/clavis` directly and the spec spawns the raw binary. Answering the handoff case would need `open -a` / `open -n`. **What the macOS leg therefore proves:** the app runs there, the refusal branch works and the `second-instance` handler fires — with the same POSIX lock file as Linux, plus the macOS-specific window/`focus()` behaviour. **The owner's decision to keep the spec there and read the verdict stands.** **Owner note (2026-10-19, unchanged):** a Windows machine on the owner's network is a **future** project (it would allow running the Windows build on demand), and it is **not needed for macOS** — the hosted `macos-latest` runner is already in use by the `build` job, so the matrix change covers both platforms at once.
- [x] **e2e teardown hygiene (P2):** a control profile directory can survive a failing run. **Done 2026-10-26** (`tests/e2e/launch.ts`: `cleanup()` espera 500ms após `app.close()` antes de `removeDir` para evitar corrida com processo ainda saindo).
- [x] **P2 SEC-06:** key zeroing on error paths — `deriveKey` (`hash.fill(0)` antes do throw quando length != 32) e `encrypt` (`try/finally` para `key.fill(0)` em todos os caminhos, inclusive se `cipher.final()` lança). **Done 2026-10-24.** `tests/encryption.test.ts` ganha 2 testes (guardas de erro). 15/15 testes verdes.
- [x] **P2 REL-03:** caught IPC rejections (`loadDrawers`, `handleExport`, `handleImport`) com `catch { toast.error(...) }` + `finally` flags reset. `tests/rel03-caught-rejections.test.ts`. **Done 2026-10-24.** 3/3 verdes.
- [x] **P2 QA-05:** stale e2e specs — `tests/e2e/functional-flow.spec.ts` deleted (redundant with `clavis.spec.ts`); `npm run package` OK; `out/clavis-linux-x64` atualizado. **Done 2026-10-25.**
- [x] **P2 QA-06:** dev-dependency advisories (`npm audit` 43: 1 critical, 35 high). **Reverted audit fix 2026-10-25 (`831c20a`):** `npm audit fix --force` upgraded `tailwindcss` → v4, incompatible with project's v3 (e.g., `bg-gray-50` unrecognized); build broken. **Fixed:** `git checkout package-lock.json && npm ci` (restored v3.4.19). Risk documented; no package upgrade applied.

## Milestones
- [x] Scaffold Electron + TypeScript + React project (package.json, tsconfig, eslint, vite, tailwind)
- [x] Encryption module: AES-256-GCM + Argon2id key derivation (6 unit tests passing)
- [x] Drawer store: create/list/save/delete/export/import encrypted `.clavis` files (extracted to `src/main/store.ts`)
- [x] Icon generator: deterministic 3×3 grid from drawer hash
- [x] Main process: IPC bridge between renderer and store (sandbox, CSP, UUID validation, nav guards)
- [x] Renderer: Home screen — list drawers with icons, create modal
- [x] Renderer: View drawer screen (title edit, content edit, save, delete) — unlock via password modal
- [x] Wire up Electron Forge + Vite plugin for dev/build (Vite renderer bundling fixes blank screen)
- [x] Packaging: Linux .deb build (electron-forge make)
- [x] Packaging: Windows NSIS installer (electron-builder, build.files fix)
- [x] Packaging: AppImage (Linux) — `release_artifacts/Clavis-0.1.1-alpha.AppImage` (121M) — **runtime FIXED 2026-09-02** (`electron-log` moved to `dependencies`, ASAR verified 1043 files, boots with `Clavis started`)
- [x] Packaging: Windows Portable — `release_artifacts/Clavis-Portable-0.1.1-alpha.exe` (96M, built via Wine 10, ASAR 1043 files, `afterPack` PE32+, published 2026-09-02 `v0.1.1-alpha`)
- [x] Packaging: Flatpak manifest — `flatpak/com.github.marcelosalvador.Clavis.yaml` atualizado (`Clavis-0.2.0-alpha.AppImage`)
- [x] Tests: encryption round-trip, drawer CRUD (store), component tests (51/51 passing)
- [x] **i18n** — auto-detect PT-PT/PT-BR (navigator.language), English fallback (`src/i18n/index.ts`); strings traduzidas em `HomeScreen`, `CreateDrawerModal`, `PasswordModal`, `DeleteConfirmModal`, `ViewDrawer`. Build validado (`npm run build` + `make` OK). CI fix (`detectLocale` `process.env.CI`) aplicado (`tests/ViewDrawer.test.tsx` ajustado). `v0.3.2-alpha` (`05305b3`) publicado.
- [x] **Icon path cleanup** — `PROMPT.md` removed (`rm`); `i18n` implemented (manifest/icon paths unchanged, only existing standardization confirmed).
- [x] **Build local validado** (`npm run build` → `npm run make --platform=linux`) antes de qualquer `git tag`/release.
- [x] Audit remediation: all 23 findings from `audits/audit_2026-08-30.md` addressed
- [x] README + user docs — updated `Credits & support` section with requested copy (intro + GitHub + Credits + Support Ko-fi/ETH/SOL + footer *From Portugal, with love.*)
- [x] UI polish: Remove native Electron menu (`Menu.setApplicationMenu(null)`), add Credits button with `icons/svg` via `vite-plugin-svgr` (`?react`), sanitized SVGs, modal `Credits & support`
- [x] **UI feature: Import drawer button** — header button triggers `openFile()` → `importDrawer(token)` flow
- [x] **UI feature: DeleteConfirmModal** — replaces native `confirm()` on drawer delete (red background, `danger.svg` biohazard icon, irreversible warning); used in HomeScreen + ViewDrawer
- [x] **UI polish: Credits modal redesign** — extract `CreditsModal` component, add shadow/depth, section cards, copy-to-clipboard for crypto addresses, animation, backdrop click-to-close, focus polish — see `PLANO-CREDITS-MODAL.md`

## 🔨 Phase 0 — CRITICAL SECURITY FIXES (Immediate)

- [x] P0.1: Fix `import-drawer` filePath validation (session-based token whitelist) — DONE (token-based `allowedImportPaths` Map + 5-min expiry)
- [x] P0.2: Enforce password min-length in backend (store.ts + unit tests) — DONE (min 8 chars in createDrawer, saveDrawer, Zod schemas)
- [x] P0.3: Add Zod runtime validation to IPC handlers (schema validation for 4 handlers) — DONE (6 schemas in validation.ts, all handlers use `.parse()`)
- [x] Run `npm run test` — all must pass (51/51)

## v0.1.9.1-alpha — preload fix + CI artifact fix (2026-09-08)

- [x] Preload runtime fix: inlined CHANNELS constants in `src/main/preload/index.ts` to fix `module not found: ../../shared/channels.js` — DONE
- [x] CI workflow artifact name fix: include version in artifact name (`clavis-${os}-${tag}`) to prevent cross-run merging — DONE
- [x] Version bump 0.1.8-alpha → 0.1.9.1-alpha — DONE
- **58/58 tests pass**, tsc + eslint clean.

## v0.1.8-alpha — Phase 2 P0 a11y + ErrorBoundary fix (2026-09-07)

- [x] A2 P0: Restore visible focus indicator (`src/renderer/index.css` — remove `* { outline-none }`, add `*:focus-visible { outline: 2px solid #2563eb }`) — DONE
- [x] A1 P0: Drawer rows are now semantic `<button>` inside `<ul role="list">` (`HomeScreen.tsx`) — DONE
- [x] A1 P0 / A5 P0: Credits modal wraps `useFocusTrap` + `useModalKeyboard` (`HomeScreen.tsx:319`) — DONE
- [x] A5 P1: `useFocusTrap` captures trigger element on mount, restores focus on unmount — DONE
- [x] A3 P1: `aria-pressed` on eye-icon toggles (PasswordModal + CreateDrawerModal) — DONE
- [x] A3 P1: `aria-describedby="password-error"` on PasswordModal input — DONE
- [x] A4 P1: `text-red-500` → `text-red-700`, `text-gray-500` → `text-gray-600` (contrast ≥4.5:1) — DONE
- [x] A6 P1: `<label className="sr-only">` for ViewDrawer title + content inputs — DONE
- [x] A3 P1: `aria-describedby="delete-confirm-desc"` on DeleteConfirmModal — DONE
- [x] A9 P1: Heart icon button `p-1` → `p-2` (40×40 touch target) — DONE
- [x] A3 P2: `aria-hidden="true"` on decorative 3×3 icon grid — DONE
- [x] **ErrorBoundary.restartApp implemented end-to-end**: `src/shared/channels.ts` adds `RESTART_APP`, `src/shared/types.ts` adds `restartApp: () => Promise<void>`, `src/main/preload/index.ts` exposes it, `src/main/ipc-handlers.ts` registers the handler calling `app.quit()` via `setImmediate`. Tests updated to mock `app` in `vi.mock('electron', ...)` — DONE
- [x] **Preload runtime fix**: inlined CHANNELS constants in `src/main/preload/index.ts` to fix `module not found: ../../shared/channels.js` that broke `electronAPI` exposure in AppImage — DONE
- [x] A11y audit `audits/audit_2026-09-07-a11y.md` — DONE (3 P0 + 10 P1 quick wins + ~5 P2 polish deferred)
- [x] Version bump 0.1.7-alpha → 0.1.8-alpha — DONE
- **58/58 tests pass**, tsc + eslint clean.

## v0.1.7-alpha — IPC-layer hardening (2026-09-07)

- [x] B2: Symlink rejection in `import-drawer` (`fs.lstat` + `isSymbolicLink()` reject) — DONE
- [x] B2: Strip `details: e` from import-read error envelope — DONE (prevents raw exception text crossing IPC)
- [x] B3: Decrypted content size cap 10 MB in `encryption.ts:decrypt` — DONE (mirrors Zod `SaveDrawerSchema.content.max(10_000_000)`)
- [x] B5: `CHANNELS` const in `src/shared/channels.ts` (1 source of truth for IPC channel names) — DONE
- [x] Doc sweep `.config.ts` → `.config.mts` in `BUILD_MANUAL.md`, `BUILD_TARGETS.md`, `docs/clavis-ci-cd-setup.md` — DONE
- [x] Version bump 0.1.6-alpha → 0.1.7-alpha — DONE
- [x] AppSec audit `audits/audit_2026-09-07-appsec.md` — DONE (no P0/P1; P2 only, all fixed)
- [x] Code review `audits/review_2026-09-07-code.md` — DONE

## Phase 1 — BUILD SYSTEM & RELIABILITY (High Priority)

- [x] P1.1: Resolve dual build system (remove electron-builder, keep Forge) — DONE 2026-09-03 (consolidated to single Forge; electron-builder removed)
- [x] P1.2: Fix ESM/CommonJS mismatch — DONE 2026-09-07 (renamed `forge.config.ts`/`vite.config.ts`/`vitest.config.ts` → `.mts`; electron-forge 7.11.2 + Vitest + Vite all support `.mts` natively; `tsconfig.json` excludes `*.config.mts`; CommonJS preserved for `src/main` runtime via Electron; `npm run make` validated Linux → deb (215M) + AppImage (244M))
- [x] P1.3: Add IPC handler tests (8 handlers, vitest mocking) — DONE 2026-09-07 (extracted `handleIPC()` from `index.ts` → `registerIpcHandlers({ ipcMain, dialog })` in `src/main/ipc-handlers.ts`; 34 tests in `tests/ipc-handlers.test.ts`; `dialog` DI for testability; covers Zod validation, error codes, token whitelist + atomic consume)
- [x] P1.4: Code signing (deferred; document unsigned status in README) — SKIP (owner decision; the macOS bundle is ad-hoc signed since 2026-10-21, notarisation stays out of scope)
- [x] **Released as `v0.4.3-beta`** (2026-10-03): 7 commits, tag `a739b1e`, run `37128865586` verde (5 jobs), 6 assets. Release AppImage verificado: arranca como `0.4.3-beta`, round-trip IPC OK, shutdown limpo, argon2 32-byte raw hash, `electron-updater` ausente.
- [x] **BS-06**: update check **manual** via GitHub Releases — `checkUpdate` (`main` `https.get`) exposto no `preload`; `CreditsModal` mostra botão "Nova versão" quando `tag_name` ≠ `app.getVersion()`; `autoUpdater` removido (404 eliminado); `AppImage` `v0.4.0-beta` validado; `v0.4.1-beta` e `v0.4.2-beta` tags/releases criadas. **Limpeza 2026-10-03:** `electron-updater`, o script `scripts/generate-latest-yml.mjs`, o hook `postMake` e o `latest.yml` versionado foram removidos — o hook nunca correu (npm só dispara hooks em minúsculas, `postmake`), logo era código morto; `latest.yml` estava parado em `0.4.0-beta` a apontar para um AppImage `0.3.8-alpha` inexistente.
- [x] Verify `npm run make` builds Linux targets (deb + AppImage) — DONE 2026-09-07
- [x] P1.13: CI quality gates (lint + typecheck + test before build/make) — DONE 2026-09-07 (`quality` job in `.github/workflows/release.yml`, runs in 28s; `build` job gated by `if: startsWith(github.ref, 'refs/tags/v')` + `needs: quality`; CI run `34146157247` green)

## Phase 2 — UX/DX IMPROVEMENTS (Medium Priority)

### P0 — Critical UX (Blocks User Trust)
- [x] P0.1: Replace all `alert()` with toast/notification system (react-hot-toast) — 2h
- [x] P0.2: Add focus trap to all modals (focus-trap-react or custom hook) — 2h
- [x] P0.3: Implement skeleton loaders for drawer list (shimmer animation) — 1.5h

### P1 — High Impact UX
- [x] P1.4: Add password visibility toggle + strength meter to PasswordModal — 1.5h
- [x] P1.5: Extract CreateDrawerModal to separate component — 0.5h
- [x] P1.6: Extract CreditsModal to separate component — 0.5h
- [x] P1.7: Add keyboard shortcuts (Ctrl+N, Escape, Enter, Ctrl+S) — 1h — ⚠️ **partly false, corrected
  2026-10-18.** Escape (`useModalKeyboard.ts:17`) and Ctrl+S (`ViewDrawer.tsx:103`) exist and are now
  covered end to end; **Ctrl+S is the only shortcut in all of `src/`**. Enter works as native form
  submission rather than a handler. **`Ctrl+N` does not exist** — proved by
  `grep -rn "ctrlKey|metaKey|globalShortcut|accelerator|KeyDown" src/`, and by a never-run e2e test that
  had been asserting it for months. Implement it or drop it from this line; not decided yet.
- [x] P1.8: Add aria-live regions for loading states, errors, list updates — 1h
- [x] P1.9: Empty state illustration + CTA button ("Create your first drawer") — 1h

### P1 — Build Blockers
- [x] P1.10: Fix ESM/CommonJS mismatch ("type": "module" or CommonJS configs) — 0.5h
- [x] P1.11: Add @electron-forge/maker-rpm for Linux RPM target — **DROPPED** (`rpmbuild` fails to strip the argon2 prebuilds; no `.rpm` target ships)
- [x] P1.12: Implement auto-update (electron-updater + GitHub Releases) — 4h
- [x] P1.13: Add quality gates to CI (lint, typecheck, test before build/make) — 1h

### P2 — CI/CD Reliability & Polish
- [x] P2.1: Convert preload to TypeScript (preload/index.ts with ElectronAPI types) — 0.5h
- [x] P2.2: Define structured error types (Result<T, E>, ErrorCode enum) — 2h
- [x] P2.3: Add centralized logging (electron-log setup) — 1h
- [x] P2.4: Add loading states to UI (HomeScreen async actions + PasswordModal) — 1.5h
- [x] P2.5: Add React error boundary (ErrorBoundary.tsx wrapper) — 0.75h
- [x] P2.6: Add navigation guards to Credits window — 0.5h
- [x] P2.7: Fix CI certificate handling (remove cert secrets or make optional) — 0.5h
- [x] P2.8: Add typecheck script to package.json — 0.25h
- [x] P2.9: Add release/ to .gitignore — 0.1h
- [x] P2.10: Fix Flatpak manifest version (parameterize version injection) — 0.5h
- [x] P2.11: Add transitions/animations to modals (fade-in, scale) — 1h
- [x] P2.12: Click backdrop to close modals — 0.5h
- [x] P2.13: Portals for modals (ReactDOM.createPortal) — 1h
- [x] P2.14: Responsive breakpoints (max-w-[90vw], sm:/md:) — 1h
- [x] P2.15: Copy-to-clipboard for crypto addresses in Credits — 0.5h
- [x] P2.16: Consistent icon system (move Credits close icon to vite-plugin-svgr) — 0.5h

### P3 — Architecture & Code Quality
- [x] P3.1: Extract useModalKeyboard / useFocusTrap hooks — 1h
- [x] P3.2: Extract DrawerIcon component (memoize icon rendering) — 0.5h
- [x] P3.3: Add resetErrorBoundary to ErrorBoundary — 0.5h
- [x] P3.4: Unify error display (delete error modal pattern for all async errors) — 1h
- [x] Run `npm run lint`, `npm run typecheck`, `npm run test` — all must pass

## Phase 3 — QUALITY ASSURANCE (Lower Priority)

- [x] P3.1: Renderer component tests (HomeScreen, PasswordModal, ViewDrawer + jsdom setup) — 69/69 pass (interação resolvida via mock dos hooks `useFocusTrap`/`useModalKeyboard` + `cleanup`)
- [x] P3.2: E2E Playwright interativo completo (electron context, critical flows + 3 error paths + teclado `Ctrl+N`/`Escape`/`Enter`/`Ctrl+S` + eventos de modal: focus trap, delete confirm, import dialog) — `tests/e2e/playwright.config.ts` (+macOS `Desktop Safari`) + `tests/e2e/clavis.spec.ts`

## Audit 2026-09-13 — Validações (Estado atual)
- [x] **VALID-01** (P3): `importDrawerRaw` valida `encryptedData`, `salt`, `iv`, `authTag`, `keyDerivation` (`store.ts`)
- [x] **DOS-01** (P3): `importDrawerRaw` limite `MAX_IMPORT_FILE_SIZE` (11_000_000) (`store.ts`)
- [x] **OVERWRITE-01** (P3): Import bloqueia sobrescrita (`fs.access` verifica existência) (`store.ts`)
- [x] **KDF-01** (P3): `keyDerivation` validado (`iterations >= 1`, `memory >= 2**14`, `parallelism >= 1`) (`store.ts`)
- [x] **TEST-01** (P3): `tests/validation.test.ts` criado (5 testes: SaveDrawer max content, CreateDrawer min password, ImportDrawer UUID, DeleteDrawer UUID)
- [x] **TYPE-01** (P3): `restartApp` corrigido para `Promise<Result<void>>` (`types.ts`)
- [x] **DEAD-01** (P3): `createCreditsWindow()` removido (`main/index.ts`)
- [x] **LOG-01** (P3): `isDev` simplificado (`logger.ts`)
- [x] **LOG-02** (P3): `title` removido/substituído por `titleLength` nos logs (`ipc-handlers.ts`, `store.ts`)

## CHAN-01 + BS-17 — preload bundling (2026-09-14)

- [x] **CHAN-01** (P2): Preload now imports `CHANNELS` from `src/shared/channels.ts` (single source of truth) — inline duplicate removed
- [x] **BS-17** (Medium): `copy:preload` (Unix-only `cp`) removed; replaced by cross-platform Vite bundling (`scripts/build-preload.mjs`)
- [x] `package.json`: `build:preload` script added; `build` = clean → tsc → build:preload → vite renderer
- [x] `scripts/build-preload.mjs` bundles preload to `dist/main/preload.js` (electron external, CHANNELS inlined) + removes redundant `dist/main/preload/`
- [x] Verified: `typecheck` ✅, `lint` 0 errors (79 warnings), `test` 74/74 ✅
- [x] Verified ASAR: `dist/main/preload.js` has only `require("electron")`; no `shared/channels` require
- [x] Verified runtime (AppImage `v0.3.3-alpha`): `Clavis started` → `IPC handler called list-drawers` → `Drawers listed count:5`
- [x] ADR-007 updated (Superseded → Resolved)

## Audit 2026-09-23 — Validated Findings (30 total: 0 🔴, 12 🟡 High, 18 💭 Medium/Low)
- [x] P0.1 — DATA_DIR (`main/index.ts`) → `app.getPath('userData')` (cross-platform)
- [x] P0.2 — LOG_DIR (`logger.ts`) → `app.getPath('logs')` / `userData`
- [x] P0.3 — App icon (`main/index.ts`) → platform-specific path (`win32` `.ico`, `darwin` `.icns`, `linux` `.png`)
- [x] P0.4 — Supply-chain (`package.json`) → downgrade `@electron-forge/cli` to `6.4.2` — DONE; make/CI validado e merged em `main` (`v0.3.7-alpha`, 2026-09-26)
- [x] P0.5 — KDF bounds (`encryption.ts`/`store.ts`) → default `2^18` KiB (256 MiB); floor `2^16`, cap `2^20`; **corrected 2026-09-24** — original `2^21` (~2 GiB) SIGTRAP-crashed Argon2 on create; unlock no longer rejects legacy `2^16` drawers
- [x] P0.6 — Rate limiting (`ipc-handlers.ts`) → exponential backoff on `unlockDrawer`
- [x] P0.7 — Memory hygiene: AES keys (`encryption.ts`) → `Buffer.fill(0)` after `.final()`
- [x] P0.8 — Memory hygiene: passwords (`renderer` → `main`) → accept `Buffer`/`Uint8Array`, zero after derivation
- [x] P0.9 — Password in React state (`HomeScreen.tsx`) → clear after unmount; prefer `useRef`
- [x] P0.10 — Bundle size (`vite.config.mts`) → lazy-load `ViewDrawer`, chunk heavy deps (target <500 kB) — **DONE 2026-09-27** (main chunk 17 kB, all chunks <500 kB)
- [x] P0.11 — Timing side-channel (`ipc-handlers.ts`) — uniform error responses / constant-time comparison (`v0.4.0-beta`)
- [x] P0.12 — Size check before decrypt (`ipc-handlers.ts`) — validate encrypted file size before `decrypt` (`v0.4.0-beta`)
- [x] P1.13 — Argon2 parallelism (`encryption.ts`) → ≥4 threads
- [x] P1.14 — Trusted KDF re-validation (`unlockDrawer`) → re-check params at unlock time (bounded range `2^16`–`2^20`)
- [x] P1.15 — Import token timer cleanup (`ipc-handlers.ts`) → clear on `will-quit` / interval-based cleanup
- [x] P2.16 — Pervasive `any` (79 warnings) → `argon2` typed via `typeof import('argon2')`, strict `IpcDeps`/`IpcListener`, test handlers derived from `ElectronAPI` — **DONE 2026-10-02** (0 `any` warnings)
- [x] P2.17 — JSON.parse try/catch (`HomeScreen.tsx`) → wrap `iconData` parse — **DONE 2026-09-27**
- [x] P2.18 — RESTART_APP (`ipc-handlers.ts`) → `app.relaunch()` + `app.quit()` — **DONE 2026-09-27**
- [x] **P2.19 — Dirty-check no Back do `ViewDrawer` → PERDA SILENCIOSA DE DADOS (PRIORIDADE MÁXIMA)** — **DONE 2026-10-06, opção (c) escolhida pelo owner e implementada**: novo `src/renderer/components/DiscardChangesModal.tsx` (3 acções: "Guardar e sair" primária + focada no mount, "Descartar e sair", Cancelar), `isDirty = title !== initialTitle || content !== initialContent`, Back passa por `handleBack()` e só abre o diálogo quando sujo. 4 chaves i18n novas em `pt-PT`+`en` (`msg.unsaved_changes_title`, `msg.unsaved_changes_desc`, `btn.save_and_leave`, `btn.discard_and_leave`). `140/140` testes. **CONFIRMADO 2026-10-05**: o botão "← Back" (`ViewDrawer.tsx:69`) chama `onBack()` → `HomeScreen.tsx:212-216` faz `setViewState(null)` e o componente desmonta. **Não existe `isDirty`, nem confirmação, nem auto-save** — `title` e `content` em estado local desaparecem sem aviso. Num app cujo pitch é guardar palavras-passe, PINs e dados bancários, escrever uma credencial e tocar Back por acidente é a pior classe de bug possível aqui. Opções: (a) **auto-save ao sair** — zero cliques, zero perda, padrão Notes/Obsidian/Notion, mas o Back passa a demorar 1-2s porque o Argon2id a 2^18 KiB torna cada `saveDrawer` lento (e o P2.21 existe porque isso é visível); (b) **confirmação só quando `title !== initialTitle || content !== initialContent`** — Back instantâneo no caso comum, mas um misclick continua a perder dados se o utilizador confirmar; (c) **diálogo com "Guardar e sair" como acção primária** — só quando sujo, sem desperdiçar um auto-save lento, sem caminho de perda silenciosa. **Recomendação: (c).** Nota: a linha 71 tem o padrão redundante `t('btn.back') || 'Back'` que é o **P3.27**.
- [x] **P3.32 (NOVO, 2026-10-05) — `<html lang>` fixo em `en`** → WCAG 3.1.1 (Language of Page, AA). **Confirmado no binário publicado**: o harness sobre o AppImage da `v0.4.5-beta` leu `document.documentElement.lang === "en"` com **toda** a UI em português, porque `src/renderer/index.html` tem `<html lang="en">` hardcoded. Um leitor de ecrã pronuncia a app inteira com voz inglesa para todos os utilizadores pt-PT. Correcção: definir a partir do locale que a app já resolve (o mesmo que `t()` usa). — **DONE 2026-10-13**. `detectLocale()` is now the single locale decision: it was extracted into a **pure exported** `resolveLocale(navigatorLanguage)` — same trim / `_`→`-` / primary-subtag / lowercase / `pt`→`pt-PT` / else `en`, **two locales only, `pt-BR` still cannot return** — and a new `applyDocumentLanguage()` writes `detectLocale()` onto `document.documentElement.lang`. The CI short-circuit stays in `detectLocale()` so the pure function answers identically with and without an env stub. Called **once** from `src/renderer/index.tsx`, the entry that calls `createRoot`, immediately before the render — not in a component, not in the HTML. `lang="en"` stays in `index.html` **as the pre-JavaScript default**, now with a comment saying so and the rule written into `DESIGN.md` ("The page language is the locale the app renders, not a constant"), because that file is the one a future reader is most likely to "fix" back to a constant.
  **The assertion that closes the bug is on the attribute, not on the mapping function.** `tests/i18n.test.ts` grew from 14 to 24 tests: the pure resolver pinned on `pt-PT`/`pt-BR`/`pt`/`en-US`/`en` and on 7 malformed/empty tags; `applyDocumentLanguage()` asserted to actually write `pt-PT` and `en` onto the document; an agreement test that derives the expected attribute from what `t()` returned, so the two consumers of the locale cannot diverge. `183/183` no total.
  **The guard against "exported but never called" imports the renderer entry** (`src/renderer/index.tsx`, React mocked out) rather than reading its source: removing the `applyDocumentLanguage()` call **fails 3 tests** and leaves the other 21 green, including every test that checks the attribute in isolation. That is the difference between testing the function and testing the wiring. A tenth test pins the order — `['applyDocumentLanguage', 'render']` — and moving the call below `createRoot().render()` fails **only** that one, which is how it is known to be observing order rather than merely observing that both ran.
  **Medido no AppImage empacotado sob três locales de sistema:** `pt-PT` → `lang="pt-PT"`, `pt-BR` → `lang="pt-PT"`
  (a regra de locale lusófono único, ADR-009), `en-GB` → `lang="en"` — cada um com a UI a renderizar na língua
  correspondente. **Armadilha do harness:** `LANG=`/`LC_ALL=` e o switch `--lang` do Electron **não** movem
  `navigator.language` neste build, portanto os casos não-pt só se provam com o valor stubado **antes** do arranque
  (`addInitScript` + reload).
  **One trap hit while writing the tests, worth keeping:** a second `vi.doMock('react-dom/client', …)` does **not** replace the first one, so the ordering test's first version recorded no `'render'` and failed for the wrong reason. The render hook is now a parameter of the shared mock helper. **A mistyped mock is a mutation that applies to the test instead of the source.**

- [x] **Bug 2 (P2.19 adjacente) — `useFocusTrap` re-executava porque `onEscape` estava nas deps** — **DONE 2026-10-06, e a nota anterior estava errada em pontos essenciais.** Diagnóstico real: com um `onEscape` inline, cada re-render do pai re-executava o effect; o *cleanup* restaurava o foco a `previouslyFocused` (o elemento **anterior**, fora do diálogo) e voltava a subscrever os listeners — resultado: **o foco saía do diálogo a cada re-render**,apsar a abertura. Confirmado com um teste de traço que imprimiu `document.activeElement` em cada passo: `in dialog: true → false → false`. Correcção na raiz (`useFocusTrap.ts`): o effect principal passou a depender só de `[containerRef, isActive]` e o `onEscape` passou para um **ref latest-value** atualizado num effect separado — assim o callback pode mudar de identidade livremente sem invalidar o trap. `useCallback` no `ViewDrawer` foi experimentado e **rejeitado**: `onBack` também é nova a cada render, portanto não resolvia nada; a correcção tem de viver no hook partilhado para beneficiar os 4 modais.
  **Duas correcções ao diagnóstico anterior desta nota, ambas verificadas:** (1) a nota previa que um patch latest-ref *congelaria* `previouslyFocused` capturado no momento errado em 3 dos 4 modais — **não acontece**: `previouslyFocused` continua a ser capturado no efeito do trap, uma vez por montagem, exactamente como antes; o ref só impede que o `onEscape` novo force a recaptura. (2) O problema nunca foi "precisava de testes com os hooks reais" como bloqueio, mas sim **falta de um teste que exercitasse os hooks reais** — era esse o custo, e está pago. **Armadilha encontrada ao escrever esse teste:** a primeira versão passava *com o bug presente*; só o detectava se o elemento previamente focado fosse focável, porque o cleanup só consegue mover o foco para um alvo que aceite `.focus()`. Com `previouslyFocused` = `body`, o falsh passava. O teste tem de fazer `title.focus()` **antes** de abrir o diálogo. Validado por controlo negativo: reintroduzi o bug e o teste falhou; corrigi e passou. Novo `tests/useFocusTrap.test.tsx` (3 testes, hooks reais, sem mocks) — é este o ficheiro que impede a regressão.
- [x] **4 falhas WCAG AA NOVAS, encontradas ao escrever o DESIGN.md (2026-10-06)** — **FECHADAS 2026-10-07, `v0.4.7-beta`** (`3a28688`, run `37649421652`). Valores medidos e verificados no AppImage real, não só em jsdom. (a) `PasswordModal` `text-red-500` 3.76:1 → `text-red-700` **6.47:1**; (b) fronteiras dos inputs `border` nu 1.24:1 → novo token **`--border-input` `#8a8a8a`** = **3.45:1** em branco / 3.30:1 em `gray-50` / 3.14:1 em `gray-100`; (c) borda do alerta `border-yellow-300` → `border-yellow-700` **4.76:1**; (d) ESC deixou de ter dois donos — `useFocusTrap` **não trata ESC** (ESC é comportamento de teclado de modal, não de contenção de foco), `useModalKeyboard` é o dono único. **Duas armadilhas que teriam passado em silêncio:** `border-input` define **só a cor** e o preflight do Tailwind põe `border-width: 0`, por isso a forma correcta é **`border border-input`** — a leitura literal produzia inputs **sem fronteira visível**; e `getComputedStyle().borderWidth` devolve **0.8px** em runtime apesar do CSS declarar `1px`, porque `devicePixelRatio` é 1.25 e o Chromium reporta pixels físicos (por isso o assert tem de mirar a regra que declara, não o valor). **Correções a valores registados:** o "antes" do alerta era **1.39:1**, não 1.27:1 (`yellow-300` é `#fcd34d`, não `#fde047`) — a falha era real, o número errado; e "ESC era benigno" era verdade mas desvalorizava. **`WRITE_FAILED` ficou deliberadamente genérico** porque o main reutiliza esse código em create/save/export/delete/import/restart. `152/152` testes. **Continua aberto:** o `CreditsModal` **não foca nada no mount**, logo o ESC não faz nada até o utilizador clicar ou tabular para dentro.
, todas medidas antes e depois com a fórmula de luminância relativa da WCAG. (a) Botão Ko-fi: `bg-amber-500` com texto branco a **2.15:1 FAIL** → `amber-700` a **5.02:1 PASS** (hover 7.09:1); (b) "Create anyway": `bg-yellow-600` a **2.94:1 FAIL** → `yellow-700` a **4.92:1 PASS**; (c) anel de foco global `#2563eb` media **2.84:1** contra `gray-800` (**FAIL** dos 3:1 exigidos a um indicador não-textual) → `#3b82f6`, que passa em branco (3.68), gray-800 (3.99) e gray-900 (4.82). **Correção a uma premissa minha**: o anel NÃO estava a 50% de opacidade — tailwindcss 3.4.19 emite `--tw-ring-opacity:1` para uma cor de ring sem classe `ring-opacity-*`, confirmado no CSS compilado; o `0.5` do `ringOpacity.DEFAULT` do config JS não é o fallback. O `1.19:1` era artefacto desse pressuposto. **O defeito (a) tinha outra causa**: `ring-offset-2` empurrava o anel para *fora* da face do botão, para o painel branco onde passava, enquanto contra a face azul media **1.41:1**. Corrigido com anel branco **inset** (5.17:1 contra a face, e o outline global mantém 3.68:1 contra o painel). **Regra que daí resulta, e que é registada no DESIGN.md**: nenhuma cor passa 3:1 contra branco **e** `blue-600` em simultâneo, logo um indicador de foco sobre botão colorido precisa de duas partes. O `::placeholder` a 2.54:1 do preflight do Tailwind ficou por resolver (não foi medido nem tocado neste passe).
- [x] **9 classes `text-*` mortas — DONE 2026-10-06 (commit `5ad6892`)**: 4 resolveram-se passando o SVG a `currentColor` (`heart.svg`, que passa a seguir o contexto — **mudança visível**, deixou de ser o salmão único), e 5 foram **removidas** por serem marcas de marca (Ko-fi, GitHub, ETH, SOL) cujas cores assadas *são* a marca — recolorá-las a cinza destruiria o reconhecimento, e cada uma tem dois `fill`, o que faz disto uma edição de asset e não um token. **Correção à mecânica**: a causa não é precedência de `presentation attribute` vs classe Tailwind. Uma classe `text-*` define a propriedade `color`, e um `fill` literal **nunca lê `color`** — por isso as classes eram inertes por qualquer via, e `heart.svg`/`danger.svg` usam `style="fill:…"` (estilo inline) enquanto as marcas usam `fill="#hex"` (atributo de apresentação). A regra no DESIGN.md está escrita sobre a causa verdadeira, senão mandava a pessoa para a reparação errada. Duas das 4 classes precisaram de ser *subidas* para ficar válidas: a cor originalmente pedida pelo autor falharia a 2.11:1 e 1.47:1.
- [x] **P2.21 — Loading spinner (`ViewDrawer`)** — `msg.saving` já existia; agora renderiza um `animate-spin` SVG apenas quando `saving` é `true`, evitando flash em saves rápidos (`t('btn.save_and_back')` preservado quando `!saving`). Verificado: `tests/ViewDrawer.test.tsx` 12/12 (era 11), incluindo `keyDown` `Ctrl+S` (C6-N16, mesmo passe). `184/184` testes.
- [x] P2.22 — Dynamic i18n messages in `ipc-handlers.ts` (`v0.4.0-beta`)
- [x] P2.23 — Typecheck the test suite → `tsconfig.test.json` + `typecheck:test` script + CI `quality` step — **DONE 2026-10-02** (surfaced `registers all expected channels` already failing on the working tree: the `check-update` handler was missing from the expected list)
- [x] P2.24 — Typecheck `src/renderer` + the `*.tsx` tests — **DONE 2026-10-04** (21 → **0** errors, 8 files, all edits type-level only). `tsconfig.test.json` extended (no new config, no new npm script, **no CI edit** — `quality` already ran `typecheck:test`): `include` += `src/renderer/**/*.ts`, `src/renderer/**/*.tsx`, `src/types/**/*`, `tests/**/*.tsx`; **`"src/renderer"` removed from `exclude`** (`exclude` silently beats `include` — the reason a first measurement falsely reported 0). Fixes: (a) `src/types/svgr.d.ts` += `declare module '*.svg?react'` mirroring `vite-plugin-svgr/client.d.ts` — the old `*.svg` block can't match the `?react` query; `types: ["vite/client"]` is unusable (`typeRoots` → TS2688). (b) `useFocusTrap`/`useModalKeyboard` params → `RefObject<HTMLElement | null>` (React 19 `useRef<T>(null)`); fixed in the hooks, no casts at the 8 call sites. (c) `CreditsModal` return type → `React.JSX.Element | null` (`lazy()` still accepts it). (d) `ToastProvider` − `reverseOrderFamilies` (react-hot-toast 2.6.0 dropped it; **completely inert** — 0 package matches, `reverseOrder` defaults `false`). (e) `HomeScreen.tsx` − phantom `SkeletonLoader` default import (no default export invented). (f) `HomeScreen.test.tsx` `restartApp` → `Promise<Result<void>>` + the 2 members the stub lacked (`getAppVersion`, `checkUpdate`); the missing-property error was **masked** by the inner one. (g) `ViewDrawer.test.tsx` 9 stubs + the `vi.fn` annotated `Promise<Result<void>>` so `ok` stays literal `true`. Gates: `typecheck` 0, `typecheck:test` 0, `lint` 0 problems, `86/86`, `build` OK. `--listFiles`: 13 renderer sources + 4 `.tsx` tests in the program, `tests/e2e` still out. **⚠️ The "`tests/e2e` still out" half of that sentence was wrong** — `tsconfig.test.json` has `include: ["tests/**/*.ts", …]` and `exclude: ["node_modules","dist","out"]`, so the Playwright specs have been inside the `typecheck:test` program all along. Re-measured 2026-10-19 while adding the SEC-09 e2e spec: `--listFiles` lists the 6 files under `tests/e2e/`, and a deliberate `const x: number = "str"` planted in that directory is reported as TS2322 by `npm run typecheck:test`. The claim survived for weeks in this file and in `MEMORY.md`, and it misled a session into believing the e2e specs were untyped and needed a separate manual `tsc`.
- [x] **P2.25 — PROVEN end-to-end at `v0.4.4-beta`** — DONE 2026-10-05. `v0.4.4-beta` published (tag `0508a47`, run `37331376460`, 4 jobs green, 6 assets), so `releases/latest` moved to `v0.4.4-beta`. Proof is an **A/B on the *published* `clavis-0.4.3-beta` AppImage** (130,071,032 bytes from GitHub Releases, driven with Playwright `_electron`, `app.getVersion()` asserted `0.4.3-beta` so it can't be confused with a local build):
  - **Negative control** (run while `latest` was still `v0.4.3-beta`): `BUTTON_SHOWN=false` — the as-latest case correctly stays silent, so the later positive cannot be a false positive.
  - **After the release**: `BUTTON_SHOWN=true`, `BUTTON_TEXT="Nova versão disponível: v0.4.4-beta"`, `href=.../releases/latest`, screenshot of the green button captured.
  - Chain now fully covered: main `https.get` → IPC → comparison → rendered link. Closes the `v0.4.2-beta` failure (renderer `fetch` CSP-blocked; its "user confirmed" note came from a local build).
  - Harness selector note: `t('label.credits_title')` is `Créditos` under PT-PT, so it matches `button[aria-label*="redit"], button[aria-label*="rédit"]`.
  - Plus `tests/CreditsModal.test.tsx` (13 tests, mutation-checked vs 7 deliberate breaks) closes part of P3.31. **User visually re-confirmed the button in the running AppImage (2026-10-05)** → P2.25 fully closed, automated + human evidence.
- [x] P3.22 — ErrorBoundary `role="alert"`, `aria-live="assertive"`, `aria-label` — **DONE 2026-10-13** (`a1fd5ab`).
- [x] P3.23 — SkeletonLoader `aria-hidden="true"`, `aria-busy="true"` — **DONE 2026-10-13** (`dde3c16`).
- [x] P3.24 — CreditsModal i18n (`CreditsModal.tsx`) → **DONE 2026-10-05**: ~19 user-facing strings routed through `t()` (About / description / source / Credits / role / thanks / Support / Ko-fi CTA / Cryptocurrency / EVM hint / footer / Copy button). Data deliberately **not** translated: crypto addresses, `ETH`/`SOL` tickers, `GitHub`/`Ko-fi` brand names, URLs, author name, `console.error`, error dumps. 21 new keys, 2 locales. See `ADR-009`.
- [x] P3.25 — ErrorBoundary i18n (`ErrorBoundary.tsx`) → **DONE 2026-10-05**: 4 keys (`label.error_title`, `msg.error_restart_hint`, `label.error_details`, `btn.restart`).
- [x] P3.26 — Toast messages i18n (`CreditsModal.tsx`) → **DONE 2026-10-05**: `msg.address_copied`, `msg.copy_failed`.
- [x] **i18n model change (owner decision, 2026-10-05)** → **`pt-BR` removed.** Rule: *any* lusophone system language renders **PT-PT**; everything else renders English. Two locales only (`pt-PT`, `en`), 69 keys each. `detectLocale()` now compares the **BCP-47 primary subtag** instead of a prefix: `lang.trim().replace(/_/g,'-').split('-')[0].toLowerCase() === 'pt'`, because `startsWith('pt')` was case-sensitive (`PT-br` → English) and over-matched (`ptx`, `ptt`). `t()` gained an optional `params` arg for `{token}` substitution (`msg.update_available`). New `docs/adr/ADR-009-i18n-single-lusophone-locale.md` supersedes ADR-003's fallback chain (ADR-003 kept as history with a pointer). Guards in `tests/i18n.test.ts`: `pt-PT`↔`en` key parity, `pt-BR` cannot return, routing of 8 lusophone + 8 non-lusophone + 7 malformed tags, and a quarantine scan for Brazilian-only markers in `pt-PT` values (`senhas`, `aplicativo`, `Excluir`, `Salvar`, `Arquivo`, "Me pague um café"). `SkeletonLoader`'s `aria-label` also i18n'd (it's screen-reader text). `114/114` tests, also green under `CI=true`. ⚠️ `src/main/ipc-handlers.ts` keeps an **independent** `getLocale()` reading `LANG` env vars for main-process error messages — consistent today, but a second locale decision that can drift. → **RESOLVIDO 2026-10-07 (`5269aa6`, `v0.4.7-beta`)**, e o diagnóstico estava incompleto: `getLocale()` é usado por **2** das 25 mensagens; as outras **23 nem sequer tinham locale**. O renderer expunha `result.error.message` (o texto inglês de diagnóstico do main) em **8 sítios**, cinco deles concatenando um prefixo traduzido ("Falha ao guardar Incorrect password or drawer not found"), e o `CreateDrawerModal` tinha um prefixo inglês `Error:` hardcoded num ecrã pt-PT. **Confirmado visualmente no AppImage:** senha errada mostrava "Incorrect password or drawer not found" numa UI portuguesa. **Corrigido traduzindo por `AppError.code`, que já existia** — nova `tError()` em `src/i18n/index.ts` mapeia os 7 `ErrorCode` para chaves `error.*` novas nos dois locales; `src/main/**` intocado e as **17** asserções de `tests/ipc-handlers.test.ts` sobre a string inglesa continuam a passar, porque essa mensagem passou a ser só de log. **Invariante com guarda de compilação:** `ERROR_MESSAGE_KEYS` é `Record<ErrorCode, string>`, logo um `ErrorCode` novo sem tradução é erro de build, não texto inglês em runtime; e `tError()` **rejeita um miss do dicionário** (`translated !== key`), senão mostraria a chave literal `error.decrypt_failed` ao utilizador. `HomeScreen.tsx:165` e `:180` discordavam — o `catch` buscava `t('label.incorrect_password')`, que só dispara em excepção e **nunca** em `result.ok === false`, ou seja nunca corria no caso de senha errada; ambos passam por `tError()` e a chave morta foi removida dos dois dicionários.
- [x] **P3.27 — Fallback patterns (`ViewDrawer.tsx`)** — `|| 'Back'` e `|| 'Content'` removidos; `t()` devolve a chave se ausente, portanto o fallback nunca dispara e apenas polui o código.
- [x] P3.28 — In-app language selector → **CANCELLED 2026-10-05 (owner decision)**: o app segue a **lingua do sistema**, sem override. Registado em `ADR-009`. Não implementar.
- [x] P3.29 — HomeScreen `useCallback` (`HomeScreen.tsx`) → memoize handlers. **DROPPED 2026-10-28 (owner decision).** The 2026-10-06 entry records `useCallback` tried on `ViewDrawer` and **rejected**, because `onBack` is also new on every render so it fixed nothing. The same argument holds here: the handlers are passed to children that re-render with the parent anyway, so memoising them alone changes no commit. Dropped rather than kept open, because an item nobody intends to do is not a plan.
- [x] **P3.30 — POSIX permissions → documentation made honest — DONE 2026-10-16.** The TODO named the wrong file: the calls are in `src/main/store.ts`, not `ipc-handlers.ts`. The real defect was that the docs **overstated** the control. Three facts, all verified empirically (`umask-created: 600`, `after rewrite of a 644 file: 644`, `copyFile carries perms: 644`):
  - **`fs.writeFile`'s `mode` only applies at creation** — an existing `0644` drawer stays `0644` across every save. **True on Linux and macOS too, not a Windows-only gap.**
  - `fs.copyFile` carries the source's permissions, which is exactly why the old-data migration's `fs.chmod(dst, 0o600)` at `store.ts:116-117` is load-bearing. Migrated drawers are tightened; nothing else is.
  - **Exported `.clavis` files get none of it.** `HomeScreen.handleExport` builds a `Blob` and fires a Chromium `<a download>`, so the `0o600` never reaches the destination — on POSIX it lands at the process default, commonly `0o644`. Filed as `SECURITY.md` **Known Limitations item 3**, because the README's closing line promises the limitations live there. Content is ciphertext, so what a readable export discloses is **metadata, not content**: the plaintext title, timestamps and icon colour data.
- [x] P3.31 — Testing gaps → **all named files now have a test module**: `main/index.ts` (`tests/main-index.test.ts`), `logger.ts` (`tests/logger.test.ts`), `ToastProvider`, `SkeletonLoader`, `types.ts`, `channels.ts` (the latter four as `*-smoke.test.ts`). **Caveat, so nobody mistakes this for behaviour coverage:** the smoke tests assert only that the module imports and that the named export exists — they would catch a broken import graph, not a broken toast, skeleton or type contract. **Closed this session**: `preload/index.ts` ✅ (41 tests — `ElectronAPI` parity in both directions, per-method channel, argument order, promise identity), `DeleteConfirmModal` ✅ (15), `ErrorBoundary` ✅ (11), `useModalKeyboard` ✅ (9 after C1), plus `useFocusTrap` ✅ and `CreditsModal` ✅ (earlier). Also closed: `CHECK_UPDATE` / `RESTART_APP` / `GET_APP_VERSION` — the only three IPC channels that had **no `describe` block at all** (13 tests, and the electron mock had to grow `app.getVersion`/`app.relaunch` first). `i18n/index.ts` ✅ 2026-10-05 via `tests/i18n.test.ts`. `CreateDrawerModal` ✅ 2026-10-03.
- [x] **P3.31b — implemented 2026-10-30, but the working tree is red and it is not committed.** The four smoke tests were made real: ToastProvider (`tests/ToastProvider-smoke.test.tsx`), SkeletonLoader (`tests/SkeletonLoader-smoke.test.tsx`), types (`tests/types-smoke.test.ts`), channels (`tests/channels-smoke.test.ts`). **However** `tests/types-smoke.test.ts:16-17` asserts type-only exports as runtime properties, so `npm run typecheck:test` now fails with 2 × `TS2339` and the `quality` gate would stop before `npm test` — see `audits/audit_2026-10-30.md` **QA-01**. Re-open until the fix is committed and green.
- [x] Duplicate drawer title → advisory warning (not a blocker) — **DONE 2026-10-03**: `CreateDrawerModal` takes `existingTitles?: string[]`; on trimmed + case-insensitive match it shows an inline `role="alert"` confirm step (`btn.create_anyway` / `btn.change_title`) instead of calling `createDrawer`. Renderer-only — no `src/main/**` change, no uniqueness validation, rename/import untouched, existing duplicates untouched. New `tests/CreateDrawerModal.test.tsx` (7 tests) closes the `CreateDrawerModal` gap listed in P3.31.

## Defect sweep 2026-10-16 — `PLANO-DEFECTOS-2026-10-15.md`

Found while closing the P3.31 testing gaps, then fixed. Owner decisions taken up front: **delete the
dead `onEnter` branch**, **land in `main` with no release**, **impact-first order**. All seven steps
negative-controlled. `184 → 277` tests.

- [x] **A1 — `ErrorBoundary` moved no focus.** After the tree is replaced `document.activeElement` is
      `<body>`, so the crash screen was unreachable by keyboard. Now focuses the Error-details
      `<summary>` from **`componentDidCatch`** — not `componentDidUpdate`, which **never fires when
      the error occurs on the initial mount** (measured against React 19.2.8: mount →
      `componentDidMount → componentDidCatch`; update → `componentDidUpdate → componentDidCatch`),
      and the project's own test renders a fresh mount. Not Restart, per owner decision: a crash
      screen is exactly when someone reflexively hits Enter, and Enter on Restart relaunches the app.
      The `it.fails` became a real test; `DESIGN.md` gained rule 11 and an `### Error boundaries` section.
- [x] **A2 — `DeleteConfirmModal`'s `onConfirm: () => void` type lie.** It admitted any async function
      while **blocking** `onConfirm().catch(…)` (`Property 'catch' does not exist on type 'void'`),
      which is almost certainly why `try/finally` was written instead. Widened to
      `() => void | Promise<void>` (bare `Promise<void>` breaks the test harness with TS2322) and a
      `catch` added. **The rejection is unreachable in production today and the `catch` changes no
      observable behaviour** — approved as defence-in-depth plus a testable statement, and the source
      comment says so.
- [x] **A3 — `danger.svg` had no `aria-hidden`** in `DeleteConfirmModal`. The guard had to become
      `toHaveAttribute('aria-hidden','true')`: with the attribute present, `computeAccessibleName`
      returns `""` and `queryByRole('img')` excludes the subtree, so **both** existing assertions stay
      green under the planned mutation. Verified — without the new assertion the whole file is blind to it.
- [x] **A4 — `check-update` could hang forever.** Found while reviewing the plan. `.on('error')` was on
      the **request**, not the response, with no timeout: a stalled response stream meant the promise
      never settled → `CreditsModal`'s `Promise.allSettled` never resolved → the About card silently
      omitted its version line, permanently. No HTTP status check either, so a GitHub 403/5xx read as
      "no update available" — indistinguishable from "up to date". Now: `res.on('error')`, a **5 s**
      timeout that destroys the request, non-2xx → `null`.
- [x] **B1 — `check-update` returned a value its own type forbids.** `resolve({ tag_name: json.tag_name || null })`
      against `Promise<{ tag_name?: string } | null>`, compiling only because `JSON.parse` returns
      `any`. Now Zod-parsed. Confirmed causally: with a typed `json` under `tsc --strict` the same
      line is `TS2322: Type 'string | null' is not assignable to type 'string | undefined'`.
- [x] **B2 — three IPC channels had no `describe` block at all**: `CHECK_UPDATE`, `RESTART_APP`,
      `GET_APP_VERSION`. 13 tests. The electron mock had to grow `app.getVersion`/`app.relaunch` first,
      and `RESTART_APP`'s `setImmediate(() => app.quit())` is flushed inside its own test.
- [x] **C1 — deleted the dead `onEnter` branch.** 11 of `useModalKeyboard`'s 40 lines, zero callers,
      plus the unguarded `e.target as HTMLElement` cast that would throw on a keydown from an SVG
      child. 40 → 27 lines, 279 → 273 tests. **Four files**, not two: the hook, `useModalKeyboard.test.tsx`
      (the option is threaded through three tests *outside* the Enter describe), `PasswordModal.integration.test.tsx`
      (its "can only reach the hook's onEnter" rationale became false), and two `DESIGN.md` lines.
- [x] **C2 — `DeleteConfirmModal.tsx:56`'s `|| 'This action is irreversible.'`** — the P3.27 pattern,
      which had been closed for `ViewDrawer.tsx` only.
- [x] **D1 — `DESIGN.md` reported a closed gap as open in three places**, the worst being a Known-gaps
      row reading *"Live. **Add the mount `focus()` + `window.focus()` the other four have.**"* — a
      remediation instruction for work already done. Corrected, and the rule is now **focus on open**,
      not mount focus: `HomeScreen.tsx:346` renders `{showCreditsModal && …}`, so mount and open
      coincide only by accident of structure and the prop flip is the wider contract. A
      `CreditsModal` focus test was written first (4 tests), because the "already closed" behaviour
      had **no automated guard at all** and the doc edit would otherwise have been unfalsifiable.
- [x] **A2-deferred — 5 sibling `try/finally`-without-`catch` handlers — DONE 2026-10-28.** All five now
      catch: `HomeScreen.loadDrawers`, `handleExport`, `confirmDelete`, `handleImport`, and
      `PasswordModal.handleSubmit`. Each keeps its `finally` flag reset untouched, and each message is an
      existing key (`msg.error_load_drawers`, `msg.error_export`, `msg.error_delete_failed`,
      `msg.error_import`); `PasswordModal` adds no message because its `onSubmit`
      (`HomeScreen.handleUnlockSubmit`) catches its own failure and sets `unlockError` — the catch exists
      only so the rejection cannot escape a submit handler React cannot await. The **5 un-awaited call
      sites** go through one helper, `reportFailure(promise, message)`, which is the `void promise.catch`
      form with one message per call site; `handleDelete` is untouched because an `async` function with no
      `await` cannot reject. `tests/rel03-caught-rejections.test.ts` was **three
      `expect(true).toBe(true)` placeholders** — a test that cannot fail — and now drives the real
      `HomeScreen` through the card's Export, the header's Import, the confirm modal's Delete and the
      initial load, plus one `PasswordModal` case for a rejected `onSubmit`; **4 + 1 tests**.
- [x] **13 `CreditsModal` icons have no `aria-hidden` — DONE 2026-10-28.** The deferral was tied to the
      brand work, which is finished (BR-1…BR-19), so the owner closed it. All 13 decorative graphics now
      carry `aria-hidden="true"`; none of them was the sole content of an interactive element, so no
      `aria-label`/`alt` was needed instead. `tests/CreditsModal-icons.test.tsx` asserts the **structure**
      (every `svg`/`img` in the dialog is either `aria-hidden` or an `<img>` with `alt`, and every
      `button`/`a[href]` has a name of its own) rather than a count, so a fourteenth icon cannot slip in
      unmarked. **Mutation-verified:** removing one `aria-hidden` turns 1 of its 3 tests red.
- [x] **`ErrorBoundary.tsx:29` discards the `restartApp` promise — DONE 2026-10-28.** `handleRestart` is now
      `async`, awaits the bridge call, and treats **both** failure shapes the same way: a rejected call and a
      `Result` with `ok: false` (the main process answers `WRITE_FAILED` as a value) each render
      `error.write_failed` in a `role="alert"` inside the crash screen, and both re-enable the button. A
      private `restartInFlight` flag closes the gap between the click and React's re-render, and the button
      also carries `disabled`/`aria-busy`. No new i18n key was needed. Success intentionally leaves the
      boundary alone — the main process relaunches the app. **4 tests** in `tests/ErrorBoundary.test.tsx`
      (rejection, `WRITE_FAILED` value, double click → one call, alert placement).
- [x] **`msg.error_delete` ends in a colon — RESOLVED 2026-10-28 (owner decision: additive key).** The key
      stays as the documented prefix ("Error deleting:") for a caller that has a translated detail to
      append, and the one call site with **no** detail — `ViewDrawer`'s `catch`, which only ever sees a
      rejected bridge call — now uses the complete sentence `msg.error_delete_failed`. The dangling colon is
      therefore unreachable, and the existing prefix call sites keep working. Both catalogues carry a
      comment saying which shape to use when.
- [x] **`check-update` follows no redirects and had no response cap — DONE 2026-10-28.** The handler now
      follows up to **5** redirects (301/302/303/307/308), resolving `Location` against the hop that served
      it, refusing any target that is not `https:` (a downgrade would send the same request in clear text),
      and draining the redirect body with `res.resume()` instead of accumulating it. The accumulated body is
      capped at **256 KiB**, and exceeding it destroys the **response** rather than only stopping the
      concatenation. One 5 s deadline covers the whole chain, and every hop is tracked in a `Set` so the
      timeout destroys them all; a `settled` guard keeps a late `error` after `destroy()` from re-settling.
      **4 new tests** in `tests/ipc-handlers.test.ts` (chain followed with relative + absolute `Location`,
      non-https refused before the request goes out, sixth redirect refused, oversized body refused).
- [x] **`DESIGN.md:474` — DONE 2026-10-28.** The snippet now reads `useFocusTrap(modalRef, { isActive: isOpen })`,
      and a paragraph states why: for the four modals unmounted while closed, mount and open are one event,
      so `true` is correct **there**; a modal mounted once and opened by a prop must pass the prop, or the
      effect runs before the panel is in the document and never runs again. The `CreditsModal.tsx:89`
      precedent is named, and the paragraph points at the focus-on-open rule without restating it.
- [x] **`DESIGN.md:826` — DONE 2026-10-28.** "These are live." is replaced by a sentence that describes the
      table as it is: rows without a fix entry are live gaps, and rows marked **Fixed** with a date are kept
      on purpose because they carry the measurement and the verification. The malformed `danger.svg` row had
      its stray `Measured` value merged back into the `Measured` cell — no row deleted, no content dropped —
      and every row in the table now counts **3 cells** against the 3-column header (counted with `awk`).

- [x] **DOS-02 — export → import round trip broken above ~5.5 MB — DONE 2026-10-16.** Found while writing
      `docs/DRAWER-CAPACITY.md`, not by reading the code. `importDrawerRaw()` capped the `.clavis` **file** at
      11 000 000 characters while the save path caps **text** at 10 000 000, and `MAX_IMPORT_FILE_SIZE`'s own
      comment claimed it sat "slightly above MAX_DECRYPTED_SIZE to allow JSON overhead" — arithmetic that holds for
      base64 and not for the hex payload `encrypt()` returns (`encryption.ts:122`, 2 chars per byte). Anything over
      **~5.5 MB** exported cleanly and then failed to import, silently. **Owner decision: raise the limit, do not
      change the storage format** — hex→base64 would halve the files but changes the on-disk format of every
      existing drawer, and the content is irreversibly encrypted, so a bad migration means permanent data loss.
      The cap is now **derived** (`MAX_DECRYPTED_SIZE * 2 + 4_096`) so the two constants cannot drift apart again,
      and the misleading comment records the cause. **A second bug hid inside the fix:** the same constant was the
      bound on the *unlock* path, where the quantity is decoded bytes rather than file characters — raising it would
      have left the P0.12 pre-decrypt guard permanently unreachable, a security regression introduced while fixing a
      functional one. That bound moved to `MAX_DECRYPTED_SIZE`, which is **exactly tight** because GCM ciphertext
      equals plaintext length (the tag is returned separately, never concatenated). 4 tests, incl. a real 10 MB
      `createDrawer → saveDrawer → readDrawerRaw → deleteDrawer → importDrawerRaw → unlockDrawer` round trip (1.4 s;
      Argon2id at 2^18 KiB costs ~310 ms here, so nothing had to be faked). The guard test spies on `logger.warn`
      because `unlockDrawer` returns `null` for an oversized payload **and** for garbage alike — asserting `null`
      passed under the mutation and proved nothing. `281/281`.
- [x] **The unlock guard allocates before it checks — DONE 2026-10-28.** `decrypt()` compares
      `Math.floor(encryptedDataHex.length / 2)` against `MAX_DECRYPTED_SIZE` **before** `Buffer.from(…, 'hex')`,
      and throws the new `CiphertextTooLargeError` — hex never decodes to more than `floor(len / 2)` bytes, so
      the comparison needs no allocation and is an exact upper bound (odd-length and non-hex input included:
      Node's decoder stops at the first invalid pair, which can only make the real length smaller). The
      plaintext-length check that used to follow the decode was **deleted as unreachable**: AES-GCM is a stream
      mode with the tag returned separately, so the plaintext is exactly as long as the ciphertext, and the new
      guard always answers first. `tests/decrypt-ciphertext-guard.test.ts` proves the guard fires **without
      decoding** (a `Buffer.from` spy, not a timing assertion) and that a ciphertext exactly **at** the cap is
      not refused — the `>`/`>=` mutation. The file cap on the path to it was already in place
      (`saveDrawer`/`unlockDrawer` stat before reading). `saveDrawer` maps the error to `too_large` instead of
      reporting a wrong password, covered end-to-end by `tests/save-drawer-too-large.test.ts` (it also asserts
      the damaged file is left untouched).
- [x] **Raising the import cap doubles the worst case `importDrawerRaw` will parse — DOCUMENTED 2026-10-28.**
      ~40 MB of live JSON (source string + parsed object graph), accepted because the path is local-only and
      user-initiated on a file they picked. Now stated in `docs/DRAWER-CAPACITY.md` rather than left implicit;
      no code change, by decision.

## Storage limits hardening — `PLANO-STORAGE-LIMITS-2026-10-16.md`

Surfaced by researching what keeping the 20 MB import cap exposed. **All fixed in `d2bdb98`.**
> **Reading the entries below:** the `store.ts` / `encryption.ts` line numbers they quote are as of the
> **pre-fix** tree (`d2bdb98~1`), because the fix itself moved them. The narrative of each entry is the
> historical review and is left as written; current locations are in `docs/DRAWER-CAPACITY.md`.
The owner decision on record: **keep 20 MB**. Two hostile reviews have run; the second killed every
load-bearing claim in the first draft, and the corrections are recorded in the plan.

- [x] **SAV-01 — a drawer can be saved and then never opened again. THREE doors, two need no attacker.**
      Implementado em `d2bdb98` (0a): `isCiphertextOverCap()` + rejeição no import (`store.ts:593`).
      Door 1 (save) fechado por `SAV-03` (`encrypt()` guard); Door 2 (import) fechado; Door 3 (migração) fechado (`migrateDrawersFrom` com `stat.size`).
      `unlockDrawer` refuses any drawer whose `encryptedData` decodes above `MAX_DECRYPTED_SIZE`
      (`store.ts:271-278`) and returns `null`, which `ipc-handlers.ts:167-180` reports as
      `DECRYPT_FAILED` → **"Incorrect password or drawer not found"**, *and increments the rate
      limiter* — so retrying walks into the 1s/5s/30s lockout with the correct password.
      - **Door 1 (save):** `SaveDrawerSchema.content.max(10_000_000)` counts **code points** (Zod 4.5.4,
        `util.codePointLength`); the cap counts **UTF-8 bytes**. Worst case 4 bytes per counted unit.
        `store.ts:344` calls `encrypt()` with no byte check and `store.ts:356` writes the result.
      - **Door 2 (import), and the cheapest — NOT in the first draft of the plan:** `importDrawerRaw`
        checks that `encryptedData` *exists* and is a string (`store.ts:419-422`) but **never its
        length**. Verified: 20 002 000 hex chars → file ~20 002 900 (under the 20 004 096 cap) →
        imports → listed under its plaintext title → can never be opened.
      - **Door 3 (legacy migration):** `store.ts:116` `fs.copyFile`s any `*.clavis` from
        `~/.local/share/Clavis/drawers` with no size check, no parse, every startup.
      - **The trigger is any note over 10 000 000 UTF-8 bytes:** `'x'.repeat(9_999_998) + '😀'` =
        9 999 999 code points, **10 000 002 bytes** → schema accepts, unlock refuses. Verified.
        Minimum astral form is 2 500 001 code points. **[corrected]** this line previously read
        "four emoji in a 9.9 MB note" — that is 9 900 016 bytes and is **not** triggered; the
        4-bytes-per-code-point fact had been mis-transcribed into an example. The realistic case
        is not emoji: `'ã'.repeat(10_000_000)` = 10 M code points, 20 MB of UTF-8, also accepted
        then refused — ordinary accented Portuguese bricks.
      - **Corrections to the first draft of the plan, each measured:** (a) `decrypt()` **never runs** —
        `store.ts:278` returns before `:281`, so the byte cap at `encryption.ts:149` is unreachable
        through the application and survives only via a direct unit test; (b) "cannot be backed up"
        is **false** for most of the range — at 10 000 004 bytes the file is 20 000 611 chars, under
        the cap, so export→delete→import **succeeds** and still yields an unopenable drawer.
- [x] **SAV-02 — `unlockDrawer` retorna `{ok,reason}` (`SAV-02`, `store.ts`).** Feito (`d2bdb98`).
      causes return `null` — invalid id (`:231`), read failure (`:238`), parse failure (`:239`), KDF
      out of bounds (`:255`), ciphertext over cap (`:278`), wrong password (`:281`) — and
      `ipc-handlers.ts:167-180` collapses all six into one message *and* one rate-limiter increment.
      A `{ ok: false, reason }` return fixes all six, is smaller than special-casing, and **rescues
      drawers already bricked in the wild** — which no guard can, because the bytes are on disk.
- [x] **SAV-03 — `encrypt()` byte guard + a legible error.** Mirror `decrypt()`'s guard into
      `encrypt()`. **Two traps:** (a) a throw there is swallowed by `saveDrawer`'s `boolean` contract
      (`store.ts:360`) and surfaces as *"Failed to save drawer (invalid ID or password)"* — the
      password again, and not loud; (b) **no existing `ErrorCode` can carry a legible message** —
      `tError` falls back to `error.message` only when the dictionary key is missing, and every
      `error.*` key exists, so `WRITE_FAILED` renders the generic copy and discards the message.
      There is already a dead instance: `ipc-handlers.ts:417` builds a `"File too large."` the user
      never sees. A new `ErrorCode` member is the only route; `tests/errorTranslation.test.tsx:130-141`
      goes red until **both** dictionary entries exist.
      **`tests/encryption.test.ts:61-70` must be rewritten in the same commit** — it calls
      `encrypt()` with an oversized payload at `:65` and will throw once the guard exists.
- [x] **SAV-04 — reject oversized ciphertext at import (`store.ts:419`).** One line, closes door 2.
      `Math.floor(drawer.encryptedData.length / 2) > MAX_DECRYPTED_SIZE`. Sound because
      `Buffer.from(s,'hex').length <= Math.floor(s.length/2)` always holds (Node stops at the first
      invalid pair) and the floor is exact, not rounded. Verified against odd-length, non-hex and astral input.
- [x] **SAV-05 — read guards run after the allocation they exist to prevent.** `unlockDrawer` (`:238`),
      `saveDrawer` (`:323`), `readDrawerRaw` (`:383`, and it crosses IPC into a renderer `Blob`),
      `importDrawerRaw` (read at `ipc-handlers.ts:396`, capped at `store.ts:407` — downstream),
      and **`listDrawers` (`:149-150`), which needs no user gesture**: it reads and parses every
      `*.clavis` on every app open, and `HomeScreen` re-runs it after every save, delete, import and
      back-navigation. `ipc-handlers.ts:385` already holds the `Stats` from `fs.lstat` and **discards
      `stat.size`**. Also: `store.ts:270` allocates the full decoded buffer one line before `:271`
      compares its length, and `encryption.ts:140` decodes the same string a second time — handing
      the buffer over makes the check free and halves the per-unlock allocation.
      **The migration row needs its own fix:** `fs.copyFile` has no read to bound, so it needs a
      `stat.size` check *before the copy*, not a read guard.
      **The test shape matters:** `tests/ipc-handlers.test.ts` mocks `readFile` (`:35-43`) and the whole
      store module (`:14-23`), so nothing today observes read size. A call-shape assertion cannot fail
      on the real defect — make `fs.stat` resolve an over-cap size, make `readFile` **throw if called**,
      and assert the operation refused.
- [x] **SAV-06 — the import-cap coupling. Owner decision: keep 20 MB.** A4, recommended:
      `MAX_IMPORT_FILE_SIZE = Math.min(MAX_DECRYPTED_SIZE * 2 + IMPORT_ENVELOPE_OVERHEAD, ABSOLUTE_IMPORT_CEILING)`
      with `ABSOLUTE_IMPORT_CEILING = 20_004_096`. Keeps the relationship correct **by construction**
      and pins the DoS bound so raising the text limit cannot move it. **No new test needed** — the
      existing round-trip test (`tests/store.test.ts:255-286`) goes red with a real exported file.
      Rejected: **A2** (decouple + invariant test) asserts a *lower bound* while the derivation makes
      the violating case inexpressible, and needs a new export since the constant is module-private;
      **A3** (two values, no test). **Do not "fix" `tests/store.test.ts:270, 303, 305`** — the
      hardcoded `4096` there encodes the coupling as behaviour and is not drift risk.

## Deferred (Post-MVP)

- [x] Auto-updater (electron-updater + GitHub Releases endpoint) — `electron-updater` instalado; `autoUpdater.setFeedURL({ provider: 'github', owner: 'ribaudequin', repo: 'clavis' })` + `checkForUpdatesAndNotify()` no `main/index.ts`; `if (app.isPackaged)` guardado — v0.1+
- [x] Flatpak manifest — `flatpak/com.github.marcelosalvador.Clavis.yaml` atualizado (`Clavis-0.3.1-alpha.AppImage`, E2E referência incluída, `tests/e2e/playwright.config.ts`); build validado (`AppImage` 245M)
- [x] i18n — IMPLEMENTED in v0.3.2-alpha (`05305b3`). See lines 17-19 and `SUMMARY.md`.
- [ ] Icon path standardization (cosmetic cleanup) — maintenance sprint
- [ ] Code signing (EV certs, Apple notarization) — post-v1.0 if needed

## Brand alignment — About / Credits screen (2026-10-12)

Requested as "make the About screen follow the brand rules". Authority: `~/Hermes/Bandua Studio/brand/ABOUT.md`
(§3.1 required elements), with two standing constraints from the owner: **this agent is clavis-only**, and
**an app's colour palette is the app's own** — the Bandua palette never enters product UI.

- [x] **BR-1** Application name shown, as shipped (`clavis`, lowercase) — §3.1. Was absent entirely.
- [x] **BR-2** Version shown, read at runtime — §3.1, §8. `getAppVersion()` was already called on every open and
      the value discarded, so the one thing this screen exists to state was never displayed.
- [x] **BR-3** Version made **independent of the update check** — one effect, `Promise.allSettled`, each request
      called exactly once. A rejected update check must not blank the version; a test pins that.
- [x] **BR-4** Licence shown: `Licença: MIT`, linking to the repository `LICENSE` (verified 200) — §3.1.
- [x] **BR-5** Studio identity line, required by §3.5: `A Bandua Studio app · by Marcelo Salvador`, frame from the
      locale dictionary, `Bandua Studio` / `Marcelo Salvador` identical in both locales and asserted as such.
- [x] **BR-6** Pixel Arc shipped beside it — `icons/svg/bandua.svg`, byte-identical copy of
      `brand/bandua-icon-dark.svg`, `w-8 h-8` (32.00 × 32.00 px measured at dpr 1.25, the §4.4 minimum), 8 px clear space.
- [x] **BR-7** Patreon added to the support links — §4.2 / open decision 1. `icons/svg/patreon.svg` with **no**
      `role` and **no** `<title>`, or the link's accessible name becomes "Patreon Patreon".
- [x] **BR-8** Support links restructured — **regression found in the real AppImage**, not by tests: five chips
      overflowed the `max-w-md` panel, `scrollWidth` 455 vs `clientWidth` 433, SOL 7 px past the edge, producing a
      horizontal scrollbar. jsdom has no layout, so no unit test can see this.
- [x] **BR-8b** Reworked again after the owner's visual review: `flex-wrap` stopped the overflow but left **one chip
      stranded alone on a second line**, which is not an acceptable fix. Now **two CTA buttons on one row** —
      Ko-fi left, Patreon right (`ml-auto`), identical styling so neither channel outranks the other — and the chip
      row reduced to **GitHub · ETH · SOL**. Three chips ≈ 188 px on one line; 433 = 433 in the rebuilt AppImage.
- [x] **BR-8c** `icons/svg/patreon.svg` filled **white**, measured: black is 4.18:1 on the `amber-700` fill but
      **2.96:1 on the `amber-800` hover**, under the 3:1 of WCAG 1.4.11. White gives 5.02:1 / 6.62:1.
- [x] **BR-8d** Ko-fi icon reworked to the white glyph, which **closed** the pre-existing failure the previous pass
      had only diagnosed: the old circular badge's blue cup measured **2.66:1** on its own white disc and its red
      **3.03:1**, both at or under the 3:1 of WCAG 1.4.11. The white glyph gives **5.02:1** on `amber-700` and
      **7.09:1** on hover, and makes both CTAs the same kind of mark.
- [x] **BR-8e** `kofi-dark.svg` / `kofi-light.svg` were **named backwards** — "dark" held white, "light" held black,
      the opposite of `BRAND.md` §4.3 where the suffix names the mark's colour relative to the surface. Contents
      swapped, and the convention written into `DESIGN.md` and `ABOUT.md` after it had already been got wrong once.
- [x] **BR-8f** Both icon glyphs stripped of `role="img"` and `<title>` — the upstream `simple-icons` sources ship
      both, and with them the link's accessible name became "Ko-fi Ko-fi". Negative-controlled: re-adding the
      `<title>` fails two tests.
- [x] **BR-15** Studio X and LinkedIn profiles added (`ABOUT.md` §4.1) — **these were missing and §3.1 never
      required them, which is why they went unnoticed.** They now sit under the identity line in the Credits card,
      not in the chip row: they are the *studio's* channels while that row is the *project's* repository and
      explorers. The chip row also has no room — three chips already use 242px of 351px.
- [x] **BR-16** §3.1 now **requires** both profiles, and `check-about-references.py` enforces them. Writing the
      check exposed that it could not tell a *declared* URL from a *linked* one: `const X_URL = '...'` satisfied
      the substring search even with the `href` hardcoded to somewhere else. Added a usage needle per constant.
- [x] **BR-18b** Credits card reduced to **two centred rows** — the identity line with the Pixel Arc, and the X
      and LinkedIn profiles. Both `Concept, design & development: Marcelo Salvador` and the thanks line removed:
      the role line sat directly above *… · por Marcelo Salvador* and said the same thing twice. Owner call.
      No required element was lost — §3.1 still requires the author, §3.5 still names them. Dead keys
      `label.credits_role` and `msg.thanks_contributors` deleted from both locales rather than left live-looking.
      Measured in the AppImage: both rows centred at x=435, the card's exact centre.
- [x] **BR-19** X label changed from `X` to `@banduastudio`. The logo already *is* the letter, so "X" beside it
      repeated the icon; `x.com` would have named the platform rather than the account, and two accounts share
      that domain. LinkedIn keeps its platform name because its handle is long enough to unbalance a two-link row.
      Both mutations negative-controlled. **Lands after `v0.4.8-beta`, so it ships in the next release.**
- [x] **BR-17** `text-pretty` on the identity line — without it "Marcelo / Salvador" split across lines.
- [x] **BR-18** GitHub mark — **closed 2026-10-13.** The repository chip now uses `github-dark.svg` (black) and the update
      button `github-light.svg` (white), under distinct identifiers, with sizing, spacing and layout untouched.
      The chip goes from **2.76:1** to **21.00:1**; the button from **1.20:1** to **3.30:1** (hover `green-700` 5.02).
      Both were live 1.4.11 failures and only one was ever recorded. `github-dark.svg` also gained a baked
      `fill:#000`, so neither variant can inherit an ancestor `fill`. `github.svg` is now imported by nothing —
      **archived** on the owner's decision, to `icons/archive/github-badge-2ba1fd.svg` (BR-8g).
      **The negative control contradicted the brief, and the correction is the point:** `github-dark.svg` and
      `github-light.svg` carry **identical path data**, so comparing the rendered `d` against the file on disk
      pins *which glyph* sits where (it catches the old blue badge) but **cannot** catch a swapped pair. Verified,
      not assumed: the swap fails the fill test and leaves the geometry test green. Colour placement is pinned by
      the resolved fill alone, and the test says so rather than implying more than it checks.
      A third control stripped `fill:#000` and the test failed on `''` — precisely the inheritance trap.
      The Known-gaps row is **deleted**, not amended. **`173/173`** tests, both typechecks and lint clean.
      **Both marks measured in a locally built AppImage**, by sampling the pixels the packaged app paints —
      chip `#000000` on `#fffdf3` at **20.60:1** and button `#ffffff` on `#16a34a` at **3.30:1**. The chip's
      surface is `bg-amber-50/60` over the white panel, not white, so **2.70:1** is the retired mark's real
      figure there and **2.76:1** is its figure on white; both are now on record.
      **Two imports where there was one shifted every line below them, and the brand checker pins line numbers.**
      `brand/ABOUT.md` §6 listed `CreditsModal.tsx` 232, 233, 237, 238, 246, 250 and the checker reads
      `content[line_no - 1]` literally, so the checker went red on a change lint, typecheck and CI all passed.
      Fixed the way **BR-11** fixed the same trap before: the imports were split onto two lines and §6 plus the
      checker's `INVENTORY` re-synced together to **233, 234, 238, 239, 247, 251**. `ABOUT.md` §10 and §7.1 now
      record the rule, so the next reader knows an edit above line 233 means re-syncing §6 in the same pass.
      **A harness fact worth keeping:** `window.electronAPI` is frozen by `contextBridge` and non-configurable,
      so a renderer-side stub of the update check is impossible — `--host-resolver-rules` does not intercept it
      either, because `checkUpdate` leaves the **main** process through Node's `https.get`, not Chromium's stack.
      Seeing that button in a real build means making the main process believe there is a newer release.
- [x] **BR-8g** `icons/svg/ko-fi.svg` (the old badge) was imported by nothing. **Archived 2026-10-13**, on the owner's
      decision: moved to `icons/archive/ko-fi-badge.svg`. `icons/archive/` is gitignored, so the file leaves the
      repository and stays on disk. **Joined by three orphans nobody had noticed** — `kofi-dark.svg` (the mis-named
      black twin of `kofi-light.svg`), `x-light.svg` and `linkedin-light.svg` (the white marks, with no dark mode in
      the app to sit on). `icons/svg/github.svg` went the same way, to `icons/archive/github-badge-2ba1fd.svg`,
      named for the `#2ba1fd` it carried. **Every file now in `icons/svg/` has exactly one importer**, verified by
      counting them, which turns "is this asset dead?" from a question buried in a design document into something
      `ls` answers. Restorable with `git checkout HEAD -- icons/svg/<name>` if a dark mode ever needs them.
- [x] **BR-9** Contrast measured for all six new text/surface pairs; tightest is the MIT link at **4.62:1** on
      `indigo-50`, identical to the GitHub link beside it. Recorded in `DESIGN.md`.
- [x] **BR-10** `DESIGN.md` updated — the two new brand marks registered, the About card's tinted surface measured,
      and the `flex-wrap` constraint written down with its numbers.
- [x] **BR-11** `band/ABOUT.md` updated — §3.1 gained the studio line, §3.2 got a **scoped exemption** for the
      version check instead of the ban being quietly ignored, §3.7 records palette independence, §6 line numbers
      corrected 176 → 203, §7.1 documents the reference implementation, §10 marks decisions 1 and 3 settled.
- [x] **BR-12b** 2 further tests pin the layout decision (same parent **and that parent is `flex`**; one link per
      channel; chip row is exactly ETH + SOL). Both negative-controlled — and the first versions of them were **too
      weak and had to be rewritten**: one passed with `flex` removed, and one mutation silently failed to apply
      because the search string omitted `className="`, so the green run was reporting nothing.
- [x] **BR-12** `check-about-references.py` gained four checks (§3.1 elements, prose keys in **both** locales,
      Pixel Arc still byte-identical, no brand colour in `src/renderer`). All negative-controlled by hand; one of
      them caught a defect in the checker itself on first run — it looked for prose in the component instead of the
      locale dictionary.
- [x] **BR-13** Re-verify the bandua copy after any change to the brand icons. The checker fails if they drift, but
      the copy has to be refreshed deliberately — `ABOUT.md` §3.5, same rule as `BRAND.md` §4.3's `assets/`.
- [ ] **BR-14** Not done, and deliberately: EPUBShelf and ValidadorPT About screens. Open decisions 2 and 4 in
      `ABOUT.md` §10 stay open — outside this agent's scope.

## Repo hygiene + capacity counter — `HYG-1…HYG-6` (2026-10-17)

Surfaced by reconciling `SUMMARY.md` / `MEMORY.md` / `TODO.md` with `main` after `v0.5.0-beta`.
**HYG-1…HYG-5 closed.** Gates: lint **0 errors / 1 warning** (pre-existing `ipc-handlers.ts:268` `any`),
`typecheck` clean, `typecheck:test` clean, **`316/316`** across 20 files (`303 → 316`).

- [x] **HYG-1 — the three root-level scratch scripts are deleted.** `ciclo-teste.ts`, `contador-validate.ts`,
      `visual-validate.ts` — all three hardcoded `clavis-0.4.9-beta-x64.AppImage` (a path `npm run clean`
      deletes and the current build does not produce), imported `path` unused, sat outside **both** tsconfig
      `include` lists, and carried pt-PT comments. `ciclo-teste.ts` additionally mixed `require()` into ESM and
      read the **legacy** `~/.local/share/clavis` instead of `~/.config/clavis`, and its "confirm the list is
      empty" step was a `waitForTimeout(500)` plus a `console.log` with no assertion. Deleted rather than
      converted: converting a script whose assertions are all no-ops is writing the tests from scratch, and
      `tests/e2e/appimage-validation.spec.ts` already covers the AppImage-launch case.
- [x] **HYG-2 — `test-results/` gitignored and `test-results/.last-run.json` untracked** (kept on disk).
- [x] **HYG-3 — the capacity counter now has 13 tests, and four real defects fixed behind them.** The counter
      had **zero** assertions on its thresholds, its numbers or its copy. Now, in `tests/ViewDrawer.test.tsx`
      (`capacity counter`), plus one wiring guard each in `tests/encryption.test.ts` and
      `tests/validation.test.ts`:
      - **Unit fixed:** counted **grapheme clusters** while comparing them against a Zod `.max()` that counts
        **code points**. Now `[...value].length`. The suite mocks the ceilings as deliberately **unequal**
        (`2_000` cp vs `1_000` bytes) so 90%/100% are reachable as `'x'.repeat(900)` instead of 10 MB
        allocations — and because **equal values make a unit swap invisible**.
      - **Key renamed:** `label.tokens` → `label.characters` (both locales). A token is ~4 characters; a
        grapheme is one; neither is what was being counted.
      - **Copy un-embedded:** `label.at_limit` had `10 000 000` **written into the dictionary string** — a fifth
        copy of the ceiling, in user-facing copy, where no constant can reach it. Both locales now use the
        `{max}` the component was already passing and ignoring.
      - **One literal:** all four sites derive from `src/shared/limits.ts`. The two exports are equal in value
        and **deliberately different in unit** (`MAX_CONTENT_CODE_POINTS` = schema, `MAX_PLAINTEXT_BYTES` =
        `encrypt()`), because that gap **is** SAV-01. `MAX_DECRYPTED_SIZE = MAX_PLAINTEXT_BYTES` keeps the name
        so `store.ts` does not churn. **Merging them would hide the unit.**
      - Two mutations are **provably undetectable** and are not claimed as caught: detaching either site to a
        literal *of the same value* leaves every run green.
- [x] **HYG-4 — per-keystroke work ended.** `Intl.Segmenter().segment()` ran over the whole content string on
      every render of a controlled textarea, feeding the dead `cpPct` and a label. Both counts are now
      `useMemo`'d on `content` and `cpPct` is deleted.
- [x] **HYG-5 — MEMORY.md partitioned.** 3 entries kept per section, the rest moved to `/MEMORY/HISTORY.md`.
- [x] **HYG-6 — the `281/281` figure corrected, not rewritten.** It was recorded as a **delta** ("277 → 281")
      on a total that had itself drifted. `303/303` was the measured figure and is now `316/316`.

### Left open, from the same work

- [x] **HYG-7 — two mutations are undetectable by construction — DECIDED 2026-10-28: documented, no rule.** A
      lint rule banning numeric literals equal to the ceiling is a bespoke rule for two files, and it would
      fire on every legitimate use of the same number (tests, docs, `docs/DRAWER-CAPACITY.md`). The wiring is
      already pinned by `tests/limits.absolute.test.ts` and by the mutation tests that *are* detectable; the
      remaining gap is documented here and in the constants' comments rather than paid for with tooling.
- [x] **HYG-8 — `[...value].length` allocates an N-element array — ALREADY FIXED, verified 2026-10-28.** The
      item was stale: `countCodePoints()` in `src/shared/limits.ts` walks the string with `codePointAt` and an
      index, allocating nothing (surrogate pairs advance by two), and has been imported by
      `ViewDrawer.tsx` and `src/shared/password-policy.ts` since `28f1928` (v0.6.0-beta). `grep` for
      `[...` over both files finds no spread-based counter. Closed by reading, not by writing code.
- [x] **HYG-9 — `ipc-handlers.ts:268` classifies a Zod failure by `iss.code === 'too_big' ||
      message.includes('maximum')`.** The code check makes the string sniff redundant, but the new
      `validation.ts` message keeps the word "maximum" so the fallback stays correct — so the coupling is now
      load-bearing across two files. Drop the sniff, or keep it and say why in both.
- [x] **HYG-10 — the counter shows two equal maxima, and the UI never says which cap refuses the save —
      DONE 2026-10-28.** The UI now says which one: `ErrorCode.CONTENT_TOO_LONG` names the **code-point** cap
      (Zod's `.max` on `content`) and `CONTENT_TOO_LARGE` keeps the **byte** cap and the drawer-file cap. The
      save handler's `isTooBig` branch maps to the new code, `tError()` gained
      `[CONTENT_TOO_LONG]: 'error.content_too_long'`, and both catalogues carry a message that names
      characters rather than a number — the ceiling has one owner in `src/shared/limits.ts`, so no copy holds
      a literal. `tests/i18n.test.ts` asserts the two codes resolve to **different** strings in both locales.
      **A trap the split exposed:** `ERROR_MESSAGE_KEYS` is `Record<ErrorCode, string>`, so adding the enum
      member without the mapping fails the typecheck — that is the guard, not an accident.
- [x] **HYG-11 — the e2e suite is in no gate — OBSOLETE 2026-10-28.** Re-read rather than re-argued:
      `tsconfig.test.json` includes `"tests/**/*.ts"` and `"tests/**/*.tsx"`, which covers `tests/e2e/**`, so
      the suite **is** typechecked by `npm run typecheck:test`; and the `e2e` job has been a gate since
      HYG-11's own closure on 2026-10-18 (see the entry above). The stale wording described the tree before
      both fixes.
- [x] **HYG-12 — `tests/e2e/clavis.spec.ts` launches `args: ['.']` — OBSOLETE 2026-10-28.** Verified by
      reading the file: every spec launches through `tests/e2e/launch.ts`, which resolves the **packaged**
      binary via `artifact.ts` and passes a throwaway `--user-data-dir`; the source-tree launch and its
      `localhost:3000` dependency are described in the header as the thing that was removed, not as the
      current behaviour. No `args: ['.']` remains outside those comments.
- [x] **HYG-15 — the capacity numbers are now formatted for the active locale.** `String(n)` put
      `10000000` in front of the user in **both** locales. `formatNumber()` was added to `src/i18n/index.ts`
      **beside `detectLocale()`**, not in the component, precisely so it does not become the second locale
      decision the project already has a scar for (`getLocale()` in `ipc-handlers.ts`). Measured on this box:
      pt-PT uses **U+00A0** and groups from 5 digits (`10 000 000`), and writes 4-digit numbers bare
      (`2000`); en uses a comma and groups at 4 (`2,000`, `10,000,000`) — **the two locales disagree at
      4 digits and agree at 7**, which is the pt-PT `minimumGroupingDigits` rule, not a bug.
      Two tests added, and **the first version of the grouping test passed a mutation that removed the
      formatting entirely**, because every value it used (1, 2, 8, 10) is below 1000 where `formatNumber(n)`
      and `String(n)` are the same string. The live counter had to be pushed to 2000 characters before the
      test could see the difference. Now M1 (live count → `String`) fails 1, M2 (byte ceiling → `String`)
      fails 6, M3 (`formatNumber` hardcoded to `'en'`) fails 2. Asserted on raw `textContent`, because
      `getByText`'s normaliser collapses `\s+` and `\s` matches U+00A0 — a normalised assertion pins
      nothing about the separator.
- [x] **HYG-16 — `--user-data-dir` did not isolate a run; the legacy migration ignored it.** Found while
      validating the AppImage. **Fixed** (`770f68e`): the migration is now skipped when
      `app.commandLine.hasSwitch('user-data-dir')`, and the consequence below no longer exists. `store.ts:137` hardcodes
      `OLD_DATA_DIR = path.join(os.homedir(), '.local', 'share', 'Clavis')` and `migrateOldData()`
      (`:175-192`) copies from there into `getDrawersPath()`. **The source is derived from `os.homedir()`
      and has no relationship to `app.getPath('userData')`**, so launching the packaged app with
      `--user-data-dir=/tmp/whatever` starts from an empty profile and then **copies the user's real legacy
      drawers into it** — measured on this box: a "clean" test profile came up holding 10 of the user's
      drawers, including private ones. Consequence: there is no way to run the AppImage against a throwaway
      profile without first moving the real legacy directory aside, which nobody testing this app would
      think to do. The copies are `0o600` and the originals are untouched (verified: real profile still 14
      drawers, 0 created, legacy still 9), so this is a testing-safety hazard rather than data loss.
      **Decide:** honour `--user-data-dir` for the migration source too, gate the migration on an explicit
      opt-out env var, or skip migration entirely when the destination was overridden. Also worth asking why
      `~/.local/share/Clavis` is still populated at all — the migration copies but never removes, so the
      user's drawers now exist in two places indefinitely.
- [x] **HYG-10 + HYG-15b — the character counter is a count again, not a limit.** It was presented
      against the code-point ceiling and escalated colour at 90%/100% exactly like the byte counter,
      which produced a screen that said "half full" beside a full red bar. **The ceiling it was shown
      against can never refuse a save:** every code point costs 1-4 UTF-8 bytes, so `bytes >= codePoints`
      always and `bytes <= 10 000 000` implies `codePoints <= 10 000 000`. The byte cap is provably the
      binding one; the Zod `.max()` is defence-in-depth. So the layout now states only one limit:
      `<chars> · [bar] <pct>% · <bytes> / <ceiling> bytes`, with the risk colour on the byte count and
      the bar alone. `label.characters` lost its `{max}` (asserted absent per locale — a stray placeholder
      is how the misleading layout came back), `label.percent` added, `MAX_CONTENT_CODE_POINTS` no longer
      reaches the view. Percentage rounded **once** and shared by the bar width and the label, after a
      test caught them disagreeing (bar `44.5%`, label `45%`).
      Five negative controls: reintroducing the character ceiling fails 6, colouring the character count
      fails 1, un-rounding the bar width fails 1, `ceil` fails 1 and `floor` fails 1. **`ceil` survived the
      first attempt at that test**, because the only boundary value used was exactly 44.5% where `round`
      and `ceil` agree — the same blindness as the formatting test, one layer up. Now pinned from both
      sides (44.1% and 44.9%).
- [x] **HYG-17 — the Zod branch of the save handler had no coverage at all.** Found by mutating
      `iss.code === 'too_big'` while fixing HYG-9: all 56 tests stayed green. The message
      `Content exceeds the maximum size` is emitted by **two** branches — the `SaveFailureReason` map
      and the Zod ceiling check — and the existing test only exercised the first, so no assertion could
      tell them apart. A new test drives one violation of each kind and asserts the two classifications
      differ; both mutations now fail it.
- [x] **HYG-18 — `package-lock.json` was two releases behind.** Still at `0.4.8-beta` while the manifest
      said `0.5.0-beta`. `npm ci` does not care, but the file should agree with the manifest. Corrected
      in the `v0.5.1-beta` bump, a 2-line diff with no dependency churn.
- [x] **HYG-19 — `CHANGELOG.md` never dated the v0.5.0-beta release.** Its content sat under "Unreleased"
      with the text "landed on main without a release", true when written and false once tagged. The
      section was dated and today's work written up, including the four things deliberately left open.
      Note the release notes on GitHub are generated from commits (`generate_release_notes: true`) and do
      not read this file — it is kept deliberately, not because the pipeline needs it.
- [x] **HYG-14 — blocked by design (decision: user must shrink content to save).** `unlockDrawer` correctly
      refuses them with `too_large` → `CONTENT_TOO_LARGE`, and correctly does **not** count that as a failed
      password attempt, but nothing can open them: there is no re-encrypt, shrink or salvage code in
      `store.ts` (searched). No guard can help bytes already on disk, so this is the one residue of SAV-01
      that is genuinely unfixable by validation. **Decide what the app should *offer* such a user** — a named
      error that explains it is permanent, a path to re-import content from an older backup, or a documented
      "rebuild from backup" instruction. Today it says "too large" and stops.
- [x] **HYG-11 — the e2e suite is in no gate — CLOSED 2026-10-18.** It was never in one:
      `git log --all -S "playwright" -- .github/` is **empty** — no workflow, any commit, any branch.
      **Job graph is now `quality` → `e2e` → `build` → `release`.** The `e2e` job runs **on every push
      and pull request**, which is why it is its own job and not a step in `build`: `build`'s `if:` is
      `startsWith(github.ref, 'refs/tags/v') || github.ref == 'refs/heads/test/downgrade-forge-6.4.2'`,
      so it never runs on a PR at all. `electron-forge package` instead of `npm run make` (~9s, no
      squashfs or deb), `xvfb-run -a`, no Playwright browser download (`_electron` drives the app's own
      Chromium), `timeout-minutes: 20`. `build` additionally runs the suite **against the AppImage after
      `npm run make` and before `upload-artifact`** (`APPIMAGE_EXTRACT_AND_RUN=1`, xvfb added to its
      Linux tool install), so "the released binary passed the flow" is structural — `release` needs
      `build`. `build` also gained `timeout-minutes: 45`: a hung Electron burns the 6-hour default with
      the release blocked behind it.
      **`language: [en, pt]` matrix, added because the pt leg was never running.** Every selector in the
      suite is a two-locale pattern, but GitHub runners set no `LANGUAGE`, so CI would have exercised
      only the English half — a one-sided reword of a pt-PT string would ship green. Chromium honours
      `LANGUAGE`, not `LANG`/`LC_ALL` (measured: `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8` still rendered
      pt-PT; `LANGUAGE=en` switched it). The matrix **found a real spec bug on its first run** — 4
      failures, see HYG-20. Running both locales locally before adding the leg was the point: a gate
      that has never been run is worse than no gate.
      `playwright.config.ts` also gained `timeout: 120_000`. The 30s default is a **whole-test** budget
      that the per-expectation `{ timeout: 15000 }` values draw from rather than add to, and argon2id at
      2^18 KiB (256 MiB) per unlock makes the round trip ~10s on 8 cores and several times that on a
      2-vCPU runner. This is the setting that stops the first red run from being the runner.
- [x] **HYG-20 — `tests/e2e/clavis.spec.ts` (10 tests) had never run and was stale — CLOSED 2026-10-18.**
      **The root cause was not stale selectors, and fixing selectors would not have fixed it.** Measured
      before changing anything: `electron.launch({ args: ['.'] })` renders Chromium's `Cannot GET /`,
      title "Error", zero `#root`. `main/index.ts:41` calls `loadURL('http://localhost:3000')` when
      `app.isPackaged` is false, and **no npm script starts that server** (`build:renderer` is
      `vite build`). All ten tests died at their first locator. Owner decision: point the spec at the
      **packaged build** rather than resurrect a source launch.
      **Three of the ten tests encoded things that were not true.** `Ctrl+N creates drawer` asserted a
      shortcut that does not exist — `grep -rn "ctrlKey\|metaKey\|globalShortcut" src/` returns only
      `ViewDrawer.tsx:103` (Ctrl+S) and `useModalKeyboard.ts:17` (Escape), so **P1.7 below is wrong
      about Ctrl+N**; deleted rather than implemented. Three tests "tested" import by clicking the
      button and asserting the word "Clavis" was still on screen — true before, after and on failure;
      replaced by one export → delete → import → unlock round trip. The create modal **has no content
      field**, which two of them filled.
      **The dangerous file was a different one.** `appimage-validation.spec.ts` launched with
      `args: [appImage]` and **no `--user-data-dir`** — the suite believed to be green was reading the
      developer's real drawers. Isolation is now asserted in `tests/e2e/launch.ts` (compares
      `app.getPath('userData')` to the temp dir and throws before any test runs), negative-controlled by
      removing the switch: the suite goes red with a refusal rather than proceeding.
      **10 real tests now** (8 rewritten + "discard and leave", which had no e2e coverage at all — the
      destructive button in the unsaved-changes modal). New `launch.ts` and `artifact.ts` (renamed from
      `appimage.ts`); `appimage-validation.spec.ts` → `artifact-launch.spec.ts`, since it does not
      always test an AppImage.
      **Verified in three configurations, not one:** AppImage 10/10, packaged + `LANGUAGE=en` 10/10,
      packaged + `LANGUAGE=pt` 10/10. The Portuguese leg found a bug the English leg could not: four
      tests asserted `getByRole('list')` in the state where `HomeScreen` renders a call to action
      instead of a `<ul role="list">` (`HomeScreen.tsx:254-267`).
- [x] **HYG-21 — assertions that no longer assert — CLOSED 2026-10-19 (sub-items 1, 2 and 4; 3 closed 2026-10-18).**
      **(1)** `tests/store-limit.allocation.test.ts` rewritten. The two `@ts-ignore` are gone, and the
      allocation claim is now observable: `vi.spyOn(String.prototype, Symbol.iterator)` stays at
      **zero calls** for the astral string and for the 10 M ceiling, while `[...value].length` calls it
      **once**. Negative control: reverting `countCodePoints` to the spread form fails **3** tests.
      The vacuous `TextEncoder` test became an explicit "accepted cost" test instead of pretending to
      assert storage.
      **(4)** `tests/ViewDrawer.test.tsx` no longer reimplements `countCodePoints` in the mock factory:
      it spreads the real module via `importOriginal` and overrides only the two ceilings. A new test
      imports the actual module and asserts the iterator is never touched. Negative control: the spread
      mutation fails the new test.
      **(2)** `tests/sec01-kdf-metadata.test.ts` rewritten — and writing it honestly **reopened SEC-01**.
      The metadata half worked (`store.ts` wrote `encrypted.algorithm`), but `deriveKey()` never
      received it: it chose the backend from runtime availability. Measured: a hand-built scrypt
      drawer with the correct password returned `wrong_password` on this argon2 build. The scrypt
      fallback was also broken at the default cost — `2^18` KiB maps to `N = 2^16`, needing 64 MiB
      against Node's 32 MiB default `maxmem`, so `createDrawer` threw
      `ERR_CRYPTO_INVALID_SCRYPT_PARAMS` on any build without argon2.
      **Owner decision: honour the recorded backend.** `KDFParams` gained `algorithm`; `deriveKey()`
      uses it and throws `KdfBackendUnavailableError` when `argon2id` is requested but absent;
      `store.ts` passes the stored value on unlock **and** on save, and rewrites the label from the
      backend that actually re-encrypted; scrypt now gets an explicit `maxmem`. New
      `ErrorCode.KDF_UNAVAILABLE` (pt/en) so a correct password is no longer reported as wrong. Legacy
      files without `algorithm` keep the old availability behaviour.
      **Regression proof:** four tests in the file, including a fixture built with **`crypto.scrypt`
      directly** and a reference-key equality check. That fixture is load-bearing: an earlier version
      built the drawer with `encrypt()`, and the "ignore `algorithm`" mutation left the suite **5/5
      green**, because both sides then used the same wrong KDF and agreed with each other. Mutation
      controls now fail as intended: ignore `algorithm` → 3 red; remove `maxmem` → 1 red; re-encrypt
      with defaults on save → 1 red.
      Gates: **386/386** vitest across 40 files · lint 0 errors / 2 pre-existing warnings · both
      typechecks 0 · `build` OK · e2e **10/10** against a freshly packaged build. `SECURITY.md`
      corrected: it previously claimed decryption used the recorded backend, which was false until now.
- [x] **HYG-22 — SEC-03 never landed, in either half — CLOSED 2026-10-18.** See
      `PLANO-PASSWORD-POLICY-2026-10-18.md`. All three defects fixed, plus two found on the way.
      **(a) One policy, one module.** New `src/main/password-policy.ts` owns the constant, the four
      character classes, `isPasswordCompliant` and `describePasswordPolicy`; `store.ts`'s private copy
      is deleted, and both `.min(8)` in `validation.ts` are gone. The policy is a `refine`, not a
      `.min()/.regex` chain, so a violation arrives as **one** Zod issue on `password` that can be
      classified by path. **`SaveDrawerSchema` and `UnlockDrawerSchema` deliberately keep sanity bounds
      only** — the reason is in a code comment and it is not negotiable: there is no change-password
      channel in `CHANNELS`, so a save can only re-use the password that already opens the drawer, and
      enforcing it on save re-opens SEC-02. A regression test writes a hand-made legacy 8-character
      `.clavis` and saves it.
      **(b) No message sniffing left anywhere in `src/main`** (`grep -e.message.includes` → empty). The
      create path classifies by `issue.path` + `issue.code`; a weak password reaches the renderer as
      `ErrorCode.PASSWORD_TOO_SHORT`, which it did not before — it used to fall through to the generic
      `VALIDATION_ERROR`. `password_too_weak` removed from `SaveFailureReason` and `SAVE_ERRORS` as
      unreachable (closes the matching HYG-21 sub-item), and the test that pinned the coupling by
      comparing two hardcoded copies of the message is replaced by one that rewrites the message and
      asserts the classification survives.
      **(c) `atomicWrite` no longer unlinks the live file.** `.prev` eliminated by owner decision — it
      was read by nothing in `src/`, `tests/` or `docs/`. One `rename(tmp, filePath)` replaces the live
      inode, so the path is never absent; the temp file is removed if the rename fails, and the
      **directory** is fsynced after the rename (without that the rename itself is not durable, which
      would make the staging cosmetic). Windows cannot fsync a directory; the refusal is swallowed
      deliberately, because propagating it would report a landed save as failed.
      **Two defects found while fixing these, both by the sub-agents:** the staging filename was built
      from `Date.now()`, so two writes in the same millisecond shared one temp file and could rename a
      half-written file over the good one — the corruption the function exists to prevent,
      reintroduced through its own staging step (now `crypto.randomUUID()`). And the import handler
      caught `FileTooLargeError` / `DrawerAlreadyExistsError` **by message text** even though the store
      re-threw them by type with the comment "Propagate to ipc-handlers for explicit message" — the same
      defect class, left standing in the file this work was cleaning.
- [x] **HYG-13 — absolute boundary (`10_000_000`) in `tests/encryption.test.ts`** — DONE (2026-10-17)
- [x] **HYG-13b — the byte-cap boundaries are still asserted only *relative to* the constant — DONE 2026-10-22.**
      **The anchor is `tests/limits.absolute.test.ts` (14 tests).** The cap family is
      `CONTENT_CEILING = 10_000_000` → `MAX_CONTENT_CODE_POINTS` (code points) /
      `MAX_PLAINTEXT_BYTES` (bytes) → `MAX_DECRYPTED_SIZE` (the re-export store.ts derives
      from) → `MAX_DRAWER_FILE_SIZE` (characters of a `.clavis` file, `min(2× + 4 096,
      20_004_096)`). **What was actually unguarded, measured rather than assumed:**
      **(1) The file ceiling was pinned NOWHERE.** Two copies of `20_004_096` lived in the
      test tree — the ipc-handlers store mock and the SEC-07 metadata assertion — but a copy
      is a *use*, not an assertion, and the mock would have kept serving the old number after
      the source moved. **Lowering `ABSOLUTE_IMPORT_CEILING` from `20_004_096` to `20_004_010`
      — 86 characters, a cap that moved for real — left the whole suite green, 499/499.**
      Below that the suite only notices by *collision* (the payloads the store tests build
      stop fitting under the cap), not by comparison. **(2) The two content ceilings were
      pinned, but by three unrelated files** (`tests/encryption.test.ts` (HYG-13),
      `tests/ViewDrawer.test.tsx` (the tripwire), `tests/validation.test.ts` (the boundary
      literals)) — three owners of one policy, none owning it whole. **(3) Nothing said the
      file cap is DERIVED:** replacing the whole derivation in `store.ts` with
      `export const MAX_DRAWER_FILE_SIZE = 20_004_096;` — same number, same behaviour today —
      left the suite **516/516 green**. That is the house's "faithful re-inline" case: it
      behaves identically, so no behavioural test can see it, and the clamp `store.ts` warns
      about ("it becomes load-bearing the moment the text limit rises") is exactly what a
      literal throws away.
      **The fix, in three parts.** (a) *Value anchors*: the four numbers, stated once, in
      absolute terms, with the unit relationship (the code-point cap admits 4× the bytes) and
      the derivation relation. (b) *Wiring anchors*, built on the house pattern
      (`vi.doMock` of `src/shared/limits.js`, then `await import('../src/main/store.js')`): the
      file cap **follows the byte cap** when the byte cap moves (mocked to 1 000 000 → the cap
      must be `2 004 096`), **stays pinned by the absolute ceiling** when the byte cap rises
      (mocked to 50 000 000 → the cap must stay `20_004_096`), and **takes the envelope
      allowance from the source** (mocked to 9 000 000 → `18 004 096`, which is only
      `2 × 9 000 000 + 4 096` if `store.ts` adds its own 4 096). A count guard proves the
      mock reaches the derivation at all (two byte caps → two file caps), so the three cannot
      pass for the wrong reason. (c) *The copies retired*: the ipc-handlers mock no longer
      overrides `MAX_DRAWER_FILE_SIZE` (the real value reaches the handler through the
      spread), `tests/sec05-sec07-metadata.test.ts` reads the export instead of the literal,
      and `tests/store.test.ts` states the envelope as `MAX_DRAWER_FILE_SIZE` instead of
      `2 × MAX_DECRYPTED_SIZE + 4 096`.
      **Mutation-verified (7 mutations, each reverted after the run):** the byte cap raised
      → **14 red**; the code-point cap split off to 40 M → **5 red**; the file ceiling
      lowered by 86 chars → **3 red**; the file cap hardcoded as a literal → **3 red**; the
      envelope allowance changed to 8 192 → **2 red**; the absolute clamp removed → **1 red**;
      the doc stating a different capacity → **1 red**.
      **Two stale claims in `docs/DRAWER-CAPACITY.md` were corrected while the doc was being
      guarded** (it now has a guard on its capacity table, row by row): the doc still quoted
      a message the app never shows (`Content too large (max 10MB)` — the renderer shows the
      translated sentence for `ErrorCode.CONTENT_TOO_LARGE`, and the number reaches only the
      main process's log), and it still said "Limit shown to the user: none — and the refusal
      says 'Incorrect password'", which stopped being true when the capacity counter and the
      `too_large` refusal landed. The doc's derivation snippet was also a generation behind:
      it showed `MAX_IMPORT_FILE_SIZE = MAX_DECRYPTED_SIZE * 2 + IMPORT_ENVELOPE_OVERHEAD`
      with no `ABSOLUTE_IMPORT_CEILING` clamp.
      **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **513/513** vitest
      across 50 files · `npm run build` OK.
      **What this deliberately does not do:** the behavioural boundary tests stay relative
      (`'x'.repeat(MAX_DECRYPTED_SIZE + 1)`). They probe the *true* boundary, and an absolute
      construction would stop probing it the moment the cap moved; the anchor states the
      policy and those tests hold the behaviour to it.
- [x] **HYG-25 — the shipped asar contained the whole project directory — CLOSED 2026-10-18.**
      Found by extracting `app.asar` out of the locally built AppImage to verify the HYG-22 fixes
      were really in the binary. They were — and so was everything else. `packagerConfig` had **no
      file filter**, so `electron-packager` copied everything not on its built-in ignore list. Inside
      a 160 MB asar: **119 MB of `/repo/**`** (output of a local `flatpak-make`, gitignored, 74% of
      the archive), the full TypeScript source, the whole test suite, `docs/`, `scripts/`, and
      **7.3 MB of gitignored internal notes** — `MEMORY.md`, `SUMMARY.md`, `TODO.md`, `PLANO-*.md`,
      `AGENTS.md` — inside a public binary, including the owner's name and location.
      **This also corrects a claim this file carried:** the local-vs-CI AppImage size gap (253 MB vs
      124 MB) was recorded as `mksquashfs` compression. It was not — the CI artifact is built from a
      clean checkout and never contained `repo/`.
      **The filter is a whitelist, not a deny-list**, which is the only shape that cannot drift:
      `^\/(?!dist($|\/)|node_modules($|\/)|package\.json$|icons($|\/)).+`. Verified: the
      repackaged asar's top level is exactly `dist`, `icons`, `node_modules`, `package.json`, with
      `dist/main/index.js`, `dist/main/preload.js`, `dist/renderer/index.html` and the unpacked
      `argon2` all present, and e2e 10/10 in both locales against it.
      **The first attempt silently did nothing, and that is the transferable part:** the obvious fix
      is a `files` key, but `@electron/packager` has no such option — the filter is `ignore`, and
      its entries must be **bare regex sources**, not `/.../ ` literals, because the packager calls
      `file.match(entry)` and the delimiters become part of the pattern.
- [x] **HYG-23 — `detectLocale()`'s `if (process.env.CI) return 'en'` was dead code in every packaged
      build — DELETED 2026-10-22 (owner decision: delete).**
      **What it was:** Vite rewrote `process.env` to `{}`, so the shipped bundle read
      `function f(){return {}.CI?\`en\`:d(navigator.language||\`en\`)}` — a constant `undefined`. It
      was added on 2026-09-12 (`983bc88`) to settle a `PasswordModal.test.tsx` failure on GitHub
      Actions, and it had been the wrong tool ever since: `resolveLocale()` was extracted as a pure
      function (P3.32) and the locale decision was centralised (ADR-009 — *the app follows the
      system language, no override*).
      **Measured before the removal:** with the branch deleted the suite was **513/513 green in both
      environments** — `CI=true` (what GitHub Actions sets) and `CI` unset. Nothing needed it:
      jsdom's `navigator.language` is always `en-US`, and the tests that care about a locale pin it
      themselves. The shipped bundle no longer contains `process.env` **at all** (verified in
      `dist/renderer/assets/index-*.js`).
      **The "accept it as test-only" option was not available where it stood:** the branch lives in
      `src/`, so in the packaged app it was dead code, not a test-only convenience. The only honest
      forms of that option were *delete it* or *make it real* (a runtime override read in the **main**
      process, where `process.env` is real) — and a real override would contradict ADR-009, so the
      owner chose deletion.
      **The removal was not the whole item — the guard is.** `tests/i18n.test.ts` now has two halves:
      **behavioural** (the *rendered* language does not change when `CI` is set: `t()` is compared
      against the Portuguese catalogue with `CI=true` and with `CI` unset, with a count guard proving
      the probe's two catalogues differ) and **structural** (the renderer's source holds **no**
      `process.env` read of any kind, scanned *code only* — the source's own note about the removed
      branch quotes it verbatim, so a scan that read the prose would forbid the explanation of why it
      is gone; both halves of the scanner are proved on fixtures). **Measured:** restoring the branch
      → **2 red**, the behavioural one and the structural one.
      **The test that was there was misleading, and that is the transferable part.** It claimed
      "carries no CI short-circuit of its own" while asserting against `resolveLocale` — the pure
      function, which never had one. The short-circuit lived in `detectLocale()`, the function the
      app actually calls, and *that* one did answer differently under CI. The assertion was true of
      a function that could not have been wrong, and silent about the one that was.
      **Four other test files were stubbing `CI` to `undefined`** to neutralise the branch
      (`tests/ViewDrawer.test.tsx`, `tests/CreditsModal.test.tsx`, `tests/errorTranslation.test.tsx`,
      `tests/ErrorBoundary.test.tsx`) — all removed, because a stub of a variable nobody reads is
      only a trace of a branch that is gone. `tests/i18n.test.ts` still stubs `CI`, deliberately:
      that is how it proves the override does nothing.
      **Four comments that described the branch as if it were there** were corrected:
      `tests/e2e/launch.ts`, `tests/e2e/functional-flow.spec.ts`, `.github/workflows/release.yml`
      (the `language: [en, pt]` matrix) and the stale note in `tests/ViewDrawer.test.tsx` ("the
      locale follows the system language and nothing else").
      **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **517/517** vitest
      across 50 files (green with `CI=true` and with `CI` unset) · `npm run build` OK · e2e
      **15/15** against `out/clavis-linux-x64` in **both locales** (`LANGUAGE=en` and `LANGUAGE=pt`).
      **Not released:** nothing committed or tagged.
- [x] **HYG-24 — the export revoked its blob in the click's own task — DONE 2026-10-22 (owner
      decision: revoke at the download's completion).**
      **What was measured before anything was changed** (the item's premise was "a race the platform
      has not lost yet" — it is worse than that, and the failure is *silent*):
      **(1) The export works today.** In the real app — no `will-download` listener, no `setSavePath` —
      the file lands in `app.getPath('downloads')` (measured: `~/Transferências/<uuid>.clavis`), and the
      e2e round trip imports it back and decrypts it. Electron auto-saves; there is no save dialog.
      **(2) The revoke's position is load-bearing.** Revoking *before* `a.click()` — the negative
      control — produces **no file at all**: `will-download` fires, the item then sits at
      'progressing' forever, no state ever completes, no error surfaces, and the app still says
      "exported successfully". A user would believe they had a backup.
      **(3) The download completes ~70 ms after the click** (the file appears; the item's state reads
      'completed'), and Electron's `updated` event **never** reports 'completed' for it — only
      `getState()` does. The terminal state arrives on the item's own **`done`** event, which is what
      the implementation listens to.
      **(4) The e2e could see the failure, but as a bare timeout** — "No .clavis was written to
      /tmp/clavis-e2e-download-XXXX within 15000ms" — pointing at the harness rather than at the
      export, which is exactly what the item complained about.
      **The fix, in three parts.**
      **(a) The revoke moved to the download's completion.** A web page gets no download event and the
      blob URL lives in the renderer's own context, so **only the main process can know when the
      download ended**: `src/main/downloads.ts` observes `will-download`, waits for the item's `done`
      event, and pushes `{fileName, outcome}` to the renderer on the new channel
      `EXPORT_DOWNLOAD_DONE` — **the app's first main→renderer push**. The renderer matches the file
      name to the export that is waiting for it, revokes the blob, and reports what happened.
      **(b) The app stopped claiming a success it had not seen.** The "exported" toast now waits for
      the download's real outcome (`msg.drawer_exported` on 'completed', the new
      `msg.drawer_export_failed` on 'cancelled'/'interrupted') — instead of firing the instant the
      click was dispatched, which is the instant nothing had been written yet. A false failure costs
      the user one more export; a false success costs them the file they thought they had.
      **(c) The failure is legible in the harness.** The e2e records the download's events
      (`will-download`, `updated`, `done`) and the timeout message now says what it saw, so a stalled
      export says "the transfer never finished" instead of only how long it waited.
      **Two things the observer must not do, and one of them was a real temptation:** it must not call
      `setSavePath` (that would decide where the file lands; the app's behaviour is Electron's
      default, and an observing listener leaves that exactly as it was) and it must not swallow the
      outcome.
      **A fallback, because a download can also never end:** the renderer releases the blob after 30 s
      and reports the export unfinished. Without it, the stall case would hold the exported ciphertext
      — up to the size of a whole drawer — in memory for the life of the window.
      **Mutations, measured:** restoring the synchronous revoke → **6 red** in `tests/HomeScreen.test.tsx`;
      the main process never notifying → **2 red** in `tests/main-downloads.test.ts` **and the e2e fails**
      (the export toast never appears — the e2e is a guard for the whole chain, not just for the
      renderer); the observer calling `setSavePath` → **1 red**.
      **The renderer had no test for the export at all** — the first coverage of that path is this
      change's (`tests/HomeScreen.test.tsx`, 9 tests) plus the new `tests/main-downloads.test.ts`
      (6 tests) and the preload's listener wiring (2 tests).
      **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **535/535** vitest across
      51 files (green with `CI=true` and with `CI` unset) · `npm run build` OK · e2e **15/15** against
      `out/clavis-linux-x64` in **both locales** (`LANGUAGE=en`, `LANGUAGE=pt`).
      **Not released:** nothing committed or tagged.
- [x] **HYG-26 — CI still declared Node 20-era action runtimes — CLOSED 2026-10-19.** GitHub retired
      the Node 20 action runtime on 2026-09-23; every run now emits a deprecation annotation for
      `actions/checkout@v4` and `actions/setup-node@v4`. Bumped to the Node 24 majors —
      `checkout@v5`, `setup-node@v5`, `upload-artifact@v6`, `download-artifact@v7`,
      `softprops/action-gh-release@v3` (each verified to declare `using: node24`) — and the CI
      `node-version` from 22 to 24, which is what the dev machine already runs (v24.21.0) with
      lint/typecheck/400 tests/build/package/e2e green. **History corrected:** this project never used
      Node 24 in CI; the workflow started at 20 and was bumped 20→22 on 2026-09-03 because Electron 44
      requires ≥22.12. The security-motivated downgrade here was `@electron-forge` 7.11.2→6.4.2, not
      Node. `README.md`, `BUILD_MANUAL.md` and `docs/clavis-ci-cd-setup.md` synced. Verified locally:
      YAML parses, all 5 action tags resolve remotely, zero stale `@v2`/`@v4` refs. Not yet exercised
      on GitHub — the first push is the real gate.
- [x] **e2e does not run on Windows or macOS — OBSOLETE 2026-10-28.** The `e2e-cross` job (matrix
      `windows-latest` + `macos-latest`) exists and has been green on every tag since `v0.6.9-beta`; it runs
      **only on tags** and is deliberately **informational** — it is in neither `build`'s nor `release`'s
      `needs`, so an unavailable runner cannot block a release. The Windows focus quirks this entry worried
      about were measured on the runner rather than assumed, and the suite passes there.


## Small-defect sweep 2026-10-28 — closed before v1.0.0, shipped as `v0.6.15-beta`

The list of leftovers that had accumulated behind the last two releases: one a11y deferral whose
blocker was gone, three hardening items in the main process, five handlers that could fail silently,
and four documentation statements that were no longer true. Everything here is closed, with the
evidence in the entry that describes it.

**All gates green on the final tree (2026-10-30):** `lint` 0 errors / 2 pre-existing warnings · `typecheck` 0 ·
`typecheck:test` 0 · **568/568** vitest across **57** files (baseline before this session: 549/54) ·
`npm run release` green (deb + AppImage; the asar's `package.json` reads `0.6.15-beta`) · e2e **14/14** against
that AppImage with `LANGUAGE=en` and `LANGUAGE=pt`.

**New test files (3):** `tests/decrypt-ciphertext-guard.test.ts` (3) ·
`tests/save-drawer-too-large.test.ts` (2) · `tests/CreditsModal-icons.test.tsx` (3).
**Rewritten:** `tests/rel03-caught-rejections.test.ts` — it was three `expect(true).toBe(true)`
placeholders and is now 4 real cases driving the real components. **Extended:** `ErrorBoundary` (+4),
`PasswordModal` (+1), `i18n` (+1), `ipc-handlers` (+4 for the redirect chain and the body cap),
`encryption` (the old "decrypted content too large" case rewritten for the guard that now answers first).

**What was deliberately not done:** P3.29 (`useCallback`) was **dropped**, not deferred again; HYG-7
(lint rule for two undetectable mutations) was **decided against**, with the reason in the entry; the
`~40 MB` worst case in `importDrawerRaw` was **documented** rather than reduced.

## Progress
- **2026-12-03 — `v1.3.8` published; TODOS os Low do audit 2026-10-30 fechados/aceites (tag run `47162927237`, 9/9 green, 7 assets, `/releases/latest` = `v1.3.8`).** Batch: `0b7f6a7` DOC-01/02 + copy `notas encriptadas` · `3df2060` PERF-01 (uuid→`crypto.randomUUID`, `toast-vendor` alcançável) / OBS-01 (logs deduplicados) · `9e90254` REL-07 (`clean` cross-platform) · `d2c973e` P1.7 Ctrl+N · `9877213` fix e2e. **REL-06 aceite** (sem financiamento → Windows unsigned, documentado). Gates: lint 0 · typecheck 0 · typecheck:all 0 · **616/616** · build OK · e2e 20/20 local. **Sem itens do audit em aberto; só PRs Dependabot #13/#11 (ERESOLVE).** Duas lições: (1) `window.keyboard.press(...)` page-level perde-se no Windows sem alvo focado — usar `locator(...).press(...)`; (2) perna macOS arm64 nunca-adquirida (fila) → `release` skip; recuperar com `rerun --failed` ou re-criar tag se o código mudou e não há Release.
- **2026-12-01 — REL-05 flake registado (não corrigido).** O run de docs `46706287930` falhou no `e2e (en)` com `Response code 618 (jwt:expired)` no passo *Package application* (`electron-winstaller` a descarregar o 7-Zip com JWT expirado); o run seguinte passou e o `e2e (pt)` do mesmo run também. Fica na checklist REL-05 com a evidência: retry no packaging + trace/screenshot, sem mudança de código.
- **2026-12-01 — `v1.3.5` published (tag run `46703538459`, 9/9 green, 7 assets, `/releases/latest` = `v1.3.5`).** ARCH-01 (`364ab33`) + ARCH-02 (`4531df5`) shipped; the first tag run failed in `quality` on a **new critical advisory** (`cross-spawn` 7.0.6, GHSA-ghv9-86vm-4v8m, transitive via Forge 6.4.2) → `npm audit fix` to 7.1.2 (`fc579e1`), tag re-cut (safe: no Release object existed). Gates: lint 0 · both typechecks 0 · **603/603** · `npm audit --omit=dev` 0 · local `clavis-1.3.5-x64.AppImage` · e2e **19/19** against it. **Owner confirmed visually in airplane mode** that the update-check failure notice appears. **Open:** 2 Medium (REL-05/06/07) + 20 Low.
- **2026-12-01 — ARCH-01 + ARCH-02 closed; AppImage rebuilt and 19/19 e2e green on it.** `364ab33` extracted
  `handleValidated()` (six channels, 820 → 751 lines) and deleted `getLocale()` plus the three dead bilingual
  strings; `4531df5` put `Result<T>` on `getUnlockDelay`/`getAppVersion`/`checkUpdate`, added
  `UPDATE_CHECK_FAILED`, and made `CreditsModal` say the check failed instead of silently dropping the version
  line. Gates on the final tree: lint 0 · `typecheck` 0 · `typecheck:test` 0 · **603/603** vitest (63 files) ·
  `npm run build` OK · `node scripts/build-appimage-local.mjs` OK (`clavis-1.3.4-x64.AppImage`, 127 MB) ·
  `xvfb-run -a npm run test:e2e` **19/19 against that AppImage**. **Open:** 2 Medium (REL-05/06/07) + 20 Low.
- **2026-11-30 — `v1.3.4` published; DOC-04 closed and the checksum file verifies 6/6 verbatim.** Two tags in a row for one line of YAML: `v1.3.3` (`8d1e846`) replaced the CI-layout paths with bare basenames, and the post-publish check then showed the last edge case — **GitHub renames assets, spaces become dots**, so the Squirrel `clavis-1.3.3 Setup.exe` is published as `clavis-1.3.3.Setup.exe` and that one line failed `sha256sum -c` while the digest was right. `v1.3.4` (`45a381b`) prints `hash  basename` with `${BASENAME// /.}`. **Measured on the real assets:** `sha256sum -c SHA256SUMS` → **6/6 `SUCESSO`**, no post-processing. **Also measured, and worth keeping:** the first `v1.3.4` tag run **failed** because `build (macos-latest)` was cancelled after 15 min in the arm64 queue (never started a step) — `release` was **skipped**, so the REL-02 gate did its job and nothing was published; `gh run rerun --failed` re-ran the leg and the release published. 9/9 green on the rerun.
- **2026-11-30 — `v1.3.2` published; the REL-04 workflow proved itself on its first tag.** Tag `v1.3.2` at `efa7ef2`,
  tag run `46443949472` **9/9 green** (`quality`, `e2e (en)`, `e2e (pt)`, both `e2e-cross` legs, three `build`
  targets, `release`). Release published with **7 assets** — the six binaries plus `SHA256SUMS` — `prerelease: false`,
  `/releases/latest` = `v1.3.2`. First run of the least-privilege tokens, the SHA-pinned actions and
  `download-artifact` v8; the `release` job verified names + digests and published. **Found in the post-publish
  check:** the digests are right (all six re-verified after download) but the paths inside `SHA256SUMS` are the CI
  matrix layout, not bare names → **DOC-04** registered; the fix is a one-liner for the next tag.
- **2026-11-30 — REL-04 + DOC-03 closed (`db01a95`, pushed); the release pipeline is now least-privilege and
  verifiable.** `.github/workflows/release.yml` only (plus one line each in `SECURITY.md` and
  `docs/clavis-ci-cd-setup.md`): global `permissions: contents: read` with `write` **only** on the `release`
  job; all 12 action refs SHA-pinned; the `test/downgrade-forge-6.4.2` trigger clauses removed and that branch
  deleted (remote + local — `7225821` was already contained in `main`); `dist/SHA256SUMS` generated in the
  verify step and published by the existing `files: dist/**/*`, which makes `README.md:30` true; the dead
  `WINDOWS_CERT_*` env vars removed. Two defects the first pass left behind were fixed before committing: the
  digests carried a `dist/` prefix (unusable with `sha256sum -c` from a download folder — now hashed from
  inside `dist/`) and `sha256sum | tee` masked failures (now `set -o pipefail`). Gates: lint 0 · `typecheck` 0 ·
  `typecheck:test` 0 · **602/602** vitest (63 files). **Open:** 4 Medium + 20 Low. **Not yet exercised by a
  tag** — the first release after this commit is the real test.
- **2026-10-30 — blocker verification after the `v1.0.0` tag (`audits/verification_2026-10-30-blockers.md`).**
  Re-ran every gate on clean `8d92537`: lint 0 errors / 2 warnings · `typecheck` 0 · `typecheck:test` 0 ·
  **573/573** vitest in 58 files · `npm audit --omit=dev` 0 · tag guard 0/1/0 as expected. **QA-01, DATA-01 and
  SEC-01 verified closed.** DATA-01: `withDrawerLock` + renderer guard; a temporary test measured
  `read→rename→read→rename` for two same-tick saves. **Residual:** delete/import are not wrapped despite the
  comment, and no regression test was committed. SEC-01: `zod 4.6.7` in manifest/lock/installed, suite green
  under it; the pre-verification local `node_modules` was stale at 4.5.4. **UX-01 is only half closed:** Escape
  now works from `<body>` (measured), but `useFocusTrap` still binds Tab to the overlay, so after a backdrop
  click Tab is not intercepted (measured `defaultPrevented === false`) and focus can leave the dialog. Also
  found: `CHANGELOG.md` has no `v1.0.0` entry, and `SUMMARY.md` was contradictory/malformed (fixed).
- **2026-10-30 — v1.0.0 readiness audit produced (`audits/audit_2026-10-30.md`), read-only.** Full read of
  `src/` (5 039 lines), tests, scripts, CI and the docs that describe them, plus every quality gate executed
  and a coverage run written to `/tmp` (no repo output). **45 findings: 0 Critical, 4 High, 21 Medium, 20 Low**
  (QA-01, DATA-01, SEC-01, UX-01 High; the rest is summarised in the "Code audit 2026-10-30" section above).
  **Nothing in the project was modified by the audit**; `MEMORY.md`/`SUMMARY.md` updated and a snapshot written.
- **2026-10-30 — documentation pass: every public claim was checked against the tree and the release, and seven
  files were wrong.** `README.md` and `SECURITY.md` still advertised **15/15** e2e; measured on `v0.6.15-beta`, the
  suite is **14/14** on Linux and **14/14** on each of `windows-latest` and `macos-latest` (`functional-flow.spec.ts`
  was deleted as redundant in QA-05). The README release section told contributors to push a tag and nothing else —
  the exact procedure that produced the `v0.6.13-beta` phantom update — so it now states the manual bump, the
  two-step push, and the asar extraction that proves the version. `docs/clavis-ci-cd-setup.md` said "Four jobs" and
  omitted `e2e-cross` (five jobs, **8 job instances** on a tag run). `BUILD_MANUAL.md` claimed the renderer was not
  typechecked (P2.24 closed 2026-10-04 — `tsconfig.test.json` covers `tests/**/*.tsx`, which pulls the components
  in). `CONTRIBUTING.md` asked for `51/51` tests and named `eslint.config.cjs`, which does not exist. `docs/user-guide.md`
  gave one content ceiling where there are two. And `docs/MILESTONES.md`, the document that is supposed to say what
  v1.0 needs, was still in Portuguese and still showing the `v0.4.0-beta` gate table — rewritten in English with
  evidence per row. **Governance closed:** the PR template moved from `.github/template/` to `.github/`, the only
  path GitHub discovers (P4.31). **Closed 2026-10-30:** P2.20, CI guard, BS-16 audited, artifacts verified, Flatpak dropped.
- **Released as `v0.6.15-beta` (2026-10-30): the small-defect sweep, with the version checked instead of assumed.**
  `package.json` and `package-lock.json` bumped together (`npm version 0.6.15-beta --no-git-tag-version` — the
  lockfile had been stale at `0.6.12-beta` since before `v0.6.13-beta`, which is exactly the drift this release
  line exists to stop). Local `npm run release` green: `clavis-0.6.15-beta-x64.AppImage` and
  `clavis_0.6.15~beta_amd64.deb`, and the asar's own `package.json` reads `0.6.15-beta`. **What the asar check
  cannot cover, stated so it is not assumed again:** Forge deletes `config.forge` from the copied `package.json`
  (`@electron-forge/core/dist/api/package.js:169-172`), so `config` is `{}` in every correct build — the five
  makers, the ad-hoc-sign plugin and `packagerConfig.icon` are verified in the **source** manifest. e2e **14/14**
  against the new AppImage. **Local gates:** lint 0 errors / 2 warnings · both typechecks 0 · **568/568** vitest
  across 57 files. **Published from `01d77cf` in two steps, on purpose:** `main` pushed alone first (run
  `41072433880`: `quality` + both `e2e` locales green, `build`/`release`/`e2e-cross` skipped), then the tag (run
  `41073098838`: **9 jobs green** — `quality`, both `e2e` locales, **both `e2e-cross` legs**, all three `build`
  targets and `release`). 6 assets, all named `0.6.15`: `.deb`, `.AppImage`, `.exe`, `.nupkg`, `.zip`, `.dmg`;
  `/releases/latest` = `v0.6.15-beta`, `prerelease: false`.
- **2026-10-28 — the small-defect sweep is closed (shipped in `v0.6.15-beta`).** Five handlers gained the `catch`
  they were missing (`HomeScreen` ×4, `PasswordModal` ×1) and the five un-awaited call sites now go
  through one `reportFailure()` helper; `ErrorBoundary` awaits `restartApp` and shows a translated
  message on both failure shapes (rejection and `WRITE_FAILED` value); the 13 decorative `CreditsModal`
  icons carry `aria-hidden`; `decrypt()` refuses an oversized ciphertext **before** the hex decode and
  `saveDrawer` reports it as `too_large` rather than a wrong password; `check-update` follows up to five
  https redirects and caps the body at 256 KiB; the UI now names **which** content cap refused a save
  (`CONTENT_TOO_LONG` vs `CONTENT_TOO_LARGE`); and four `DESIGN.md`/`docs` statements that had drifted
  were corrected. **Gates:** lint 0 errors / 2 warnings · both typechecks 0 · **568/568** vitest across
  **57** files. **The one branch deleted as dead:** `decrypt()`'s post-decode plaintext-size check —
  AES-GCM is a stream mode with the tag returned separately, so the plaintext equals the ciphertext in
  length and the new allocation-free guard always answers first.
- **Released as `v0.6.14-beta` (2026-10-27): the version matches the tag again.** `main` pushed alone (`59f85f5`, run
  `40546433406`: `quality` + both `e2e` locales green, `build`/`release`/`e2e-cross` skipped), then tagged (run
  `40547229677`: **9 jobs green** — `quality`, both `e2e` locales, **both `e2e-cross` legs**, all three `build` targets
  and `release`), 6 assets **all named `0.6.14`**, `/releases/latest` = `v0.6.14-beta`, `prerelease: false`. It fixes the
  label defect of `v0.6.13-beta` (assets were built as `0.6.12-beta`) and carries the three changes that never reached a
  binary: QA-03 (`vitest` excludes `tests/e2e`), UX-02 (`Loading...` through `t()`), the e2e teardown's 500 ms wait — plus
  the `macos-13` revert. **Local gates:** lint 0 errors / 2 warnings · both typechecks 0 · **549/549** vitest across 54
  files · `npm run release` OK · e2e **14/14** in both locales against the AppImage. **Docs reconciled:** `CHANGELOG` gained
  the two missing sections, `TODO` the two items that were already done (REL-01, SEC-04) and P3.31's real coverage.
- **Released as `v0.6.11-beta` (2026-10-23): the trap follows the DOM, and the counters follow the typing.** `main` pushed first (run `39966258941`: `quality` + both `e2e` legs green; `build`/`release`/`e2e-cross` skipped), then tagged (run `39967342471`: **9 jobs green** — `quality`, both `e2e` locales, **both `e2e-cross` legs**, all three `build` targets and `release`), 6 artefacts (`.deb` 99.7 MB · `.AppImage` 129.9 MB · `.dmg` 131.5 MB · `Setup.exe` 158.0 MB · `-full.nupkg` 157.1 MB · portable `.zip` 163.1 MB). `/releases/latest` answers `v0.6.11-beta`, `prerelease: false`. **It carries UX-01 and UX-07** and nothing else. **The first main push failed** because the release commit's `package.json` had `"config": {}` instead of the forge config, so `tests/forge-plugin-adhoc-sign.test.ts` and `tests/packaging-icon.test.ts` read `undefined.plugins`; the mechanism was not reproduced in isolation, and the fix was to restore the block verbatim (`fa7eede`) before tagging. Work `b91ee82` → release `be95123` → fix `fa7eede`. **Gates on the released tree:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **542/542** vitest across 52 files · `npm run release` OK (deb + AppImage; the asar reads `0.6.11-beta`) · e2e **15/15** against the AppImage in **both locales**. **Next: SEC-06.**
- **2026-10-23 — UX-07 closed: the capacity counters measure after the typing stops.** `countCodePoints` and a UTF-8 encode ran inside a `useMemo` keyed on `content` — two O(n) scans per character, on top of the controlled textarea's re-render. The metrics now update on a **200 ms debounce** with one timer, cleared on every change and on unmount; the initial values stay exact via the `useState` initializer, rapid edits collapse into one measurement, and `maxBytes` is formatted per render so a language change shows without an edit. The save path still enforces the exact byte cap in the main process. **3 new tests** in `tests/ViewDrawer.test.tsx` (still old at 199 ms / updated at 200 ms, one encode for three edits, unmount with a pending timer). Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **542/542** vitest across 52 files · `npm run build` OK · `npm run package` OK · e2e **15/15**. **Shipped in `v0.6.11-beta`.**
- **2026-10-23 — UX-01 closed: the focus trap recomputes the focusable list on every Tab.** `useFocusTrap` captured `querySelectorAll` once in the effect, so `CreateDrawerModal`'s duplicate-title swap left it wrapping against the unmounted form: Tab walked out of the dialog. **Owner decision: recompute inside the `keydown` handler** — no `MutationObserver`, because the keypress is the only consumer and a second source of truth for "what is on screen" is a liability. Selector extended to `[contenteditable="true"]`, `audio[controls]` and `video[controls]`; an `activeElement` not in the list (index `-1`) goes to the first control on Tab and the last on Shift+Tab. **New `tests/ux01-dynamic-focus-trap.test.tsx` (4 tests), real hook + real modal.** **Mutations, measured:** restoring the HEAD hook → **3 red / 1 green** (the middle-of-list test must stay green). Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **539/539** vitest across 52 files · `npm run build` OK · `npm run package` OK · e2e **15/15** against `out/clavis-linux-x64`. **Shipped in `v0.6.11-beta`.**
- **Released as `v0.6.10-beta` (2026-10-22): the caps, the locale and the export all have one owner.** `main` pushed alone (run `39800865181`: `quality` + both `e2e` legs green, `build`/`release`/`e2e-cross` skipped), then tagged (run `39802838899`: **9 jobs green** — `quality`, both `e2e` locales, **both `e2e-cross` legs**, all three `build` targets and `release`), 6 artefacts (`.deb` 99.7 MB · `.AppImage` 129.9 MB · `.dmg` 131.5 MB · `Setup.exe` 158.0 MB · `-full.nupkg` 157.1 MB · portable `.zip` 163.1 MB). `/releases/latest` answers `v0.6.10-beta`, `prerelease: false`. **It carries the three items closed the same day** (HYG-13b, HYG-23, HYG-24) plus the three corrected claims in `docs/DRAWER-CAPACITY.md`. Work `c7240e8` → release `fb8de49`. **Gates on the released tree:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **535/535** vitest across 51 files (green with `CI=true` and with `CI` unset) · `npm run release` OK (deb + AppImage; the asar's `package.json` reads `0.6.10-beta`) · e2e **15/15** against `out/clavis-linux-x64` **and** **15/15** against the AppImage, in both locales. **Next: UX-01.**
- **2026-10-22 — HYG-24 closed: the export's blob is revoked when the download ends, and the app says what actually happened.** The revoke used to run in the click's own task, which works only because Chromium resolves the blob URL during the click's default action — and the failure mode of getting that wrong is **silent**: measured, revoking before the click produces no file at all, the download item sits at 'progressing' forever, and the app still said "exported successfully". **Owner decision: revoke at the download's completion.** Only the main process can know when a download ends (a web page gets no download event, and the blob URL lives in the renderer's context), so `src/main/downloads.ts` observes `will-download`, waits for the item's **`done`** event (Electron's `updated` event never reports 'completed' for this download — measured) and pushes `{fileName, outcome}` to the renderer — the app's **first main→renderer channel**. The renderer revokes the blob then, and the "exported" toast now reflects the download's real outcome instead of the click's. A 30 s fallback releases the blob and reports the export unfinished, because a download can also never end. **The e2e now says what it saw** (the download's events) instead of only how long it waited. **Mutations, measured:** the synchronous revoke → 6 red · the main process never notifying → 2 red **and the e2e fails** · the observer calling `setSavePath` → 1 red. The renderer had **no test for the export at all** before this. Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **535/535** vitest across 51 files · `npm run build` OK · e2e **15/15** in **both locales**. **Shipped in `v0.6.10-beta` (2026-10-22).** **Next: UX-01.**
- **2026-10-22 — HYG-23 closed: the CI override that was never an override is gone, and the locale has one decision.** `detectLocale()` used to open with `if (process.env.CI) return 'en';` — added on 2026-09-12 to settle a `PasswordModal.test.tsx` failure on GitHub Actions, and dead code in every packaged build since (Vite rewrites `process.env` to `{}`, so the shipped bundle carried `{}.CI ? 'en' : …`). **Measured before the removal:** with the branch deleted the suite was **513/513 green both with `CI=true` and with `CI` unset** — nothing needed it. **Owner decision: delete** (the "accept it as test-only" option was not available where it stood — the branch lives in `src/`, so it was dead code in the app, and the only honest alternative — a real override read in the main process — would contradict ADR-009). **The guard is the deliverable, not the deletion:** `tests/i18n.test.ts` now proves the *rendered* language does not change when `CI` is set (the old test asserted this about `resolveLocale`, the pure function, which never had the branch — it was true of a function that could not have been wrong, and silent about `detectLocale()`, the one that did) and that the renderer's source holds **no** `process.env` read of any kind, scanned code-only so the note explaining the removal is not itself forbidden. **Restoring the branch → 2 red.** **Four other test files were stubbing `CI` to `undefined`** to neutralise it — removed; and four comments that described it as if it were there were corrected (`tests/e2e/launch.ts`, `tests/e2e/functional-flow.spec.ts`, `.github/workflows/release.yml`, `tests/ViewDrawer.test.tsx`). Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **517/517** vitest across 50 files · `npm run build` OK · e2e **15/15** in **both locales**. **Shipped in `v0.6.10-beta` (2026-10-22).** **Next: HYG-24.**
- **2026-10-22 — HYG-13b closed: the content caps have one owner, and the file cap has one at all.** The item was "the byte-cap boundaries are asserted only *relative to* the constant". **What was actually unguarded, measured:** the file ceiling (`MAX_DRAWER_FILE_SIZE = 20_004_096`) was **pinned nowhere** — the two copies of the number in the test tree were *uses*, not assertions, and the ipc-handlers mock would have kept serving the old one; **lowering it by 86 characters left the whole suite green, 499/499**. The two content ceilings were pinned, but by **three unrelated files**, none owning the family whole. And **nothing said the file cap is derived**: replacing the derivation in `store.ts` with a literal of the same number left the suite **516/516 green** — the house's "faithful re-inline" case, which only a wiring guard can see. **The fix:** `tests/limits.absolute.test.ts` (14 tests) — the four numbers in absolute terms, plus mock-based wiring guards (the file cap follows the byte cap, stays pinned by the absolute ceiling when the byte cap rises, and takes the envelope allowance from the source), plus the three copies retired. **Mutations, measured (7):** byte cap raised → 14 red · code-point cap split → 5 · file ceiling lowered 86 chars → 3 · file cap as a literal → 3 · envelope allowance 8 192 → 2 · clamp removed → 1 · doc stating a different capacity → 1. **Three stale claims in `docs/DRAWER-CAPACITY.md` corrected** while the doc was being guarded. Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **513/513** vitest across 50 files · `npm run build` OK · e2e **15/15** against `out/clavis-linux-x64`. **Shipped in `v0.6.10-beta` (2026-10-22).** **Next: HYG-23.**
- **Released as `v0.6.9-beta` (2026-10-21):** `main` pushed alone (run `39668087280`: `quality` + both `e2e` legs green, `build`/`release` skipped), then tagged (run `39668721144`: **8 jobs green** — `quality`, both `e2e` locales, **both `e2e-cross` legs**, all three `build` targets and `release`), 6 artefacts. `/releases/latest` answers `v0.6.9-beta`, `prerelease: false`. **This is the first release whose tag run executed the Windows and macOS legs** — both 15/15. **The published `.dmg` was checked against the previous one, not just built:** `v0.6.8-beta` has **no `Contents/_CodeSignature/CodeResources`** (electron-packager renamed the bundle and its helpers without re-sealing it; the executable kept Electron's own linker-signed ad-hoc signature, identifier `Electron`), while `v0.6.9-beta` carries a **complete seal** (45 entries, listing the renamed `clavis Helper (GPU).app` and friends) and the executable's signature says **`com.electron.clavis`**. That the signed bundle launches is not an argument — the macOS e2e leg ran that exact app.
- **Previous release — `v0.6.8-beta` (2026-10-20):** `main` pushed alone (run `39452501307`: `quality` + both `e2e` legs green, `build`/`release` skipped), then tagged (run `39453099582`: **7 jobs green**, 6 artifacts). `/releases/latest` answers `v0.6.8-beta`, `prerelease: false`. **The icon fix, verified on the published artefacts:** the published `clavis-win32-x64-0.6.8-beta.zip` carries the Clavis icon in `clavis.exe` (all nine PNG sizes, byte-for-byte), the Squirrel `Setup.exe` the same, and the published `clavis.dmg`'s `clavis.app/Contents/Resources/electron.icns` is byte-identical to `icons/clavis.icns` (md5 `4778df33…`). **Confirmed by the owner on Windows 11**, on the same machine where the defect was found: the published zip now shows the Clavis icon — the automated check proves it is embedded, the human confirms Windows renders it. Three changes went out together — **UX-08** (the unlock wait is cancellable and counted), **SEC-08 + UX-02** (the password policy accepts a passphrase, has one owner, and the meter's labels are translated) and **the app icon** (the Windows executable carried Electron's default icon, and so did the macOS `.app` and the window icon everywhere). **Next session: whatever comes after the release.** `CHANGELOG.md` carries both under **v0.6.8-beta**; `package.json` still says 0.6.7-beta, and the version bump belongs to the release commit.
  **Still open, in the order the sessions have been ranking them:** **SEC-06** (key zeroing on derive/decipher failure, já feito 2026-10-24) · REL-03 (catch, feito 2026-10-24) · **REL-04 (timer cleanup, feito 2026-10-25)** · **QA-05 feito 2026-10-25** · **QA-06** · **structural gap macOS (documentado e aceite 2026-10-25)** · the e2e teardown race.
  **Five things the next session should not redo:** the delay ladder has **one owner** (`getUnlockDelay` in `src/main/ipc-handlers.ts`), read by both the unlock path and the `GET_UNLOCK_DELAY` query through the injected seam `IpcDeps.getUnlockDelay`. A second copy of the ladder in the renderer would make the countdown lie.
  The password rule has **one owner** too (`src/shared/password-policy.ts`), read by the main process and by the renderer, with the three drift guards in `tests/password-policy.one-owner.test.ts` — and the app icon is a **layout** (`icons/clavis.png`, `icons/clavis.ico`, `icons/clavis.icns` side by side with the same basename), guarded by `tests/packaging-icon.test.ts`.
  **What UX-08 leaves behind, on purpose:** the main process still finishes the wait and the derivation after the user cancels (the result is discarded) — the owner's decision from 2026-10-19, and the cost is bounded and paid only by the user who chose to cancel.
- **2026-10-20 (the app icon) — the Windows executable carried Electron's default icon, and so did the macOS `.app` and the window icon everywhere.**
  **Found by the owner**, testing the published `clavis-win32-x64-0.6.7-beta.zip` on Windows 11: the Squirrel `Setup.exe` had the Clavis icon and `clavis.exe` did not. **Three bugs, one family, all silent.**
  **(1) The packaged executable.** `config.forge.packagerConfig.icon` was `icons/linux/512x512.png`, and electron-packager resolves the platform's format by **rewriting the extension in place** (`.png` → `.ico` on win32, `.png` → `.icns` on darwin, same directory) — the `.ico` and `.icns` siblings did not exist, so the icon was skipped. **The macOS `.app` had the same defect**, unnoticed because that build had never been run either. It failed **silently**: Forge hardcodes `quiet: true` on the packager options and electron-packager's `common.warning()` prints nothing under it, so "Could not find icon" never reached the build log, local or on CI.
  **(2) The window icon at runtime.** `path.join(__dirname, '..', 'icons', …)` resolved to `<app root>/dist/icons/…`, which no build produces — the icons sit at `<app root>/icons`, a **sibling** of `dist` — so one `..` too few, in development and in the packaged app alike. **Measured:** a PNG from inside the asar loads as 512×512; the same load from the wrong path is **empty**.
  **(3) The `maker-squirrel` `iconUrl`** is a **remote URL** the installer downloads at install time, so it had to move with the file or the released shortcut's icon would 404.
  **The fix is a layout, not a path** (owner decision): `icons/clavis.png`, `icons/clavis.ico` and `icons/clavis.icns` side by side with the same basename — which is what the extension rewrite needs — and the runtime path climbing two levels. The stale, unreferenced `icons/clavis.ico` at the top level was replaced by the real one.
  **Proved on the real executable, not asserted:** the Windows build cross-compiled here with Wine embeds **all nine PNG sizes** of the icon in `clavis.exe` (searched byte-for-byte — the `.ico` is PNG-based), and the **control build with the old configuration embeds none of them**.
  **The guard** is `tests/packaging-icon.test.ts` (owner decision): it calls the packager's **own** `normalizeIconExtension` — the code that decides — and asserts each platform's format resolves to a file that exists, that the trio keeps a common basename, that every maker's local icon exists, and that the runtime path climbs two levels. **Mutations, measured:** the old configuration → **3** red (win32, darwin, siblings; **linux stays green, which is why the bug was invisible on Linux**); the runtime path back to one level → **2**; one format of the trio missing → **4**.
  **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **478/478** vitest across 46 files · `npm run make` OK · e2e **14/14** against `out/clavis-linux-x64` **and** **14/14** against the AppImage, in **both locales**. `BUILD_MANUAL.md` gained the diagnosis, the byte-level check and the Wine requirement for a local Windows cross-build.
  **Open, for the owner:** the `maker-squirrel` `iconUrl` still points at `main` rather than at the release tag, so a released installer's shortcut icon is whatever `main` holds. Pinning it to `v{{version}}` would fix that, and the Forge config templates its strings — but it changes the release's asset semantics, so it is not a change to make silently.

- **2026-10-20 (SEC-08) — the password policy accepts a passphrase, the rule has one owner, and the drift guards it never had (this closes UX-02 too).**
  The create-time policy is now **two alternatives**: **≥ 20 characters of any mix**, or **≥ 12 with upper + lower + digit + symbol**. The **floor is 12, not 20** — a 19-character mixed password is accepted, and any wording that says the app "requires 20 characters" is false. The rule moved to **`src/shared/password-policy.ts`**, because the renderer held **three** copies of it (the gate's own regexes, the meter's own `pw.length < 12`, the meter's own scoring) while the main process owned a fourth, and the gate's copy **refused the long passphrases the main process accepts**.
  **The length is counted in code points**, not UTF-16 units: ten emoji are `s.length` 20, which under the carve-out would have been a twenty-character passphrase that is really ten characters. `countCodePoints()` was already in `src/shared/limits.ts` for exactly this. The meter's scoring left the component and is owned by the same module, so **`compliant ⇔ score ≥ 3`** is an invariant of one function, and the two lowest scores are exactly the states the app refuses.
  **UX-02 closes with it:** the meter's five labels were hardcoded Portuguese in an otherwise fully translated component; they are catalogue keys now, in **both** catalogues, and the pt-PT values avoid "senha" because the quarantine scan forbids it.
  **The drift guards** are new (`tests/password-policy.one-owner.test.ts`), in three layers, because no single one is enough: **behavioural** (the form accepts exactly what the policy accepts — catches a re-inline of the *old* rule), **structural** (the component's source holds no character-class regex and no length threshold, with a **count guard** so a scan that stops matching cannot pass vacuously — the only guard that catches a *faithful* re-inline of the new rule), and **wiring** (the schema consults the shared module).
  **The negative control the 2026-10-18 plan claimed for `describePasswordPolicy()` never existed** — the wording was compared live-to-live, so a sentence falling behind the code changed nothing. It exists now, and it is the only thing that goes red when the 20-character path is dropped from the wording.
  **Two claims of mine were wrong and are corrected:** `Aaaa1!aaaa` has 10 characters and does not satisfy the composition branch (the docs use `Passw0rd!!!1`), and the old rule's set is **not** a strict subset of the new one's — a password carrying an astral character (`A😀bcdefg1!x`) was accepted and is now refused. That one exception is pinned by a test; the policy is create-time only, so such a drawer still opens and still saves.
  **Mutations, measured:** ≥ 20 branch dropped → 9 red; 12+4 branch dropped → 40; a class dropped → 9; `s.length` instead of code points → 4; the wording loses the 20-path → 1 (before: none); the old rule re-inlined in the renderer → 6; the new rule re-inlined faithfully → **2, the structural guards only**; the meter scoring on its own → 4.
  **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **470/470** vitest across 45 files · `npm run make` OK (deb + AppImage) · e2e **14/14** against `out/clavis-linux-x64` **and** **14/14** against the AppImage, in **both locales**. **Not released:** nothing committed or tagged.

- **2026-10-20 (UX-08, renderer half) — the wait is cancellable and counted, and REL-02's shipped counter is now reachable instead of a safety net.**
  `src/renderer/components/PasswordModal.tsx` asks the main process how long the next attempt would wait **before** the submit goes out, and counts it down from a **deadline** (`Date.now() + delay`, recomputed on an interval, `Math.max(0, …)`, cleared when the attempt ends and on unmount). The **Cancel button stops being disabled** during the wait and **the focus moves to it** — the focus is the whole problem: the Escape listener lives on the modal container, and a keydown that starts on `<body>` travels upward and never reaches a descendant. The focus returns to the password input when the attempt ends, in an effect and not in the `finally` (a still-disabled input cannot be focused). The delay query is defensive: a missing bridge, a rejection or an answer that is not a finite positive number mean "no wait", never "do not unlock".
  **Proof, in three layers.** `tests/ux08-cancellable-unlock.test.tsx` (14 tests, real hooks — mocking `useFocusTrap`/`useModalKeyboard` would test a program that does not exist — real `HomeScreen` and real `PasswordModal`; only `unlockDrawer` and the delay answer are stubbed) covers the Cancel button staying enabled, the focus landing on it, a **real Escape press** closing the prompt, the delay being queried **before** the submit, the countdown counting down and never going negative, the countdown being cleared on success and on failure, and the counter dropping a cancelled attempt's result and its error. `tests/rel02-cancelled-unlock.test.tsx` now dismisses with a real Escape press on the focused element (it used to fire a keydown at the *disabled* input, which jsdom honours and a browser does not). `tests/e2e/rel02-cancelled-unlock.spec.ts` presses a **real Escape** against the packaged binary and its header says why the dismissal used to be synthetic.
  **Mutations, measured (4):** removing the focus move → **3** red; re-disabling the Cancel button → **6** red; removing the delay query → **5** red; removing the countdown clearing → **2** red. And in the **packaged** app: re-disabling the Cancel button makes the e2e fail with *"The focus was on `<BODY>` while the unlock was in flight"* — the measurement that started this — while the control stays green.
  **Gates (re-measured on the final tree):** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **440/440** vitest across 44 files · `npm run make` OK (deb + AppImage) · e2e **14/14** against `out/clavis-linux-x64` **and** **14/14** against the AppImage, in **both locales**, and the new spec **20/20** over 10 repeats with no flake. **Not released:** nothing is committed or tagged; the owner decides.
  **One correction the sub-agent's report got wrong:** the REL-02 unit test's dismissal was left as a `fireEvent.keyDown` on the *disabled* input — the header claimed a real user action while the code still dispatched on an element a browser would never focus. It now presses Escape on the **focused element**, and the REL-02 mutation was re-measured on that path: removing `unlockAttempt.current++` from `closeUnlockModal` turns **4** red and leaves the **2** controls green.
  **The trap worth knowing:** the modal now asks the main process a question before it submits, so **the submit lands a microtask or two after the click** — three existing tests read the call count in the same tick as the click and had to learn to wait (`await act(async () => {})`).
- **2026-10-20 (UX-08, main half) — the `GET_UNLOCK_DELAY` channel is tested, and the test that matters is the one that compares the channel's answer with the wait the handler actually served.**
  8 new tests in `tests/ipc-handlers.test.ts`, `describe('get-unlock-delay')`: the three tiers (1 s / 5 s / 30 s) armed against the **real** limiter through the unlock path; the **agreement** test (channel vs. the `delayMs` the handler logged and the time it parked on); the **one-owner** test (both readers call the injected seam — the only proof the ladder was not written twice); the invalid id (0, no throw, store untouched); and the channel agreeing with the unlock path that a `too_large` failure is not a guess.
  **Mutations, measured:** the unlock path bypassing the seam → **only** the one-owner test red; the channel hardcoded to `0` → **5** red; the channel hardcoded to `5000` → **5** red. Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **440/440** vitest across 44 files.
  **The trap worth knowing:** the limiter's state is module-private with **no reset hook**, shared by every test in the file — so each scenario needs its own drawer id, and the ids are the price.
- **Previous (2026-10-19, v0.6.7-beta released) — REL-02 shipped, and the measurement behind it says the interface cannot reach the state it protects against.**
  `main` pushed alone first (run `39303981628`: `quality` + both `e2e` legs green, `build`/`release` skipped), then tagged
  `v0.6.7-beta` (run `39304464489`: **7 jobs green**, 6 artifacts). `/releases/latest` answers `v0.6.7-beta`, `prerelease: false`.
  The fix is the attempt counter in `src/renderer/pages/HomeScreen.tsx`: the cancel side invalidates the attempt and the stale
  result is dropped, on the success path and on all three failure paths. 6 unit tests, 2 e2e tests against the packaged binary.
  **The finding that matters more than the fix:** the audit's premise was wrong. While the unlock runs the password input is
  `disabled`, the focus moves to `<body>`, and the Escape listener is on the modal **container** — so a real keypress cannot
  dismiss the prompt, and no user can reach the state REL-02 is about. Measured in the packaged app: `{"activeTag":"BODY",
  "inputDisabled":true,"focusInsideModal":false}`, and an Escape press left the dialog on screen. **So the fix ships as a safety
  net, and the real consequence is filed as UX-08:** under the rate limiter (3 → 1 s, 5 → 5 s, 10 → 30 s, per drawer) the prompt
  is frozen for up to 30 s with no way out. **How likely, measured:** the 30 s tier needs 10 consecutive wrong passwords on the
  same drawer — a path that already costs ~37 s of the user's own time — and the user who actually suffers is the one who
  *knows* the password and just failed 10 times for another reason (caps lock, layout, autofill). Rare, but expensive when it
  happens; the common tiers (1 s at 3 attempts, 5 s at 5) are tolerable. **Owner decision:** ship REL-02 as the safety net, open
  UX-08 with the analysis, decide the countdown and the cancellable wait separately.
- **Previous (2026-10-19, v0.6.6-beta released) — SEC-09 shipped: the app takes a single-instance lock.**
  `main` pushed alone first (run `39292417218` — **it failed**, see below), then the fix (`9a4f4ab`, run `39293681716`:
  `quality` + both `e2e` legs green, `build`/`release` skipped), then tagged `v0.6.6-beta` (run `39294150563`: **7 jobs
  green**, 6 artifacts). `/releases/latest` answers `v0.6.6-beta`, `prerelease: false`. The only annotations left are the
  two pre-existing lint warnings and GitHub's `ubuntu-latest` → Ubuntu 26 migration notice.
  **The failed run was worth having.** The two new e2e tests died of `SIGTRAP` before ever reaching the lock: the spawned
  second instance was not launched the way Playwright launches the first one, so on the CI runner (whose AppArmor policy
  refuses unprivileged user namespaces) Chromium insisted on the SUID sandbox, found `chrome-sandbox` owned by the runner
  user with mode 755 instead of 4755, and aborted. **The lock was never the problem, and the ten pre-existing e2e tests
  passed** — that asymmetry is what identified it as the new test's problem. Reproduced locally with `unshare --user`
  before changing anything, then fixed by passing `--no-sandbox`, exactly where Playwright puts it. **A suite that only ever
  runs where it was developed is a suite that has not been tested.**
- **Previous (2026-10-19) — SEC-09 is coded and proven end to end; it needs a release.**
  The single-instance lock is requested at module scope in `src/main/index.ts` (before `app.whenReady()`, so the loser never
  creates a window, never registers the IPC handlers and never touches the store), the decision lives in
  `src/main/single-instance.ts`, and there are two proof layers: 9 unit tests (`tests/single-instance.test.ts`) and 2
  end-to-end tests (`tests/e2e/single-instance.spec.ts`) against the **packaged** artifact.
  **The e2e proof is the interesting part.** The second instance is a plain `child_process.spawn` — Playwright's
  `_electron.launch` cannot be used, because it waits for a window and the whole point of the refusal is that there is none.
  It must share the first instance's `--user-data-dir`, because that is where Chromium's `SingletonLock` lives, and it must
  exit **0** by itself while the primary keeps answering. The second test is the negative control: the same spawn on a
  private profile must **not** exit, which is what stops the first test from passing for a broken spawn or a crash.
  **Four mutations, all measured** (the artifact was repackaged for each — `npm run build:main` alone is invisible to the
  e2e suite, the code lives in the asar): removing the lock call and removing `app.quit()` from the losing branch each break
  the first test on a 30s timeout; making the loser still reach `whenReady()` breaks it on the startup-line count; and **a lock
  taken on a machine-wide path instead of the profile's leaves the first test GREEN and breaks only the control** — the
  control is not redundant.
  **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **409/409** vitest across 42 files · e2e **12/12**
  against `out/clavis-linux-x64` (10 existing + 2 new) and **20/20** for the new spec over 10 repeats, no flake.
  **Not verified:** the Windows/macOS lock semantics (the lock is Chromium's `ProcessSingleton`, which differs per platform).
  **The AppImage was built afterwards and is now the artifact that was measured:** `npm run make` → `clavis-0.6.6-beta-x64.AppImage`
  (136 MB), e2e **12/12** in both locales against it, and the asar inside carries the lock with the package whitelist still
  holding (`/dist`, `/icons`, `/node_modules`, `/package.json` only). The AppImage is not a cosmetic variant: it takes a
  different spawn shape — its own path must also be `argv[1]` — so it exercises a path the packager output never touches.
- **Previous (2026-10-19, v0.6.5-beta released) — SEC-05/SEC-07 shipped, and CI runs on the Node 24 action runtime.**
  `main` pushed alone first (run `39256677933`: `quality` + both `e2e` legs green, `build`/`release`
  skipped), then tagged (run `39257105778`: **7 jobs green**, 6 artifacts). `/releases/latest`
  answers `v0.6.5-beta`, `prerelease: false`. The Node 20 deprecation annotation is gone; the only
  annotations left are the two pre-existing lint warnings and GitHub's `ubuntu-latest` → Ubuntu 26
  migration notice. Action bumps: `checkout@v5`, `setup-node@v5`, `upload-artifact@v6`,
  `download-artifact@v7`, `action-gh-release@v3`; CI `node-version` 22→24.
- **Previous (2026-10-19, SEC-05/SEC-07) — metadata is validated at import, list and unlock, and corrupt metadata no longer counts as a password guess.** `EncryptedDrawerSchema` now enforces the crypto field widths (`salt`/`iv`/`authTag` = 32 hex chars, `encryptedData` even-length hex, empty allowed) and bounds `iconData` to a JSON array of ≤64 strings; `keyDerivation.algorithm` became optional so legacy drawers still validate. `listDrawers()` skips invalid files and files whose internal id disagrees with the filename; `unlockDrawer()` returns the new `corrupt_metadata` (`INVALID_JSON`, never rate-limited) before touching any crypto field. `decrypt()` now zeroes the derived key when `createDecipheriv`/`setAuthTag` throw. `importDrawerRaw()` keeps returning false for malformed metadata and now accepts an empty ciphertext, which is what an empty drawer actually stores.
  **Tests:** new `tests/sec05-sec07-metadata.test.ts` (12 tests: 2-byte IV, odd-length ciphertext, uppercase/empty acceptance, object title, 1M-entry iconData, filename/id mismatch, corrupt metadata reasons) and 2 IPC tests (INVALID_JSON mapping; 8 corrupt attempts never park on a limiter timer). One existing store fixture was moved from invalid placeholders (`'s'`, `'i'`, `'a'`, `'e'`) to valid hex so it still tests KDF bounds instead of schema rejection.
  **Gates:** lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **400/400** vitest across 41 files · `build` OK · e2e **10/10** against the packaged build (`npm run package` → `out/clavis-linux-x64`).
- **Previous (2026-10-19, release) — v0.6.4-beta: SEC-01 was only half-fixed, and writing the
  test that was supposed to prove it is what exposed that. HYG-21 sub-items 1, 2 and 4 closed too.**
  **The recorded backend was written and never read.** `store.ts` put `keyDerivation.algorithm` in
  every drawer; `decrypt()` chose a backend from runtime availability instead. Measured, not
  inferred: a hand-built scrypt drawer with the correct password returned `{ ok: false, reason:
  'wrong_password' }` on an argon2 build. Owner decision: honour the stored backend. `KDFParams`
  gained `algorithm`, `deriveKey()` uses it and throws `KdfBackendUnavailableError` when `argon2id`
  is requested but absent, `store.ts` forwards it on unlock and re-encrypts with it on save (and
  rewrites the label), and scrypt now gets an explicit `maxmem`. New `ErrorCode.KDF_UNAVAILABLE`
  (pt/en) so a correct password is never reported as wrong.
  **The scrypt fallback had a second defect:** `2^18 KiB` maps to `N = 2^16`, needing 64 MiB against
  Node's 32 MiB default `maxmem`, so a build without argon2 could not create a drawer at all.
  **The lesson, ninth time: a green mutation is not a control.** The first cross-backend fixture
  built the scrypt drawer with `encrypt()`; mutating `deriveKey` to ignore `algorithm` left the file
  **5/5 green**, because both sides then used the same wrong KDF and agreed with each other. Rebuilt
  with `crypto.scrypt` directly and a reference-key equality check, the mutation fails **3** tests.
  Also measured: `vi.mock('argon2')` does **not** intercept the `require('argon2')` in
  `encryption.ts`, so the absent-backend path is covered through the typed error and the
  `KDF_UNAVAILABLE` mapping rather than by simulating absence.
  **Gates:** lint 0 errors / 2 pre-existing warnings, both typechecks 0, **386/386** across 40 files,
  build OK, e2e **10/10** in both locales against the locally built AppImage.
  **Released.** `main` pushed alone first (run `39239211155` — `quality` + both `e2e` legs green,
  `build`/`release` skipped), then the tag (run `39239619463` — **7 jobs green**, 6 artifacts).
  `v0.6.4-beta` carries the `Latest` badge, `prerelease: false`, and `/releases/latest` answers it.
  The artifact was checked before tagging: the asar contains the fix's symbols and still only
  `dist/`, `icons/`, `node_modules/`, `package.json`.

- **Previous focus (2026-10-18, release) — v0.6.3-beta: `beta` stops being a prerelease, and the
  shipped app stops containing the project directory. HYG-25 closed too.**
  **The user's report was the whole brief, and it was exactly right.** "A última foi a v0.5.1-beta"
  was not a memory lapse: `/releases/latest` really did still answer `v0.5.1-beta`, because
  `v0.6.0-beta`, `v0.6.1-beta` and `v0.6.2-beta` had all been published as **pre-releases** — and the
  app's update check reads that endpoint. Three releases existed; none was "latest"; every user was
  told they were current. Owner decision: `beta` is a normal release now, `alpha`/`pre` stay
  pre-releases. The workflow carries a comment saying why, because the flag is derived from the tag
  name and that derivation is invisible from the release page.
  **HYG-25 came out of doing what was asked, not out of planning.** Creating the local AppImage to
  test meant extracting `app.asar` to confirm the HYG-22 fixes were in the binary — they were, and
  so was everything else: the source, the tests, and a **119 MB `repo/`** from a local
  `flatpak-make`, 74% of the asar, plus 7.3 MB of gitignored internal notes in a public binary. The
  fix is a single-whitelist `ignore` regex, so a new project directory cannot silently ship.
  **The first attempt at that fix did nothing at all** — `@electron/packager` has no `files` option
  and `ignore` entries must be bare regex sources — and finding that out required repackaging and
  inspecting, not reading the docs.
  **Gates:** lint 0 errors / 2 pre-existing warnings, both typechecks 0, **379/379** across 40 files,
  e2e 10/10 in both locales against the repackaged app and the AppImage.
  **Released.** `main` pushed alone first (run `39156850554` — `quality` + both `e2e` legs green,
  `build`/`release` skipped), then the tag (run `39157060048` — **7 jobs green**, 6 artifacts).
  The release page is the proof that mattered: **`v0.6.3-beta` carries the `Latest` badge,
  `prerelease: false`, and `/releases/latest` answers it** — where it answered `v0.5.1-beta` before.
  That endpoint is the app's entire input for "is there a new version", so this is the part a user
  can see.

- **Previous focus (2026-10-18, end of day) — HYG-22 closed: one password policy, no message sniffing
  anywhere, and an `atomicWrite` that never unlinks the live drawer. Two sub-agents in parallel with
  explicit file boundaries, because both owned one region of `src/main/store.ts`.**
  **The design was forced by a fact, not a preference: `CHANNELS` has no change-password member.** A save
  can therefore only re-use a password that already opens the drawer, so the strong policy is a
  **create-time** rule and `SaveDrawerSchema` had to keep sanity bounds. Putting it on save re-opens
  SEC-02. A regression test writes a hand-made legacy 8-character `.clavis` and saves it, because the
  reason is otherwise invisible to the next reader.
  **A weak password now reaches the renderer as `ErrorCode.PASSWORD_TOO_SHORT`.** Before this it fell
  through to the generic `VALIDATION_ERROR`, because the only thing that recognised it was a substring
  match against a message thrown by the store. Two more sniffs of the same kind were standing in the
  import handler — and the store re-threw those errors **by type** with the comment "Propagate to
  ipc-handlers for explicit message", so the type was provided and ignored. `grep e.message.includes
  src/main` is now empty, which is an invariant worth keeping rather than a coincidence.
  **The sub-agent found a corruption bug in the function I was fixing:** the staging filename was
  `Date.now()`, so two writes in one millisecond shared a temp file and could rename a half-written file
  over the good one. Now `crypto.randomUUID()`.
  **The project's lesson arrived an eighth time, to me.** A test I wrote for that collision — two
  concurrent `saveDrawer` calls with the clock frozen — **passed with the bug present**. Two argon2id
  derivations ahead of the write take ~300ms each and finish far enough apart that the write/rename
  sections never interleave, and sequential writes cannot collide even with a shared name. It is
  rewritten to observe the staging paths instead of racing them, and now fails with `expected 1 to be 2`
  when `Date.now()` goes back. **A test that passes for a timing reason is a test that cannot fail.**
  **My own change broke two tests before I noticed**, which is the other half of the lesson: converting
  the import sniffs to `instanceof` made the `vi.mock` factory in `tests/ipc-handlers.test.ts` incomplete,
  and `instanceof undefined` throws inside the catch block. Fixed by spreading the real module in the
  mock, which also makes the assertion non-tautological — a mock defining its own error classes would
  have the handler and the test comparing the same fake against itself.
  Gates: lint 0 errors / 2 pre-existing warnings, both typechecks 0, **379/379** across 40 files (was
  348/39), e2e **10/10** under `LANGUAGE=en` and **10/10** under `LANGUAGE=pt`, both against a freshly
  built package. Negative controls re-run by me rather than taken on the sub-agents' word: schema relaxed
  to `.min(8)` → **8 failures**; import sniffs restored → **2 failures**; `Date.now()` staging name →
  **1 failure**.
  **Not committed and not released** — `CHANGELOG.md` has no v0.6.3-beta section yet, and this is the
  first round in a while that changes shipped behaviour rather than tests.

- **Previous focus (2026-10-18) — HYG-20 + HYG-11 closed: the e2e suite runs, and it is a gate.
  Owner decisions: point the stale spec at the packaged build rather than resurrect a source launch;
  delete the phantom Ctrl+N test rather than implement the shortcut.**
  **HYG-20's cause was not the stale selectors.** `electron.launch({ args: ['.'] })` cannot render the
  app at all — `main/index.ts:41` does `loadURL('http://localhost:3000')` when unpackaged, and no npm
  script starts that server. Measured first: `Cannot GET /`, title "Error", zero `#root`. All ten tests
  died at their first locator; three of them also asserted behaviour that does not exist (`Ctrl+N`), or
  asserted nothing at all (three "import" tests that only checked the word "Clavis" was on screen).
  **The file nobody suspected was the dangerous one:** `appimage-validation.spec.ts` had no
  `--user-data-dir` and was reading the developer's real drawers while reported as green. Isolation is
  now asserted in `launch.ts`, negative-controlled by removing the switch.
  **A hostile review of the finished work caught more than the green run did — including two of my own
  comments being false.** `UI.back` was unanchored and in pt-PT matched the save button too ("Guardar e
  voltar" also ends in "voltar"), masked by `.first()`; the "Escape cancels the delete" test asserted
  `getByRole('list')` on a screen with no list, so it passed on a blank window; the focus-trap test
  passed whether or not `useFocusTrap` existed, because the modal focuses Cancel from its own effect —
  it now Tabs past the last button first. My claims about a single-instance lock and about
  `artifact.ts`'s preference order were both wrong and are corrected.
  **The `language: [en, pt]` matrix found a real bug on its first run:** 4 tests asserted
  `getByRole('list')` where `HomeScreen` renders the empty-state call to action instead. All 10 had
  passed in English. **A control at the product level, not just on the tests:** deleting the Ctrl+S
  branch from `ViewDrawer.tsx`, rebuilding and repackaging turned that test red; restoring it turned it
  green. Gates: lint 0 errors / 2 pre-existing warnings, both typechecks 0, **348/348**, e2e **10/10**
  against the AppImage, and 10/10 against the packaged build in each of `LANGUAGE=en` and `LANGUAGE=pt`.
  New: HYG-23 (the `process.env.CI` branch is dead in packaged builds), HYG-24 (the export blob's
  synchronous revoke), and a note that e2e is Linux-only by choice. **Released as `v0.6.2-beta`**
  (tag on `bdff981`), and the new gate was **proved on Actions in the order the discipline requires**:
  push of `main` alone first, run `39148169911` — `quality` + `e2e (en)` + `e2e (pt)` green,
  `build`/`release` **skipped**; only then the tag, run `39148385652` — **7 jobs green**,
  6 artifacts, `prerelease: true`. The job log shows the intended ordering rather than asserting it:
  `Package binaries` → `End-to-end tests against the packaged AppImage` → `Upload artifacts`, so the
  released binary is the one the flow test drove. **Both locale legs passed on their first execution**,
  which the local runs predicted — and the pt leg's local failure had already been fixed before the
  matrix went in.

- **Previous focus (2026-10-18) — test-suite audit after the v0.6.0-beta "CI fixes". The suite was green
  partly because it had been made so; the three skips are now real tests again (`348/348`, zero skipped).**
  **e2e was never in CI at all** — `git log --all -S "playwright" -- .github/` is empty — so the four
  commits skipping tests *"to prevent CI breakage"* prevented a local `npm test` failure, not a CI one.
  **The skipped tests hid a vacuous guard, proven by mutation:** `ViewDrawer.tsx:172` `bytePct >= 1` → `>= 0`
  (red at-limit line on every keystroke) passed **`25/25`**, because the live negative guards matched a
  `/^Limit: …/` prefix the 0.6.0 copy reword had deleted. Both ViewDrawer tests now interpolate
  `label.at_limit` from `translations[locale]` instead of hardcoding English copy; the same mutation now
  fails 2 tests. `functional-flow.spec.ts` rewritten onto `_electron.launch` (it had `page.goto` against
  an origin nothing serves, a hardcoded home-directory artifact path, and `require()` in ESM) — passes
  11.8s and catches an unsaved edit on reopen.
  **Verified no security regression was hidden:** SEC-02 and SEC-04 are correct, checked empirically by
  driving the compiled `dist/main`. The code is safer than the suite certifies.
  **Newly open, and deliberately not skipped:** HYG-20 (`clavis.spec.ts`'s 10 tests have never run, are
  stale, and point `args: ['.']` at the real user profile), HYG-21 (four assertion sets that no longer
  assert), HYG-22 (SEC-03's single policy module and the removal of the `e.message` sniff, both never
  done), HYG-13b (byte-cap boundaries asserted only relative to the constant). HYG-11 is partly closed —
  e2e is runnable, but nothing gates it yet.
  Gates: lint 0 errors / 2 pre-existing warnings, both typechecks clean, `348/348`, e2e `13 in 3 files`.

- **Previous focus (2026-10-17, session end) — `v0.5.1-beta` published. `321/321`, lint 0, AppImage validated.** Closed: HYG-7/8/13, password policy (≥12 mixed), i18n UI PT fix, `prerelease:` workflow.
  then tagged — `build`/`release` only run on a tag, so tagging over red CI would publish binaries from
  unproven code. Release live with 6 artifacts across Linux/Windows/macOS, all four jobs green.
  **HYG-9:** the `message.includes('maximum')` sniff in `ipc-handlers` was dead (Zod always tags `.max()`
  with `too_big`) and actively harmful — any validation message containing that word became
  `CONTENT_TOO_LARGE`. Removed, and with the `(iss: any)` cast went **lint 0 errors / 0 warnings**, the
  first time. I had written "maximum" into the schema message on purpose today to satisfy that sniff.
  **HYG-16:** `--user-data-dir` did not isolate anything — `store.ts` hardcoded `OLD_DATA_DIR` from
  `os.homedir()`, so a "clean" profile came up with **10 of the user's real drawers**. Fixed, and verified
  both ways against a rebuilt AppImage: 0 drawers with the override, migration still runs without it, real
  profile untouched (14 drawers, 0 created).
  **HYG-16 then exposed HYG-17:** the Zod branch of the save handler had **no coverage at all**, because
  its message is byte-identical to the `SaveFailureReason` map's and the existing test only touched the
  latter. Mutating `too_big` to a wrong string left all 56 tests green. Both branches are now asserted to
  classify differently. Also HYG-18 (`package-lock.json` two releases behind) and HYG-19 (`CHANGELOG`
  never dated the v0.5.0-beta release).
  **Left open deliberately, and named in the CHANGELOG rather than implied:** HYG-7 (two mutations no
  test can catch — detaching a ceiling to a literal of the same value), HYG-8 (`[...value].length` allocs
  ~10 M elements at the worst case, unmeasured), HYG-11 (`tests/e2e` in no gate), HYG-12 (`clavis.spec.ts`
  launches `args: ['.']` against a hardcoded `:3000`), HYG-13 (byte-cap boundaries asserted only relative
  to the constant), HYG-14 (no rescue path — a product decision, not a bug), and one thing found while
  publishing: **releases are not marked prerelease**, so `pre: false` on every beta and `check-update`
  treats a beta as the latest stable. Not a regression — the workflow never passed `prerelease:`.
  **[corrected 2026-10-18 — this was already wrong. `release.yml:143` computes `prerelease:` from the tag
  name (`contains(ref_name, 'beta')`), restored by `28f1928` whose subject literally reads "prerelease
  flag". `v0.6.1-beta` published with `isPrerelease: true`, confirmed via `gh release view`. This note
  sat "open" for a day because it was never re-read against the file.]**

- **Previous (2026-10-16) — the P3.31 testing sweep and a 7-step defect sweep, both landed on `main` with no release.**
  `184 -> 277` tests across 20 files, every new test negative-controlled; `lint`, `typecheck` and `typecheck:test` all 0.
  New test files: `useModalKeyboard` (9), `DeleteConfirmModal` (15), `ErrorBoundary` (11), `preload` (41).
  `P3.30` closed by making `README.md` + `SECURITY.md` honest about file permissions, including the fact that
  **exported `.clavis` files get none of the `0o600`** because a Chromium `<a download>` writes them.
  `PLANO-DEFECTOS-2026-10-15.md` then landed A1 (ErrorBoundary focus), A2 (the `onConfirm: () => void` type lie),
  A3 (`danger.svg` `aria-hidden`), A4 (`check-update` could hang forever), B1 (Zod-parse the payload), B2
  (3 untested IPC channels), C1 (delete the dead `onEnter` branch), C2 (the P3.27 leftover), D1 (`DESIGN.md` drift).
  **The lesson, and it is new: a hostile review of the PLAN caught more than the tests did.** Three claims were
  wrong, each killed by a measurement. `componentDidUpdate` never fires on an initial-mount throw, so A1's
  test would have stayed red *with* the fix and its negative control was impossible to perform. Adding
  `aria-hidden` would have blinded the very test named as A3's guard. And a gate was quoted as "exits 0" for a
  **brand checker that does not exist** -- no `brand/`, no `ABOUT.md`, no `.py` file in the repo at all.
  **A gate that has never been run is worse than no gate, because it looks like evidence.**
  **A new toolchain fact worth carrying:** `npm run typecheck` inspects **zero** files under `src/renderer`
  (`tsconfig.json` excludes it), so `typecheck:test` is the gate that actually covers renderer work.
- **Previous (2026-10-13) — BR-18 closed: the GitHub mark ships the variant that matches its surface.** Both 1.4.11
  failures are gone — chip **2.70:1 → 20.60:1** on its real `#fffdf3` surface, update button **1.20:1 → 3.30:1** —
  measured by sampling pixels in a locally built AppImage, and the Known-gaps row is deleted rather than amended,
  because that table is specified as live gaps only. `github.svg` is orphaned and **archived** (BR-8g). `173/173` tests (was 171), green under `CI=true`, both typechecks and lint clean, brand
  checker exits 0.
  **The negative control contradicted the plan, and that is the lesson of the session.** The brief required asserting the
  rendered path `d` against the asset on disk *because* that pins which mark is where. It does not: the two variants carry
  **identical path data** and differ only in the baked fill, so a swapped pair leaves every `d` assertion green — confirmed
  by running the swap, which failed the fill test and passed the geometry one. Geometry still earns its place (it catches
  a return to the old blue badge), but colour placement is pinned by the resolved fill alone. The test now states that
  limitation in a comment instead of implying more than it checks. **A control that contradicts the brief is worth more
  than one that confirms it — this is the first time that sentence has applied to a test's own design.**
  **The brand checker caught its fourth class of trap: it pins line numbers.** `brand/ABOUT.md` §6 fixes the ETH and SOL
  address lines in `CreditsModal.tsx`, so a second import shifts all six and the gate goes red while lint, typecheck and
  CI stay green. Re-synced the way BR-11 did — two proper import lines, §6 and the checker's `INVENTORY` both moved to
  233, 234, 238, 239, 247, 251, and `ABOUT.md` §10 and §7.1 now record the rule.
  **The untracked-asset trap bit again, and it is why the two new SVGs are committed with the change.** They existed
  on disk and the local build was green, while a fresh `actions/checkout` would not have had them at all — a release
  cut would have failed on an unresolved import with nothing locally to warn of it.
- **Current focus (2026-10-12) — the Credits/About screen aligned with the Bandua Studio brand rules, and the alignment was only real because it was measured in the packaged AppImage.** Four of the eight elements `brand/ABOUT.md` §3.1 requires were missing (app name, version, licence, studio identity), plus Patreon. All closed — see **BR-1…BR-14** above, plus the layout rework in **BR-8b/BR-8e/BR-8f** and the studio profiles in **BR-15…BR-19**. `171/171` tests (was 152), green under `CI=true`, both typechecks and lint clean.
  **The rule that governs all of it: an app's palette is the app's own.** The studio contributes the mark, the line and the links — never a colour. Now `ABOUT.md` §3.7 and an enforced check, because it is also the only defensible reading of `BRAND.md` §5: Moss fails 4.5:1 on Mist and Teal on Deep fails even 3:1, and those numbers only hold on a 4-swatch brandboard.
  **Fourth time the same lesson: a green suite is not evidence — and this time the suite was what hid a regression I introduced.** All 26 `CreditsModal` tests passed while the support row overflowed its panel (455 vs 433). Found by driving the real AppImage with Playwright on `DISPLAY=:0`, fixed with `flex-wrap`.
  **A naive implementation of the version change was wrong and the suite caught it:** a second `useEffect` calls `getAppVersion` twice, and the existing `toHaveBeenCalledTimes(1)` failed immediately. The fix is one effect with `Promise.allSettled`, so neither request can cancel the other. One existing assertion changed on purpose — it asserted `getAppVersion` was *not* called when the update check rejects, which was true only because the two calls were sequential.
  **Two traps:** the simple-icons Patreon SVG carries `role="img"` + `<title>`, which next to the link text makes the accessible name "Patreon Patreon"; and `settle()` in the test file was one microtask deep, which stopped being enough once `allSettled` added a tick — one full-suite run failed right after a bulk file restore, was not reproducible in 13 subsequent full runs, and rather than dismiss it the timing assumption was removed.
  **A mistake of mine:** `git checkout scripts/check-about-references.py`, to undo a temporary mutation, discarded the session's work on that file. **Undo a mutation with a file copy, never with `git checkout` on a file you have been editing.**
  **Still open:** P3.22 (`ErrorBoundary` `role="alert"`) · P3.23 (`SkeletonLoader` `aria-hidden`) · P3.29 (`useCallback`) · P3.30 (`POSIX` docs) · P3.31 (`main/index` + `preload` tests) · `BR-14` (deliberately: EPUBShelf + ValidadorPT About screens). Housekeeping: o `private vulnerability reporting` precisa de confirmação (`gh api`) — se desativado, `SECURITY.md` documenta um fallback.

- **Done**: All 23 audit-2026-08-30 findings fixed, full drawer flow (+ import UI), security hardening, store extraction. **v0.1.9.1-alpha** (2026-09-08): preload fix + CI artifact fix — preload runtime fix (inlined CHANNELS constants to fix `module not found: ../../shared/channels.js`), CI workflow artifact name fix (include version in artifact name `clavis-${os}-${tag}`). **v0.1.8-alpha** (2026-09-07): Phase 2 P0 a11y + ErrorBoundary fix — 3 P0 a11y blockers (focus indicator, drawer rows as buttons, credits modal focus trap) + 10 P1 quick wins + **Preload runtime fix** (inlined CHANNELS constants to fix `module not found: ../../shared/channels.js`). **ErrorBoundary.restartApp** end-to-end. **v0.1.7-alpha** (2026-09-07): IPC-layer hardening — B2 symlink rejection + strip `details: e`, B3 decrypt size cap 10 MB, B5 `CHANNELS` const (kills drift risk), doc sweep. **v0.1.6-alpha** (2026-09-04): P0 UX (toast system, focus traps, skeleton loaders, password visibility toggle, strength meter in CreateDrawerModal only). **v0.1.4-alpha** (2026-09-03): DeleteConfirmModal + `danger.svg`. **v0.1.3-alpha** (2026-09-03): first CI-built green run `33781273256`. **v0.1.2-alpha** baseline: import drawer button. **v0.1.1-alpha**: fixed `argon2` Win32 `PE32+` via `afterPack` + `scrypt` fallback, save/delete `Result` mismatch, Windows `confirm()` focus steal.
- [x] **Tested**: Encryption round-trip, wrong-password rejection, drawer CRUD, path-traversal rejection, import drawer flow, HomeScreen rendering, all build targets, ASAR content, AppImage runtime, Windows `PE32+` verified, save/delete `Result` flow, Windows modal focus after delete, CI-built `v0.1.3-alpha` (AppImage Linux + ZIP Windows 11), CI-built `v0.1.4-alpha` (AppImage delete-confirm UI), **v0.1.7-alpha (54/54 tests)** — symlink rejection, decrypt size cap, CHANNELS const, all 8 IPC handlers, **v0.1.8-alpha (58/58 tests)** — a11y fixes, preload fix, ErrorBoundary restartApp, **duplicate-title warning (86/86 tests)** — `CreateDrawerModal.test.tsx` 7/7, mutation-checked (fails 4/7 when detection is stubbed), **visually confirmed by the user in the local AppImage `0.4.2-beta` (250M)**: creating a drawer named "Notas" and submitting that same name again shows the inline confirm step
- [x] **Audit 2026-09-01**: 14 recommendations validated by 4 specialized sub-agents; consolidated into 4-phase roadmap (Phase 0-3, ~35h total; MVP target 18.75h)
- [x] **Audit 2026-09-07 (appsec)**: IPC layer review after P1.3 extraction — refactor regressions all PASS (A1-A7); 2 P2 soft-blocking (B2 symlink, B3 decrypt size) fixed in v0.1.7-alpha; 1 P3 hygiene (B5 CHANNELS const) bundled. `audits/audit_2026-09-07-appsec.md`.
- [x] **Code review 2026-09-07**: P1.2 + P1.3 confirmed correct, byte-identical extraction, no behavioral drift. Verdict WITH-MINOR-FIXES — all fixes bundled in v0.1.7-alpha. `audits/review_2026-09-07-code.md`.
- [x] **A11y audit 2026-09-07**: 3 P0 blockers fixed, 10 P1 quick wins, preload fix. `audits/audit_2026-09-07-a11y.md`.
- **Cor do coração (2026-10-06, commit `e919761`) — o owner reviu e rejeitou o "segue o contexto".** O passe de design tinha tornado o coração controlável via `currentColor` e depois usado esse controlo para o deixar=background-dependente (vermelho no tile, âmbar no apoio, cinzento no rodapé, cinzento no HomeScreen). O owner viu e disse que o vermelho era mais chamativo e que não sabia qual era esteticamente melhor — **tinha razão, e a medição explica**: uma cor repetida é uma assinatura; uma cor que combina com o fundo não é. **O badge é load-bearing, não decorativo**: pintar o coração directamente em `#e11d48` não atinge 4.5:1 em **nenhum** dos fundos onde assenta (3.85:1 no `red-100` do tile, 4.27:1 em `gray-100`, e `red-50` só dá 4.29:1), e o salmão assado anterior media 2.63–3.21:1 — falhando mesmo os 3:1 de um ícone com significado. Invertido (superfície corada, glifo branco), os quatro sítios dão exactamente **4.70:1**. `--heart-surface: #e11d48` + `--heart-on-surface: #ffffff` em `:root`. **O resultado é mais chamativo do que o original**: o tile do cabeçalho passou de coração vermelho sobre vermelho pálido para quadrado rosa sólido. Regra registada no `DESIGN.md` → *The heart accent*, com a ressalva explícita de que o badge é o que torna o tom único possível.
- **Current focus (2026-10-07, fim do dia) — `v0.4.7-beta` publicada; as 4 falhas WCAG AA fechadas e um bug de i18n visível ao utilizador corrigido.** Quatro commits: `3a28688` (correcções a11y + testes), `6b5f9d1` (DESIGN.md), `5269aa6` (i18n), `7a7d498` (bump + CHANGELOG). Tag `v0.4.7-beta` em `7a7d498`, run `37649421652`, 5 jobs verdes, 6 assets. **Push em duas etapas de propósito:** primeiro `main` para o job `quality` correr **antes** de a tag existir, depois a tag — assim "a release não pode publicar um commit não validado" é estrutural, não hábito. `152/152` testes, verdes também com `CI=true`.
  **Armadilhas que teriam passado em silêncio, ambas registadas:** `border-input` define **só a cor** (o preflight do Tailwind põe `border-width: 0`), logo a forma correcta é **`border border-input`** e a leitura literal produzia inputs sem fronteira visível; e `getComputedStyle().borderWidth` devolve **0.8px** apesar do CSS declarar `1px`, porque `devicePixelRatio` é 1.25 — qualquer assert sobre esse valor seria instável entre ecãs.
  **Correções a factos previamente registados:** o "antes" do alerta era **1.39:1**, não 1.27:1 (`yellow-300` é `#fcd34d`); e **este ambiente Consegue mostrar UI** — não há Xvfb e o `--headless=new` do Electron continua a morrer, mas `DISPLAY=:0` é um X server real e o **Playwright `_electron.launch()` conduz o binário empacotado** (15 checks validados assim). Sempre com `--user-data-dir` isolado: `store.ts:116` tem uma migração `fs.copyFile` one-shot de `~/.local/share/Clavis`, por isso os drawers reais são **copiados** para o `userData` passado e aparecem no fundo (os originais nunca são movidos — mtime ainda 2026-09-24).
  **Lição recorrente, agora pela terceira vez: uma suite verde não é prova.** Reintroduzir o double-fire do ESC deixou `useFocusTrap.test.tsx` (3) e `PasswordModal.integration.test.tsx` (12) **completamente verdes**, porque ambos mockam os hooks. O guard teve de usar handlers **não-idempotentes** (um `setState(false)` idempotente não observa um double fire) e foi negative-controlled à mão. Mesma causa raiz do defeito de foco e do submit duplicado: **a convenção de mockar os hooks de acessibilidade é o que torna estes defeitos invisíveis.**
  **Restante:** P2.21 (spinner) · C6-N16 (Ctrl+S) · P3.27 (`|| 'fallback'`) · P3.32 (`lang="en"` com UI pt-PT, WCAG 3.1.1) · gaps ainda abertos no `DESIGN.md`: `danger.svg` com o `#131112` invisível, marca do GitHub a 1.20:1 sobre `green-600`, `::placeholder` a 2.54:1, `CreditsModal` sem focus no mount. Duas coisas de fundo: o **`AGENTS.md` referencia um `DESIGN.md` que não existia** até 2026-10-06, e o **private vulnerability reporting do repo precisa de confirmação** (`gh api` expirou nesta sessão) — se estiver desativado, o link de advisories no SECURITY.md dá nowhere, e o próprio SECURITY.md já documenta um fallback.

- **Current focus (archived 2026-09):** Phase 3 P3.1 (renderer component tests, 8h) or Post-MVP (auto-updater / i18n / Flatpak). Phase 1 + Phase 2 P0 complete. Credits modal redesign complete (v0.3.5-alpha released).
- [x] **Sub-agent 3 (implementation & validation)** — completed 2026-09-09: PLANO.md edited (Note 2026-09-09 + Audit-Driven Action Plan 2026-09-09), consistency verified with SUMMARY.md (v0.2.0-alpha, 69/69) and TODO.md. No critical conflicts.
- **Released `v0.4.6-beta`** (2026-10-06, tag `v0.4.6-beta` on `a5e584a`, run `37499064694` verde nos 5 jobs — quality + 3 builds + release, 6 assets: AppImage 124M, `.deb` 95M, `Setup.exe` 151M, portable `.zip` 156M, `.nupkg` 150M, `.dmg` 126M). Conteúdo: **P2.19** (diálogo de confirmação ao sair com edições por guardar) + **Bug 2** (`useFocusTrap`) + o script de snapshot da memória. `143/143` testes.
  - **Validado em três níveis, não só em jsdom**: (1) `app.asar` do AppImage local extraído e lido directamente — `ViewDrawer.tsx` traz `isDirty` + `handleBack` + o `DiscardChangesModal`, `useFocusTrap.ts` traz o `onEscapeRef`, e o `argon2.glibc.node` de `linux-x64` está desempacotado; (2) o AppImage arrancou headless e listou 16 gavetas (`Clavis started`, `Drawers listed count:16`) — o main process, argon2 e IPC funcionaram no binário real; (3) **o owner confirmou visualmente o diálogo no AppImage descarregado do GitHub**, ou seja o artefacto que os utilizadores instalam e não o build local. Este é o nível mais forte dos três: fecha o ciclo porque foi o CI que produziu a release, não o pipeline local. (O bump em vez de re-tagging do `0.4.5-beta` evita ambiguidade no artefacto já publicado.)
- **Sessão 2026-10-05 (fim de dia) — 2 releases cortadas, 4 itens fechados.** `v0.4.4-beta` (`0508a47`, run `37331376460`) e `v0.4.5-beta` (`2b8cd63`, run `37360244608`), ambas com 4 jobs verdes e 6 assets. Fechados: **P2.24** (renderer + testes `.tsx` sob typecheck, 21 → 0 erros), **P2.25** (botão de nova versão provado no binário publicado, com controlo negativo A/B), **P3.24–P3.26** (i18n completo, ~24 strings), e o **submit duplicado no `PasswordModal`**. `126/126` testes, ambos os typechecks e lint verdes, `build` OK, árvore limpa e tudo pushado.
  - **O i18n foi validado no artefacto, não só em jsdom**: o AppImage publicado sob locale `pt-PT` renderiza o Credits inteiramente em português europeu com `EN_MARKERS_FOUND=[]`, contra o screenshot da `v0.4.3-beta` do mesmo ecrã em inglês ao lado do "Fechar" traduzido. **A validação mediu um defeito novo**: `document.documentElement.lang === "en"` com a UI toda em português → **P3.32** (WCAG 3.1.1).
  - **Próxima sessão começa pelo P2.19** (perda silenciosa de dados no `ViewDrawer`) — **mas a decisão de design (auto-save / confirmação / diálogo com "Guardar e sair") continua aberta e é do owner.** Depois: Bug 2 (foco), P3.32, as três falhas WCAG AA, e as 9 classes mortas dos SVGs. `DESIGN.md` continua referenciado no `AGENTS.md` sem existir.
- **Released `v0.4.5-beta`** (2026-10-05, tag `2b8cd63`, run `37360244608` verde nos 4 jobs, 6 assets). Conteúdo: i18n completo + modelo de locale lusófono único (`ADR-009`), correcção do submit duplicado no `PasswordModal`, e o label correcto do botão de desbloquear. **O i18n foi validado no binário publicado, não só em jsdom**: o AppImage da `v0.4.5-beta` conduzido com Playwright sob locale `pt-PT` renderiza o Credits **inteiramente em português europeu** ("SOBRE", "CRÉDITOS", "APOIAR ESTE PROJETO", "Criptomoeda", "Paga-me um café", "De Portugal, com amor.") com `EN_MARKERS_FOUND=[]` — contrastando com o screenshot da `v0.4.3-beta` no mesmo tipo de binário e mesmo locale, onde o mesmo modal lia "About"/"Credits"/"Cryptocurrency"/"Buy me a coffee" em inglês ao lado do "Fechar" traduzido. **A validação encontrou um defeito novo e medido**: `document.documentElement.lang` é `en` com a UI toda em português (`index.html` tem `lang="en"` hardcoded) → WCAG 3.1.1, registado como **P3.32**. `126/126` testes.
- **Released `v0.4.4-beta`** (2026-10-05, tag `0508a47`, run `37331376460` verde nos 4 jobs, 6 assets). **P2.25 fechado**: o botão "Nova versão" está finalmente observado a funcionar no binário **publicado**. Prova em A/B sobre o AppImage **publicado** da `v0.4.3-beta` (`app.getVersion()` = `0.4.3-beta`, conduzido com Playwright `_electron`): antes da release, `releases/latest` devolvia `v0.4.3-beta` e o botão estava **ausente** (controlo negativo); depois, o mesmo AppImage mostrou `Nova versão disponível: v0.4.4-beta` a apontar para `releases/latest`, com screenshot. Inclui também P2.24 (renderer + testes `.tsx` sob typecheck, 21 → 0) e `tests/CreditsModal.test.tsx` (13 testes, mutation-checked contra 7 quebras distintas). `99/99` testes. `npm run make` local **omitido** de propósito (decisão do utilizador) — o packaging assenta só no run do Actions. P2.25 fechado com evidência automatizada **e** confirmação visual do utilizador no AppImage a correr. Documentação sincronizada.
- **Released `v0.4.3-beta`** (2026-10-03, tag `a739b1e`, run `37128865586` verde nos 5 jobs, 6 assets). Dois bloqueadores apanhados na preparação: o import de `icons/svg/clavis.svg?react` (ficheiro nunca commitado, identificador nunca usado, Vite fazia tree-sake silencioso) e a descoberta de que a `v0.4.2-beta` **nunca** mostrou o botão de nova versão (fetch no renderer bloqueado pelo CSP `connect-src 'self'`; a nota de "user confirmed" vinha de um build local). `v0.4.3-beta` moveu o pedido para o main (HTTP 200 verificado), mas o caminho "botão aparece quando há versão mais recente" continua por provar → **P2.25**, a fazer ao cortar a `v0.4.4-beta`. AppImage publicado testado: arranca como `0.4.3-beta`, round-trip IPC, shutdown limpo, argon2 32-byte raw hash. Nota: AppImage do CI 124 MB vs 250 MB do build local do mesmo commit (compressão `mksquashfs` diferente entre a toolchain local e o `@reforged/maker-appimage`).
- **Current focus (2026-10-04):** **P2.24 done — the renderer and the `.tsx` tests are under typecheck for the first time.** 21 hidden errors → 0, across 8 files, every change type-level only (details in the P2.24 entry). Design choice: extend `tsconfig.test.json` rather than add a third config, so `typecheck:test` is the `noEmit` catch-all for everything the build config does not compile — which meant **zero changes to `.github/workflows/release.yml`**, since the `quality` job already ran it. Two traps worth remembering, both now in MEMORY.md Troubleshooting: `exclude` silently beats `include` (this is what made the very first measurement falsely report 0 errors), and an error inside an object literal masks that literal's missing-property error (so fixing `restartApp` surfaced a second wave: the stub had been missing `getAppVersion` and `checkUpdate` since the BS-06 update check landed). `src/types/**/*` in `include` is load-bearing, not decorative — the `.d.ts` files are ambient and TS never pulls them in via imports. Gates all green: `typecheck` 0, `typecheck:test` 0, `lint` 0 problems, `86/86` tests, `npm run build` OK. Next: P2.19–P2.21 UX, then P3.22–P3.31 i18n/a11y/tests. P2.25 still waits for the `v0.4.4-beta` cut.
- **Current focus (2026-10-03, later):** **Dead `postMake` hook found + `electron-updater` chain removed.** npm only fires `pre<name>`/`post<name>` hooks in **lower case** (verified with a minimal repro: `postmake` runs, `postMake` is silently skipped), so `scripts/generate-latest-yml.mjs` had never executed and the tracked `latest.yml` was frozen at `0.4.0-beta` pointing at a non-existent `0.3.8-alpha` AppImage. Since BS-06 replaced `electron-updater` with a manual GitHub Releases check and the package was referenced nowhere in code or CI, removed: `electron-updater` (`^6.8.9`), the script, the `postMake` hook, and `latest.yml`. Re-validated after removal — AppImage 250M + `.deb` 218M, `electron-updater` absent from the ASAR, headless boot OK. Docs corrected: `BUILD_MANUAL.md`, `docs/clavis-ci-cd-setup.md`, `docs/MILESTONES.md` (BS-06 closed), `PLANO.md`, `TODO.md`, `README.md`, `CONTRIBUTING.md`, `BUILD_TARGETS.md` (`forge.config.mts` and `.rpm` drift from the 2026-09-26 Forge 6.4.2 downgrade). P2.24 corrected from an estimated ~28 to a **measured 21** renderer type errors. `scripts/build-appimage-local.mjs` console output moved to English. `86/86`, lint 0 problems, both typechecks clean. Next: P2.19–P2.21 UX, P2.24 renderer typecheck, P3.22–P3.31 i18n/a11y/tests.
- **Current focus (2026-10-02)**: **P2.16 + P2.23 completed.** Zero `@typescript-eslint/no-explicit-any` warnings project-wide (was 78). `argon2` typed via `typeof import('argon2')`; `IpcDeps` uses strict `IpcListener` / `Pick<Dialog, 'showOpenDialog'>` (2 eslint-disable directives removed); `tests/ipc-handlers.test.ts` handlers are now derived from the `ElectronAPI` contract via an `API_BY_CHANNEL` map — preload↔main drift becomes a type error. New `tsconfig.test.json` + `npm run typecheck:test` + CI `quality` step make test types enforceable (tests were never typechecked before). Found & fixed a test already failing on the working tree (`registers all expected channels`: `check-update` handler missing from the expected list). Next: P2.19–P2.21 UX, P2.24 renderer typecheck, P3.22–P3.31 i18n/a11y/tests.
- **Current focus (2026-09-23)**: Audit `audit_2026-09-23.md` validated and integrated: PLANO.md updated (new "Audit-Driven Priorities — 2026-09-23" with P0 Security & Cross-Platform, P1 Memory/Session, P2 Code Quality, P3 UX/i18n/accessibility, + strategic recommendations); SUMMARY.md updated; MEMORY.md changelog updated; TODO.md expanded with 31 new audit items (P0–P3 + strategic). Confirmed 0 🔴 critical, 12 🟡 high, 18 💭 medium/low findings. Confirmed 74/74 tests pass, `tsc` strict, `lint` 0 errors, `vite build` OK. Next: implement P0 supply-chain downgrade (`@electron-forge` → 6.4.2), `DATA_DIR`/`LOG_DIR` cross-platform fix (`app.getPath`), KDF floor, memory hygiene (key zeroing + Buffer passwords), and rate limiting (`unlockDrawer`).
- [x] [P0.4.0] Downgrade @electron-forge 6.4.2 — **DONE e merged em `main` como `v0.3.7-alpha`** (2026-09-26):
  - `npm run make` funciona em Linux + macOS + Windows (GitHub Actions run `36249794554` no branch, `36250372485` na release).
  - Causa raiz 1: `forge.config.mts` é **ignorado** pelo forge 6.4.2 (`interpret` não tem extensão `.mts`); a fonte única é `package.json` → `config.forge.makers` (objetos `{name, platforms, config}`). `forge.config.mts` removido.
  - Causa raiz 2: workflow falhava em 0s por sintaxe inválida `${{ github.ref_name | replace('/', '-') }}` (GH Actions não tem `replace()`); e `upload-artifact@v4` rejeita `/` no nome. Fix: passo `Compute artifact name` (`${GITHUB_REF_NAME//\//-}`) + `release` só em tags `v*`.
  - Release `v0.3.7-alpha` publicada com 6 assets: `clavis_0.3.7.alpha_amd64.deb`, `clavis-0.3.7-alpha-x64.AppImage`, `clavis-0.3.7-alpha.Setup.exe`, `clavis-0.3.7-alpha-full.nupkg`, `clavis-win32-x64-0.3.7-alpha.zip`, `clavis.dmg`.
DECISÃO 2026-09-26: merge de `test/downgrade-forge-6.4.2` → `main` (fast-forward) e bump para `0.3.7-alpha`; tag `v0.3.6-alpha` mantida em 7.11.2 (`e1fb38b`). `main` agora tem `config.forge` no `package.json` (make corrigido). Artefactos de sessão (`SESSION_REPORT_2026-09-24.md`, `desktop-engineer-report.json`) removidos do repo e adicionados ao `.gitignore`.
- [x] Validação visual do `clavis-0.3.7-alpha-x64.AppImage` gerado pelo GitHub Actions — smoke test OK (2026-09-26).
- [x] `docs/MILESTONES.md` criado — milestones técnicos `v0.4.0-beta` e `v1.0`. Sessão fechada 2026-09-29.
- [x] SEC-01 KDF fallback metadata (audit 2026-10-17) — **reopened and re-closed 2026-10-19**: the
  metadata was written but never read by `deriveKey`; now the stored `algorithm` is honoured on unlock
  and save, with `KDF_UNAVAILABLE` when the required backend is absent (see HYG-21 above).
- [x] SEC-02 legacy passwords savable
- [x] REL-01 atomic writes
- [x] **PR #13 — vitest 5 upgrade** — **DONE 2026-12-07** (`6377d65`): `vitest` 4.1.11 → 5.1.2, `@vitest/coverage-v8` 4.1.11 → 5.1.2, `@vitest/browser-playwright` 4.1.11 → 5.1.2; `vitest.config.mts` adds `configDefaults.exclude` for v5 compatibility. All gates pass: 616/616 vitest, coverage 83.1/73.34/82.15/84.26 (thresholds 80/70/75/80 ✅), typecheck:all 0, lint 0, build OK, e2e 20/20 against packaged AppImage.
- [x] **PR #11 — TypeScript 7 upgrade** — **CLOSED 2026-12-07 (wontfix)**: `@typescript-eslint` v8 peerDep requires TS `<6.1.0`; v9 (TS 7 support) not released. Blockers: 1) `@typescript-eslint/eslint-plugin@8.x` peerDep `typescript: >=4.8.4 <6.1.0`; 2) TS 7 removes `moduleResolution: node` alias. Revisit when @typescript-eslint v9 lands (Dependabot will auto-create new PR).
--- Audit 2026-10-17 — pendentes (pós-SEC-01/02/REL-01) ---
- [x] SEC-07 — Zod import validation (top-5 #5) — closed 2026-10-19 (schema applied at import/list/unlock)
- [x] SEC-04 — save proves password before overwrite — closed in the 2026-10-19 SEC-01 session
- [x] SEC-05 — malformed crypto metadata not rate-limited — closed 2026-10-19 (`corrupt_metadata` → `INVALID_JSON`)
- [x] SEC-08 — composition rules / strong passphrases — **closed 2026-10-20** (`PLANO-SEC-08-PASSPHRASE-POLICY-2026-10-20.md`) — **released as `v0.6.8-beta`**. The create-time policy is now **two alternatives**: **≥ 20 characters of any mix**, or **≥ 12 with upper + lower + digit + symbol** — the **floor is 12, not 20**. The rule moved to `src/shared/password-policy.ts`, so the renderer and the main process share one implementation; the renderer held **three** copies of it and the main process a fourth. **The length is counted in code points** (ten emoji are ten characters, not `s.length` 20). The meter's scoring left the component and is owned by the same module, so `compliant ⇔ score ≥ 3` is an invariant of one function. **New:** `tests/password-policy.one-owner.test.ts` (behavioural / structural-with-vacuity-guard / wiring) and a rewritten `tests/password-policy.test.ts`; the **wording negative control the 2026-10-18 plan claimed and never had** now exists. **Mutations, measured:** ≥ 20 branch dropped → 9 red; 12+4 branch dropped → 40; a class dropped → 9; `s.length` instead of code points → 4; the wording loses the 20-path → 1 (before: none); the old rule re-inlined in the renderer → 6; the new rule re-inlined faithfully → **2, the structural guards only**; the meter scoring on its own → 4. **Docs:** `SECURITY.md` (both branches + **Known Limitation 5**), `README.md:86` and `PLANO.md:21` (both still carried an 8-character minimum that stopped being true at HYG-22), `docs/user-guide.md:4`, `DESIGN.md`'s "Known gaps" row. Gates: lint 0 errors / 2 pre-existing warnings · both typechecks 0 · **470/470** vitest across 45 files · `npm run make` OK · e2e **14/14** against `out/clavis-linux-x64` **and** **14/14** against the AppImage, in **both locales**.
- [x] SEC-09 — single-instance lock — closed 2026-10-19 (lock at module scope; unit tests green; e2e proof on the packaged binary, with a negative control) — **released as `v0.6.6-beta`**
- [x] REL-02 — closed 2026-10-19 (attempt counter + guard in `HomeScreen.tsx`; unit test green; **e2e proof on the packaged binary with a control**, mutation-verified) — **released as `v0.6.7-beta`**
- [x] UX-01 — dynamic focus trap — **closed 2026-10-23** (recomputed inside the keydown handler; 4 new tests; old hook → 3 red)
- [x] UX-07 — debounced capacity counters — **closed 2026-10-23** (200 ms debounce, initial render exact; 3 new tests) — **shipped in `v0.6.11-beta`**
- [x] UX-02 — the strength meter's labels are not translated — closed 2026-10-20 (SEC-08, renderer half: the meter's five labels are catalogue keys in **both** catalogues, and the component carries none of the label text)
[x] Sessão encerrada — SEC-01/02/03/07 + REL-01 + SEC-04 + AppImage