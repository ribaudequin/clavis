# Security Policy — Clavis

## Supported Versions

The current release (**`1.3.5`**) is the supported version. Older releases are **best-effort** — fixes are not backported.

The one guarantee that does hold across versions: **drawer files created in the v0.3–v0.4 range remain unlockable**, because decryption uses the KDF parameters stored inside each file rather than the parameters compiled into the running binary. A drawer written with the legacy 2^16 KiB Argon2id memory cost still opens in a current build. Since SEC-01 the same is true of the recorded backend: a scrypt drawer opens on an argon2 build, and an argon2id drawer on a build without the native module fails as `KDF_UNAVAILABLE` rather than being decrypted with the wrong KDF.

## Reporting a Vulnerability

If you have found a security vulnerability in Clavis, we appreciate responsible disclosure.

**Do not open a public issue for security vulnerabilities.** Use GitHub's private reporting channel instead:

- **Report privately:** GitHub's private advisory form for this repository — [Report a vulnerability](https://github.com/ribaudequin/clavis/security/advisories/new). If the form is unavailable or you are unsure it reached the maintainer, contact [@ribaudequin](https://github.com/ribaudequin) through their GitHub profile and ask for a private channel.
- **Repository:** https://github.com/ribaudequin/clavis

Please include the version, the platform, the steps to reproduce, and the impact you observed.

## Security Model

### Encryption and key derivation

- **AES-256-GCM** per drawer, with a 16-byte random IV per save and a 16-byte random salt per save. Salt and IV are never reused across saves.
- **Argon2id** KDF, default parameters **timeCost 3, memory 2^18 KiB (256 MiB), parallelism 4**.
- **Legacy parameters stay supported.** Decryption reads `timeCost`, `memoryCost` and `parallelism` from the drawer's own metadata, so files created with earlier parameters decrypt correctly.
- Derived keys and password buffers are zeroed (`Buffer.fill(0)`) after use.
- **An unsuccessful unlock still performs a dummy key derivation** (`store.ts`), so a missing drawer, an invalid ID, or out-of-bounds KDF parameters take comparable time to a real attempt. This is a timing-attack mitigation, not a guarantee.

### KDF parameter bounds

KDF parameters are validated against explicit bounds (`encryption.ts`, enforced in `store.ts`):

- A **security floor** of 2^16 KiB (64 MiB) memory cost.
- A **crash-safety cap** at 2^20 KiB. 2^21 KiB was observed to crash the Electron main process with `SIGTRAP` during the native allocation; the cap keeps the app inside that boundary.

### Passwords

