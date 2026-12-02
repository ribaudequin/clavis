# Clavis Build Manual

Cross-platform build guide for Clavis encrypted notes app.

## Overview

Clavis is packaged with **Electron Forge 6.4.2** (single build system). Release binaries are built **remotely on GitHub Actions** native runners (Linux / Windows / macOS) and published automatically on tag push. Local Linux builds are also supported.

**Targets:** `.deb` + `.AppImage` (Linux) · Squirrel `.exe` + Portable `.zip` (Windows) · `.dmg` (macOS).

> **No `.rpm` target.** It was dropped — `rpmbuild` fails when stripping the argon2 prebuilds. See `/MEMORY/HISTORY.md` (2026-09-26).

Artefacts land in `out/make/<maker>/x64/` (Forge default `directories.output`, gitignored).

## Prerequisites

- Node.js 22+ (LTS recommended) — CI uses Node 24
- npm 10+
- Linux local builds: `dpkg-dev` + `fakeroot` for `.deb`, `squashfs-tools` for AppImage
- CI does the Windows/macOS builds (native runners) — no Wine needed
- GitHub CLI (`gh`) for manual releases

## Quick Start

```bash
# Install dependencies
npm ci

# Local Linux build (deb + AppImage, via Forge)
npm run build
npm run make

# Or the single command
npm run release
```

`npm run make` runs only the makers for the **current platform**, so on Linux you get `.deb` + `.AppImage` and nothing else.

For Windows/macOS artefacts, push a tag to trigger the GitHub Actions workflow (`release.yml`).

## Scripts

### `npm run build`
Compiles TypeScript + bundles renderer via Vite:
- `dist/main/` — main process (CommonJS)
- `dist/renderer/` — React app (Vite ESM)

### `npm run make`
`electron-forge make` — packages + makes all targets for the **current platform**:
- Linux: `.deb` + `.AppImage`
- Windows: Squirrel `.exe` + Portable `.zip` (`.nupkg` is an intermediate, also uploaded)
- macOS: `.dmg`

Restrict to one platform with `npm run make -- --platform=linux`.

> There is **no `postMake` hook**. A `postMake` (camelCase) script never fires — npm only looks for `pre<name>` / `post<name>` in lower case (`postmake`). It and `scripts/generate-latest-yml.mjs` were removed on 2026-10-03: they produced `latest.yml` metadata for `electron-updater`, which BS-06 replaced with a manual GitHub Releases check in the main process. Neither is referenced by the code or CI.

### `npm run release`
`clean && build && make` (all-in-one for the current platform).

### Quality gates (also run in CI)

| Command | Checks |
|---------|--------|
| `npm run lint` | ESLint (`no-explicit-any` must stay at 0) |
| `npm run typecheck` | `tsc --noEmit` — build config: main + shared process sources (`src/renderer` excluded) |
| `npm run typecheck:all` | `tsc -p tsconfig.test.json` — the full typecheck: `src/renderer` + main + shared + `tests/**` (everything the build config excludes) |
| `npm test` | Vitest |

`tsconfig.test.json` includes `tests/**/*.ts` **and** `tests/**/*.tsx`, so the component tests and `tests/e2e/**` are typechecked by `typecheck:all`. The renderer sources are pulled into that same program through those test imports, which is how a type error in a `.tsx` component surfaces here even though `tsconfig.json` excludes `src/renderer` (P2.24, closed 2026-10-04; QA-06 renamed the script from `typecheck:test` to `typecheck:all` to reflect that it is the real, full typecheck).

## Key Config Files

| File | Purpose |
|------|---------|
| `package.json` → `config.forge` | electron-forge config — single source of truth for makers, packager icon, `asar.unpack` for argon2 |
| `.github/workflows/release.yml` | CI: `quality` gate → `e2e` (pt/en) → `e2e-cross` (Windows/macOS, gates the release — REL-02) → `build` matrix (ubuntu/windows/macos) → `release` |
| `vite.config.mts` | Renderer bundling (React + Tailwind + SVGR, manual chunks) |
| `tsconfig.json` | TypeScript config — `module: CommonJS` (main process); `src/renderer` excluded |
| `tsconfig.test.json` | TypeScript config for the test suite (`src/main` + `src/shared` + `tests/**/*.ts`) |
| `scripts/build-appimage-local.mjs` | Local helper: `clean` → `build` → `make --platform=linux` |

> **`forge.config.mts` no longer exists.** Electron Forge 6.4.2 resolves config via `interpret`, whose extension map does **not** include `.mts`, so the file was silently ignored (no `makers` → `Could not find any make targets`). Config moved to `package.json` → `config.forge` in 2026-09-26. Do not re-introduce `forge.config.mts`.

## CI/CD Workflow

`.github/workflows/release.yml`:
- **quality** job (`ubuntu-latest`, every push/PR): `npm ci` → `lint` → `typecheck:all` → `typecheck` → `test`.
- **e2e** job (`needs: quality`, `ubuntu-latest`, every push/PR): matrix `language: [en, pt]` → `npm run package` → Playwright against the packaged build. Chromium reads `LANGUAGE`, not `LANG`.
- **e2e-cross** job (`needs: quality`, matrix `windows-latest` / `macos-latest`, tags and `workflow_dispatch`): the same suite on the other two platforms. It **gates the release** (REL-02): `release` needs it, so a tag whose Windows or macOS leg is red or skipped does not publish.
- **build** job (matrix `ubuntu-latest` / `windows-latest` / `macos-latest`, `needs: [quality, e2e]`, gated to `v*` tags): `npm ci` (Windows uses `--ignore-scripts` to keep argon2 prebuilds) → Squirrel `7z.exe` fix → Linux packaging tools → `npm run build` → `npm run make`. Uploads artefacts as `clavis-<os>-<ref>`; the Linux leg also runs the e2e suite against the AppImage before upload, and the macOS leg renames the `.dmg` to `clavis-<version>.dmg` so it can satisfy the release name check.
- **release** job (`needs: [build, e2e-cross]`, push event on a `v*` tag): downloads all artefacts, verifies every name contains the tag's version, **writes `dist/SHA256SUMS`** (bare asset names, spaces normalised to dots because GitHub renames assets) and publishes the GitHub Release with that file among the assets and auto-generated notes.

A tag run is 9 job instances: `quality`, `e2e` ×2, `e2e-cross` ×2, `build` ×3, `release`. Push `main` **before** the tag so the gates run against the exact commit being released:

```bash
git push origin main
git tag v<version>
git push origin v<version>
```

## Version Bump

```bash
npm version <version> --no-git-tag-version   # package.json and package-lock.json, together
GITHUB_REF_NAME=v<version> npm run check:tag # exits 1 if the tag and the manifest disagree
```

The bump is still **manual**, but it is no longer unguarded: `scripts/check-tag-version.sh` runs in the
`quality` job of every tag build and fails when the tag name and `package.json` disagree. That is exactly how
`v0.6.13-beta` published `0.6.12` binaries — the tag was created, the manifest was not bumped, and the in-app
update check then offered every 0.6.12 user a download identical to what they already had. Bump, run the guard,
commit, push `main`, then tag. The release job additionally verifies that every downloaded artifact's name
contains the version, and writes `dist/SHA256SUMS` — published alongside the binaries, so `sha256sum -c SHA256SUMS`
verifies every download.

Verify the packaged result instead of trusting the file name — from a scratch directory, because `extract-file` writes into the current one:

```bash
npx @electron/asar extract-file out/clavis-linux-x64/resources/app.asar package.json
```

The extracted `package.json` proves the **version**. It cannot prove `config.forge`: Forge deletes that key from the copy it puts in the asar, so `config: {}` is what a correct build looks like. Check makers, the ad-hoc-sign plugin and `packagerConfig.icon` in the source manifest.

## Releases

CI (recommended): push a `v*` tag → workflow builds all 3 platforms and creates the Release with 7 assets (`.deb`, `.AppImage`, `.exe`, `.nupkg`, `.zip`, `.dmg`, `SHA256SUMS`).

Manual fallback (Linux only): after `npm run make`, the artefacts are in `out/make/deb/x64/` and `out/make/AppImage/x64/`.

## Troubleshooting

### Missing maker targets ("Could not find any make targets")
Forge 6.4.2 ignores `forge.config.mts`. The single source of truth is `package.json` → `config.forge.makers` (array of `{ name, platforms, config }`). Verify with `node -e "console.log(require('./package.json').config.forge.makers)"`.

### AppImage "Cannot find module electron-log"
Ensure `electron-log` is in `dependencies` (not `devDependencies`) in package.json.

### ASAR integrity / missing native modules
`argon2` is unpacked from the ASAR via `config.forge.packagerConfig.asar.unpack`. Note that the prebuilt binaries live in `prebuilds/<platform>/`, **not** `build/Release/`. Verify on an unpacked AppImage:
```bash
cd /tmp && /path/to/clavis-x64.AppImage --appimage-extract
ls squashfs-root/usr/lib/clavis/resources/app.asar.unpacked/node_modules/argon2/prebuilds/linux-x64/
npx asar list squashfs-root/usr/lib/clavis/resources/app.asar | grep '@phc/format'   # argon2 dep, must be inside the ASAR
```
Then confirm the native module actually works (returns a 32-byte raw hash):
```bash
node -e "const a=require('./squashfs-root/usr/lib/clavis/resources/app.asar.unpacked/node_modules/argon2/argon2.cjs'); a.hash(Buffer.from('x'),{type:a.argon2id,timeCost:3,memoryCost:65536,parallelism:4,salt:require('crypto').randomBytes(16),raw:true}).then(h=>console.log(h.length))"
```