- **A new drawer password is accepted on either of two branches: at least 20 characters of any mix, or at least 12 characters with an upper-case letter, a lower-case letter, a digit and a symbol** (maximum 128). They are alternatives, not a sequence — the second is the short path, the first is the passphrase path. **The floor is 12, not 20:** a 19-character mixed password is accepted, and nothing in Clavis requires 20 characters as such.
- **Length is counted in code points**, not in UTF-16 code units, so an astral character counts once: ten emoji are ten characters, not the twenty `String.length` would report. The schema's own 128-character maximum is measured the same way (Zod folds surrogate pairs), so the policy's minimum and the schema's maximum are in the same unit.
- **Length is checked before shape, and that order is the point.** Users answer a composition rule in predictable ways. A user with a 30-character passphrase who is *required* to comply applies a **deterministic transformation** to it — `correct horse battery staple1!` — and that transformation is one an attacker's rules dictionary already enumerates. So the compliance step does not add entropy; it collapses a large set of possible secrets onto a much smaller one. The length branch exists so that the secret the user actually meant to keep is not thrown away.
- **What the rule is not: a full entropy check.** It constrains length, and below 20 characters it also constrains shape. Since 2026-12-18 a create-time **offline common-password check** also refuses passwords in a bundled list of the top 100,000 common passwords (SecLists, MIT — see `THIRD-PARTY-NOTICES.md`) and a phrase made of one common word repeated; a mutated or rarer common password can still pass. See [Known Limitations](#5-the-password-policy-constrains-length-and-shape-not-entropy).
- **One module owns the rule** (`src/shared/password-policy.ts`). The main process enforces it twice — by `CreateDrawerSchema`/`ChangeDrawerPasswordSchema` and by the store — and the renderer **calls the same module**, so the forms and the schemas cannot disagree: the user sees the reason before submitting, and the main process is what decides.
- **The rule applies to new passwords only, deliberately** (create and change-password). A save can only re-use the password that already opens the drawer, and drawers created under an older rule still open with the passwords they were created with. `SaveDrawerSchema` and `UnlockDrawerSchema` therefore carry sanity bounds only (1–128 characters, no composition rule): enforcing the policy there would strand exactly those users, who could unlock a drawer and then not save it. Changing the password verifies the current password through the unlock path (same queue and rate limiter, wrong guesses counted) and applies the policy to the new password only, so a legacy weak password can be replaced.
- **The policy is not stored in the `.clavis` file** — the file records the drawer's `keyDerivation` parameters, not the rule that was applied to it — so there is no migration and no format change, and no drawer written by any version is affected. Almost every password the previous policy accepted is still accepted; the one exception is a password that carried an astral character, because the previous rule counted UTF-16 units and this one counts code points. A drawer created with such a password still opens and still saves, because the rule is create-time only.
- Passwords are **irreversible**. There is no recovery path, by design.

### Unlock rate limiting

Progressive delays on failed unlock attempts, tracked per drawer in memory (`ipc-handlers.ts`):

| Failed attempts | Delay before next attempt |
|-----------------|---------------------------|
| 3 or more       | 1 second                 |
| 5 or more       | 5 seconds                |
| 10 or more      | 30 seconds               |

The counter resets after 2 minutes of inactivity and is cleared on a successful unlock. This is in-memory only — it does not survive an app restart.

### Settings file (2026-12-22)

- **`settings.json` holds no secrets**: the language preference (`system` / `en` / `pt-PT`) and the idle-lock timeout (`1` / `5` / `15` minutes or `never`). It is plaintext JSON in the data directory, written atomically with mode `0o600` (Windows has no equivalent mode); a drawer backup rotation never touches it, so no `.bak` files appear for it.
- An invalid or unknown field in the file is ignored per field and falls back to its default; a corrupt file is logged and left untouched until the next successful save.
- **The whole-vault export (`.clavis-vault`) does not include settings** and the format is unchanged. The file is not migrated from the old data directory (only `drawers/` are).
- **Idle lock "Never"** disables the idle timer only. Locking on OS screen lock and suspend still happens, and the e2e override `CLAVIS_IDLE_LOCK_MS` takes priority over the setting.

### Idle lock (P1.1)

- The open drawer locks after **5 minutes without activity** (`IDLE_LOCK_MS`) and at once when the OS
  reports `lock-screen` or `suspend`. Minimizing or hiding the window does **not** lock at once (a clean
  drawer stays open); it only restarts the idle clock, so a window left minimized/hidden locks when the
  period expires. The clock stays armed after a lock signal, so a screen left locked/suspended or a window
  left minimized/hidden locks again on the next period. The timer and the signals live in the main process
  (`src/main/idle-lock.ts`); the renderer only forwards throttled activity ticks (`activity-tick`, no
  content) and listens for the `lock-request` push. A renderer-only timer would be throttled while the
  window is hidden.
- A clean drawer closes on lock: `viewState` is cleared and the password ref is set to `null`. A drawer with
  unsaved edits shows an opaque lock screen instead of the title and content; the edits stay in React memory
  and reappear only after the drawer password is verified through the normal `unlock-drawer` path (same rate
  limiter). A lock signal that arrives while saving, deleting or a confirmation modal is open runs when the
  operation settles.
- **Limitation:** the drawer plaintext already lives in the renderer while open, so the lock is a UI and
  inactivity control, not a memory-encryption boundary; the main process cannot zero the renderer heap.

### Input validation and IPC


- **All IPC handlers validate their arguments with Zod** (`.parse()`) in the main process.
- **UUID validation** on every handler that accepts a drawer ID (`store.ts`).
- **Import uses a single-use token whitelist** (`allowedImportPaths`). The token is minted from the native file dialog, expires after **5 minutes**, and is **deleted before the file is read** — a token cannot be replayed.
- **Symlinks are rejected** on import via `fs.lstat` / `isSymbolicLink()`.
- **Import cannot overwrite** an existing drawer: an import of an already-present ID fails with `DrawerAlreadyExistsError`. Duplicate *titles* are permitted; the UI warns about them.
- **Crypto fields are shape-checked** (`EncryptedDrawerSchema`, used on import, list and unlock): `salt`, `iv` and `authTag` are exactly 32 hex characters (16 bytes), and `encryptedData` is even-length hex. An empty ciphertext is valid — empty content encrypts to an empty string.
- **Metadata is schema-validated** on import, list and unlock: `title`, `iconData`, `createdAt` and `updatedAt` are typed and bounded. `iconData` must parse as a JSON array of at most 64 strings, each at most 64 characters.
- **Corrupt metadata does not count as a guess.** Unlock returns `INVALID_JSON` (`corrupt_metadata`) and the attempt is not added to the unlock rate limiter.
- **`listDrawers()` skips a file whose internal `id` does not match its filename**, so it never lists an entry that `getDrawerFilePath()` cannot open.

### Content and file limits

- Decrypted content is capped at **10,000,000 bytes** (`encryption.ts`).
- Save is capped at the same 10,000,000 by Zod (`validation.ts`) — but Zod 4.5.4's `.max()` counts **code points**, not UTF-16 code units and not bytes. A code point may be up to 4 UTF-8 bytes, so the save ceiling is worth up to 40 MB of UTF-8.
- A **pre-decrypt size check on unlock** (`isCiphertextOverCap` in `store.ts`, called by `unlockDrawer`) rejects a payload longer than **10,000,000 decoded bytes** before any decryption work is done. That bound is the decrypted-content limit, because AES-GCM ciphertext is exactly as long as its plaintext; a separate, larger file-size constant would have left the guard unable to fire.
- ✅ **Fixed (2026-10-16, commit `d2bdb98`; `ff4efb7` is an orphaned duplicate of the same change).** The save schema (`Zod .max()` — code points) and the unlock guard (UTF-8 bytes) count different things by design, and that gap is now handled rather than open. `encrypt()` now throws `ContentTooLargeError` (`SAV-03`); `unlockDrawer()` returns `{ok:false,reason:'too_large'}` (`SAV-02`); `importDrawerRaw()` rejects oversized ciphertext (`SAV-01`); and all read paths (`listDrawers`, `unlockDrawer`, `saveDrawer`, `readDrawerRaw`, migration) measure `stat.size` before allocating (`Block B`). The practical ceiling for accented Portuguese remains ~9.1 M characters. See `docs/DRAWER-CAPACITY.md`.
- `unlockDrawer()` now returns `{ok:false,reason}` (`SAV-02`) — six distinct reasons including `'too_large'`, so an oversized drawer is not misreported as a wrong password or rate-limited incorrectly.
- Import files are capped at **20,004,096 characters of JSON**, derived from the decrypted-content limit rather than set independently: the payload is hex, so a file costs two characters per byte of text, and the cap is `MAX_DECRYPTED_SIZE * 2 + 4_096` (`store.ts`).
- `importDrawerRaw()` now validates `encryptedData` length (`SAV-01` / `SAV-04`), so oversized drawers are refused at import rather than imported cleanly. The derived cap (`MAX_DRAWER_FILE_SIZE`) is sound, but a drawer saved before the fix that exceeds the byte ceiling cannot be recovered — it must be rebuilt from a backup.

### Process and window hardening

- Renderer runs with **`sandbox: true`, `nodeIntegration: false`, `contextIsolation: true`**. The preload script exposes only the declared API surface.
- **Navigation is blocked**: `will-navigate` and `will-attach-webview` are both prevented. `setWindowOpenHandler` denies all window creation, forwarding only `https://` URLs to the system browser.
- **Only one process may run against a data directory.** The main process takes Chromium's single-instance lock (`app.requestSingleInstanceLock()`) at startup, before the app is ready. A second process on the same profile writes the refusal to the log file and quits **without** creating a window, registering the IPC handlers or touching the drawer store; the instance that holds the lock is brought forward instead, restoring a minimized window and focusing it.
  - **Why it is a control and not a nicety:** `saveDrawer` is a read-modify-write with no lock of its own. Without the process lock, two instances on the same profile would both load a drawer, and the last write would silently discard the other's content.
  - **The lock is per data directory**, not per executable: a second instance started with a *different* profile is an independent application and is not affected. On Linux the lock files (`SingletonLock`, `SingletonSocket`) live inside the `userData` directory.
  - The refusal path is verified end to end against the packaged build: a second instance on the same profile exits by itself, the primary instance keeps running, and the refused process never reaches `app.whenReady()`.

### Filesystem permissions

Drawers are stored in a `drawers` subdirectory of Electron's `userData` path. The directory is created with mode **`0o700`** by `ensureDataDir` (`store.ts`), and **tightened on existing profiles** (`fs.chmod` to `0o700` on POSIX); each drawer file is written through `atomicWrite` with mode **`0o600`** on create, save and import alike — the temp inode that is renamed over the live path is the one that carries `0o600`.

- **Linux and macOS:** the mode is applied when the file is created, and the process umask can only clear bits, never add them. `0o600` is therefore an upper bound on what a newly created drawer file can be, not a lower bound.
- **Saving a drawer DOES tighten its file.** `atomicWrite` creates a new temp inode with `0o600` and renames it over the live path in a single metadata operation, so the replacement inode has `0o600` regardless of the previous file's mode. This is the exception to "an existing file is never tightened" — the live path points to a new inode on every successful save.
- **The old-data migration is another exception.** It copies each file with `fs.copyFile()` and then calls `fs.chmod(dst, 0o600)` on the copy, because a copy carries the source's permissions across. Migrated drawers are tightened whatever the original had.
- **Windows:** `mode` is ignored. Node.js documents `fs.mkdir()`'s `mode` as "not supported on Windows", and file modes do not apply there either. Protection comes instead from the ACL inherited from the per-user `%APPDATA%` directory that `userData` resolves to, which Windows restricts to that user by default. The practical outcome is comparable, but **the control is the operating system's, not Clavis's**.
- **Exports get none of this** — see [3. Exported `.clavis` files do not inherit the app's file permissions](#3-exported-clavis-files-do-not-inherit-the-apps-file-permissions).

### Backups (DATA-04)

Clavis keeps **three generations of backup** for every drawer, written alongside the live `.clavis` file:

| File | Contents |
|---|---|
| `<id>.clavis` | Live drawer (current state) |
| `<id>.clavis.bak` | Previous save (one generation back) |
| `<id>.clavis.bak.1` | Two saves ago |
| `<id>.clavis.bak.2` | Three saves ago (oldest kept) |

- **Backups are encrypted** — same cipher, same password, same metadata envelope as the live file. They carry no
  additional confidentiality surface.
- **Changing a drawer password re-encrypts the content and rotates backups** through `atomicWrite`. Backups taken before the change are still encrypted with the old password; they remain recoverable with that old password and are removed by the normal backup rotation (three generations). The old password no longer opens the live `.clavis`.
- **Rotation is atomic:** on every save, the live file is renamed to `.bak`, the previous `.bak` to `.bak.1`,
  the previous `.bak.1` to `.bak.2`, and the previous `.bak.2` is overwritten. Each step is a single rename; a
  missing link (ENOENT) is skipped.
- **Auto-recovery on startup:** if the live `.clavis` is missing but a `.bak` exists (the crash window between
  the two renames in `atomicWrite`), `ensureDataDir` renames the `.bak` back into place before the drawer list
  is served. The user sees the drawer as if nothing happened.
- **Manual recovery:** if the live file exists but its content is wrong, the user can restore a previous
  generation by renaming `.clavis.bak` → `.clavis` while Clavis is stopped. Documented in
  `docs/user-guide.md` §Backups.
- **Deletion:** `deleteDrawer` removes the live `.clavis` but **not** the `.bak` files — the backups survive for
  manual recovery. They are not listed by `listDrawers` (which filters on the `.clavis` suffix), so they are
  invisible to the UI.
- **Rotation failure is non-fatal:** if a rotation rename fails (EIO, EACCES), the save still proceeds — the
  user loses the backup net for that save, not the data. The failure is logged.

### Content-Security-Policy

The renderer ships a CSP via an HTML `<meta>` tag (`src/renderer/index.html`):

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; connect-src 'self';
```

**Enforced:** `default-src`, `script-src`, `object-src`, `base-uri`, `form-action`, and `connect-src 'self'`. `connect-src 'self'` is what forces the update check to run in the main process — the renderer cannot make the request itself.

**Not enforced:** `frame-ancestors 'none'` is a **no-op here**. Per spec, `frame-ancestors` (like `report-uri` and `sandbox`) is ignored in meta-delivered policies and only functions as an HTTP response header. There is no header path: no `onHeadersReceived` handler is registered, and the packaged app loads over `file://`, which cannot carry response headers. **Clavis therefore has no active clickjacking protection**, despite the directive being present. Practical risk is low — nothing remote is ever rendered — but the directive should not be read as an active control.

### Clipboard

- **Copy content clears itself.** The explicit **Copy content** button on an open drawer sends the text to the main process (`copy-secret` channel), which writes it to the clipboard with Electron's `clipboard.writeText` and clears it after **30 s** if the clipboard still holds that same text. A new copy replaces the pending timer; quitting clears the clipboard if it still holds the copied secret (`clearClipboardTimer` on `will-quit`).
- **Residual limitation:** OS clipboard history and clipboard managers (Windows Cloud Clipboard, Klipper, macOS clipboard managers) can keep a copy of the secret even after the app clears the clipboard. Only plain text is written (no HTML flavour). The normal textarea context-menu **Copy** is unchanged and is not auto-cleared.

### Whole-vault backup (.clavis-vault)

- **Format:** one JSON envelope with `format: "clavis-vault"`, `version: 1`, `exportedAt` and a `drawers` array of raw `EncryptedDrawer` records. Every drawer keeps its own password, KDF metadata and ciphertext; there is no master password and no re-encryption.
- **Metadata is plaintext in the one file:** drawer titles, icons and timestamps are plaintext fields of each record, exactly as in a single-drawer `.clavis` export. Anyone who can read the vault file sees every title; content stays AES-256-GCM ciphertext.
- **Same download path as a single export:** the vault goes through the renderer Blob download (`token.clavis-vault` in the Downloads folder), so it gets no `0o600` mode — see Known Limitation 3.
- **Import validates before writing:** the envelope, drawer count (max 1000), total size (max 256 MB), every entry (`EncryptedDrawerSchema`), KDF bounds, ciphertext cap and each per-drawer size cap are checked before the first file is written; one bad entry fails the whole import and writes nothing. Paths are derived from each entry's validated UUID only (no path traversal, no symlink following), each write goes through `withDrawerLock` + `atomicWrite`, and existing drawer ids or duplicate ids inside the vault are skipped and reported (`imported`, `skipped`) — never overwritten. If a write fails partway, each drawer already written is a complete atomic file and the import reports failure with the count imported so far.

### Network posture

The application makes **exactly one outbound request**, from the main process:

```
https://api.github.com/repos/ribaudequin/clavis/releases/latest
```

It is made **only when the user presses Check for updates** in Settings -> About & credits, and only to compare the latest `tag_name` against the running version. Opening Settings does not contact the network. No telemetry, no analytics, no crash reporting, no update feed, and no `electron-updater`. Logs are written locally to the data directory.

**The check is bounded and fails closed.** It carries a **5-second** deadline after which the request is destroyed, listens for an error on the response as well as on the request, treats any non-2xx status as *no information* rather than parsing the body, and validates the payload with Zod. Every one of those paths resolves "no update known" instead of propagating: a stalled or hostile response can cost the About card its version line, and cannot hang the renderer, crash the main process, or leave the app believing it is up to date when it is not.

### Code signing and notarization

There are no EV certificates and no Apple notarization credentials.

- **Windows**: the release is **unsigned**, deliberately — there is no free publicly-trusted Authenticode certificate, and no maker in the build consumes signing secrets (the two optional signing variables the workflow used to pass were removed in REL-04; `docs/clavis-ci-cd-setup.md` still lists them for the day a certificate exists). The `.exe` therefore shows **"unknown publisher"** in SmartScreen and requires an explicit *More info → Run anyway*.
- **macOS**: the `.app` bundle is **ad-hoc signed** — `codesign --force --deep --sign -`, which needs no certificate, no Apple account and no money, and is what makes the bundle launchable on arm64 (an invalid signature is a SIGKILL at launch). It is **not notarized**, because notarization needs the paid Apple Developer ID certificate, which this project does not have. So the `.dmg` is still built with `format: "ULFO"` and Gatekeeper still blocks the first launch: right-click the app → **Open**, or `xattr -d com.apple.quarantine /Applications/Clavis.app`.

### Electron Forge 6.4.2 pin (REL-03)

`@electron-forge/cli` and the four makers are pinned at **`6.4.2`**, not `^6.4.2`. Dependabot is configured to ignore major and minor bumps for `@electron-forge/*` (`.github/dependabot.yml`).

**Why it is pinned.** Forge 7.x changed the config resolution (`forge.config.mts` is no longer read — see `BUILD_MANUAL.md`), the packager API, and the maker plugin interface. A minor bump lands a new major's behaviour in a project that was written against 6.4.2's, and the failure is silent: the makers are not found, the build produces no artifacts, and the CI `build` job fails at the upload step rather than at the bump. The pin is the smallest diff that keeps the build reproducible.

**What the risk is.** 6.4.2 is from 2024 and does not receive security patches. The advisories that `npm audit` reports against it are dev-only (the build toolchain), not runtime — the shipped asar contains no Forge code. The risk is a compromised build runner, not a compromised user.

**How to unpin.** Upgrade to Forge 7.x (or 8.x when stable) in a dedicated branch: update `package.json`, rename `forge.config.mts` back if needed, run `npm run make` on Linux, and verify the asar's `package.json` still reads the correct version. The CI tag guard (`scripts/check-tag-version.sh`) catches a version mismatch; the e2e suite catches a broken build.

## Known Limitations

Five items are documented honestly rather than presented as working controls.

### 1. The KDF is not unconditionally Argon2id

`encryption.ts` lazily `require()`s the `argon2` native module. **If that module fails to load** — most commonly when a wrong-architecture `argon2.node` is bundled, such as a Windows build cross-compiled on Linux — the code **falls back to Node's `scrypt`** (`N` clamped to 2^14–2^17, `r = 8`, `p` from the stored parameters).

- The main process **logs a warning** at startup and per derivation, but there is **no user-visible indication** that a drawer was encrypted with a different KDF.
- Drawer metadata **records the backend that actually derived the key** (`encryption.ts` returns it, `store.ts` writes it). Decryption and re-encryption read `keyDerivation.algorithm` and use that backend, so a scrypt drawer keeps opening on a machine where `argon2` did load. Re-encrypting on save uses the same backend and rewrites the same value; the label can no longer disagree with the ciphertext.
- If a drawer asks for `argon2id` and the native module is absent, the unlock fails with `KDF_UNAVAILABLE` — not `WRONG_PASSWORD`. The key is never derived with a different KDF, because that could only ever produce a wrong key. Legacy files with no `algorithm` field keep the previous behaviour (the backend this build supports).
- The scrypt fallback now passes an explicit `maxmem`. Node's 32 MiB default was below the 64 MiB needed at the default memory cost (2^18 → `N = 2^16`), so the fallback used to throw `ERR_CRYPTO_INVALID_SCRYPT_PARAMS` instead of creating a drawer.
- **Impact is limited to the KDF, not the cipher.** AES-256-GCM and the `.clavis` file format are unaffected.

### 2. `frame-ancestors 'none'` provides no protection

Described in full under [Content-Security-Policy](#content-security-policy) above. The directive is present but inert in a meta-delivered policy, so there is no active clickjacking defence.

### 3. Exported `.clavis` files do not inherit the app's file permissions

Export never writes the destination file from the main process. The raw drawer JSON is returned over IPC (`ipc-handlers.ts`, `EXPORT_DRAWER`) and handed to Chromium as a `Blob`, which triggers an `<a download>` (`HomeScreen.tsx`); Chromium creates the file in the OS downloads folder with its own default permissions, and the `0o600` mode described under [Filesystem permissions](#filesystem-permissions) never reaches it. On Linux and macOS no restrictive mode is applied to it, so it lands with the creating process's default — commonly `0o644`, readable by other local accounts.

**What this exposes is metadata, not content.** The drawer body is AES-256-GCM ciphertext, so a readable export still discloses nothing without the password. What it does disclose is the plaintext metadata listed under [Notes](#notes): the drawer title, the creation and update timestamps, and the icon colour data. A whole-vault export (`.clavis-vault`, `EXPORT_VAULT`) uses the same Blob download and collects that metadata for **all** drawers in one file.

### 4. The published artifacts cover two architectures, and the published files are still not the ones under test

**Architectures.** Linux and Windows are published for **x86-64** (`.deb` amd64, `.AppImage` x64, `Setup.exe`, `.nupkg`, portable `.zip`). macOS is published as a single **arm64** `.dmg` — the CI runner is Apple Silicon, and the built binary is `Mach-O 64-bit arm64` (measured on the published `clavis-1.0.0.dmg`). **There is no Intel (x86-64) macOS build, no universal binary, and no arm64 build for Linux or Windows.** The `.dmg` file name carries the version but no architecture, unlike the other two platforms' assets, so the gap is not visible from the release page.

**What has been executed.** Since 2026-10-21 the end-to-end suite runs on **all three platforms**: Linux on every push and every release tag (against the packager output and the AppImage, in two locales), and Windows and macOS on every release tag — the first run of the cross-platform legs was **15/15 on `windows-latest`** and **15/15 on `macos-latest`** (run `39664705492`); the count was **14/14** after `functional-flow.spec.ts` was deleted as redundant in QA-05, and is **19/19** today (last measured on the `v1.3.4` tag run `46458935501`, 2026-11-30). The suite therefore establishes, on all three platforms, that the app launches, that the single-instance lock refuses a second instance on the same profile, that the native Argon2 module loads (`keyDerivation.algorithm` reads `argon2id`, not the silent scrypt fallback), and that the whole create → unlock → edit → save → export → import round trip works.

**What has *not* been executed is the published file.** The suite drives the **packager** output (`out/clavis-<platform>-<arch>/`), not the maker output, so the published `.zip`, `Setup.exe` and `.dmg` are still unexecuted artefacts. The gap is narrow — the maker adds a wrapper around the same application — but it is not zero, and it is the reason the Linux job additionally runs the suite against the **AppImage** before uploading it.

**Why that matters, concretely.** `encryption.ts` loads the native Argon2 module lazily and **falls back to Node's scrypt** if it cannot be loaded. The fallback is silent apart from a log warning, and a drawer that records `argon2id` then **fails to unlock** with `KDF_UNAVAILABLE` rather than being decrypted with a different KDF — a deliberate fail-closed choice (SEC-01). A platform where the native module does not load is therefore a platform where drawers created elsewhere cannot be opened. **That question is now answered for Windows and macOS** — the native prebuild loads on both, and the new `tests/e2e/kdf-backend.spec.ts` asserts it on every run, so a regression would go red instead of silent.

**The macOS bundle is ad-hoc signed, and the published `.dmg` of `v0.6.8-beta` was not.** The signing landed on 2026-10-21; the artefacts published as `v0.6.8-beta` carry a bundle that electron-packager had **renamed without re-sealing** — measured on the two published `.dmg` files side by side: `v0.6.8-beta` has **no `Contents/_CodeSignature/CodeResources` at all** (the seal was destroyed by the packager's renames, while the executable kept Electron's own linker-signed ad-hoc signature under the identifier `Electron`), whereas `v0.6.9-beta` carries a **complete seal** written by `codesign --force --deep --sign -` — 45 entries, listing the renamed `clavis Helper (GPU).app` and friends — and the executable's signature now says **`com.electron.clavis`**. That the signed bundle launches on arm64 is not an argument: the macOS e2e leg ran **that exact app** on the runner — 15/15 at the time, 14/14 after QA-05 deleted one spec, 19/19 today.

The `.dmg` remains **unnotarized** either way, because notarization needs the paid Apple Developer ID certificate this project does not have, so Gatekeeper still requires the explicit override below.

### 5. The password policy constrains length and shape, not entropy

The create-time policy is a **length-and-shape gate**: it constrains length, and below 20 characters it also constrains shape. It is **not an entropy check**. `Passw0rd!!!1` satisfies the composition branch today and has almost no guess resistance — the composition rule was never an entropy check either, so the passphrase branch does not make the worst password worse; it makes an existing weakness visible.

**Clavis ships an offline common-password blocklist** (since 2026-12-18): the top 100,000 entries of the SecLists Pwdb list (MIT), plus a repeated-common-word heuristic for phrases. There is no account, no server and no breach corpus beyond that bundled list, so a mutated or rarer password that a dictionary contains can still be chosen.

**What this means for whoever holds an exported `.clavis` file.** The attacker's cost is the key derivation, not the guess, and the derivation is the project's own: Argon2id at **2^18 KiB (256 MiB)**, roughly half a second per attempt. That bounds the attacker's **rate**, not the **number** of guesses:

- A dictionary hit costs one derivation.
- A composition-compliant human password falls in roughly 2^20–2^30 candidates — minutes of CPU, or a few hundred dollars of rented memory.
- A three-to-four word passphrase falls in roughly 2^33–2^44 — out of reach for that budget.

**The passphrase branch — 20 characters or more — is worth 10–20 bits of effective entropy against a realistic attacker, and it is the only part of the policy that does anything for this threat model. The 12-character floor buys almost nothing.**

## Vulnerability Response

1. Confirm receipt.
2. Assess impact (P0 / P1 / P2 / P3) and create a patch.
3. Publish a release with the fix and update `CHANGELOG.md`.
4. Thank the researcher (if desired, with credit in `CHANGELOG.md`).

## Notes

- **Passwords are irreversible.** If a drawer password is lost, the content cannot be recovered. This applies to the app's own storage as well as to exported `.clavis` files.
- **Backup:** export `.clavis` files from the **Export** button on each drawer row (there is no `File` menu) and keep them somewhere secure. Export triggers a browser-style download into the OS default downloads folder with no destination prompt, and names the file after the drawer's UUID.
- **Plaintext metadata:** drawer titles, timestamps, and icon colour data are stored unencrypted inside the `.clavis` file. Treat titles as sensitive.
- **No cloud service or remote sync is integrated.** The app is local-first.