### Headless smoke test of a built AppImage
```bash
HOME=/tmp/clavis-test XDG_CONFIG_HOME=/tmp/clavis-test/config XDG_DATA_HOME=/tmp/clavis-test/data \
  timeout 25 ./out/make/AppImage/x64/clavis-<version>-x64.AppImage --no-sandbox
```
Expect `Clavis started` followed by `Drawers listed {count:N}` — the second line proves the renderer loaded and completed an IPC round-trip. `exit=124` just means `timeout` stopped it.

### The app icon is missing from the Windows executable (or the macOS `.app`)

**The three formats have to sit side by side with the same basename.**
`config.forge.packagerConfig.icon` is one path, and electron-packager resolves the
platform's format by **rewriting the extension in place** — `.png` becomes `.ico` on
Windows and `.icns` on macOS, in the same directory. If the rewritten file is not
there, the icon is skipped and the executable keeps Electron's default.

So the layout is the fix, not the path:

```
icons/clavis.png     ← what packagerConfig.icon points at
icons/clavis.ico     ← what the packager looks for on win32
icons/clavis.icns    ← what the packager looks for on darwin
```

**And it fails SILENTLY.** Forge hardcodes `quiet: true` on the packager options, and
electron-packager's `common.warning()` prints nothing when `quiet` is set — so the
"Could not find icon" line never reaches the build log, local or on CI. The guard is
`tests/packaging-icon.test.ts`, which calls the packager's own resolution and asserts
that each platform's format resolves to a file that exists.

To check a built executable by hand:

```bash
npm run package -- --platform=win32
python3 - <<'EOF'
import struct
exe = open('out/clavis-win32-x64/clavis.exe','rb').read()
ico = open('icons/clavis.ico','rb').read()
count = struct.unpack_from('<H', ico, 4)[0]
for i in range(count):
    w,h,_,_,_,_,size,off = struct.unpack_from('<BBBBHHII', ico, 6+i*16)
    blob = ico[off:off+size]
    if blob[:8] == b'\x89PNG\r\n\x1a\n':
        print(w or 256, 'presente' if exe.find(blob) != -1 else 'AUSENTE')
EOF
```

The `.ico` is PNG-based, so each size is a PNG that can be searched for byte-for-byte
in the executable. Nine sizes present means the icon is embedded.

### Windows cross-build from Linux now needs Wine

`electron-packager` needs Wine to run `rcedit`, which is what writes the icon (and the
version metadata) into a Windows executable. It says so and refuses to continue:
*"Wine is required to use the appCopyright, appVersion, buildVersion, icon, and
win32metadata parameters for Windows targets."* That is not a regression — it is the
price of a Windows build that carries the right icon. The CI is unaffected: it builds
Windows on the native `windows-latest` runner, where `rcedit` runs natively.

On Debian/Ubuntu the binary is `wine64`, which is not always on `PATH`
(it lives in `/usr/lib/wine/`), and electron-packager looks for it by name:
```bash
mkdir -p /tmp/winebin && ln -sf /usr/lib/wine/wine64 /tmp/winebin/wine64
PATH="/tmp/winebin:$PATH" npm run package -- --platform=win32
```

### Windows `argon2` invalid Win32 application (legacy)
Previously cross-built via Linux/Wine, fixed by `scripts/afterPack.js` (now in `scripts/backup/`). **No longer needed** — Windows builds run on the native `windows-latest` runner, so `argon2` is compiled as PE32+ natively.

## Artifacts Checklist

Before release, verify all 7 published assets:
- [ ] `.deb` — installs on Ubuntu/Debian, launches, creates drawer
- [ ] `.AppImage` — runs on Arch/Fedora/Ubuntu (FUSE), launches, creates drawer
- [ ] `Portable.zip` — runs on Windows 10/11 without install, creates drawer
- [ ] `Setup.exe` (Squirrel) — installs on Windows, creates Start Menu entry, creates drawer
- [ ] `.nupkg` — Squirrel intermediate published alongside the installer
- [ ] `.dmg` — mounts + launches on macOS, creates drawer
- [ ] `SHA256SUMS` — `sha256sum -c SHA256SUMS` reports 6/6 `SUCESSO` against the downloaded binaries

## Security Notes

- Binaries are **unsigned** (no certificate-based code signing; the macOS `.app` is ad-hoc signed only)
- `argon2id` + `AES-256-GCM` encryption
- Token-based import (5-min expiry, single-use)
- CSP + sandbox enabled in renderer
