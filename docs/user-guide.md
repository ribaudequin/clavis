# Clavis User Guide

## Drawers
- Create: title + password (≥20 chars of any mix, or ≥12 chars with upper, lower, digit and symbol).
- Generate: the create form can generate a strong password (20 characters with upper, lower, digit and symbol) or a 20-digit numeric code, fills both password fields with it, and offers Copy (cleared from the clipboard after 30 seconds, like Copy content). If a password is already typed, the app asks before replacing it.
- Lock: an open drawer locks after 5 minutes without activity and at once when the screen locks or the app
  is suspended. Minimizing or hiding the window restarts the idle clock (it does not close a clean drawer at
  once); left minimized, the drawer locks after 5 minutes. A clean drawer closes on lock; unsaved edits are
  hidden and need the drawer password to show again.
- Edit: content + save. Two ceilings apply, and the app says which one refused the save: **10 M characters**
  (code points) and **10 M UTF-8 bytes**. The same count of characters can weigh more than the byte limit allows
  — `ã` is one character and two bytes — so the counter shown next to the editor is not the only limit that matters.
- Import / Export: `.clavis` encrypted files. Import never overwrites an existing drawer.
- Backup: the **Backup** button in the header exports or imports the whole vault as one `.clavis-vault` file (see [Vault backup](#vault-backup-clavis-vault)).

## Vault backup (.clavis-vault)

**Backup → Export vault** writes `token.clavis-vault` to the Downloads folder. The file holds every drawer in one
JSON envelope:

```json
{
  "format": "clavis-vault",
  "version": 1,
  "exportedAt": 1766000000000,
  "drawers": [ /* raw EncryptedDrawer records, one per drawer */ ]
}
```

Each drawer stays encrypted with its own password — there is no master password, and you still need each drawer's
password to open it. Titles, icons and timestamps are plaintext in the file (the same metadata a single `.clavis`
export already carries).

**Backup → Import vault** reads a `.clavis-vault` file. The whole file is validated before anything is written;
a corrupt or invalid file imports nothing. Drawers whose id already exists — including repeated ids inside the
same file — are skipped and counted in the report: `Vault imported: N imported, M skipped.` Nothing is ever
overwritten. Limits: up to 1 000 drawers and 256 MB per vault file.

## Settings

Click the **gear icon** in the header to open Settings.

- **Language:** System (default), English or Português. The choice applies at once and is saved.
- **Lock after inactivity:** 1, 5 (default) or 15 minutes, or Never. Screen lock and suspend still lock an open drawer.
- **Backup:** export all drawers to one `.clavis-vault` file, or import a vault. Drawers that already exist are skipped.
- **About & credits:** credits, support links, ETH/SOL addresses, version, and **Check for updates**. The GitHub request runs only when you press that button.

## Backups
Clavis keeps **three generations of backup** for every drawer, written alongside the live `.clavis` file in the
drawers directory. On every save, the previous state is rotated through `.clavis.bak`, `.clavis.bak.1`, and
`.clavis.bak.2` — oldest overwritten, newest preserved. Backups are encrypted (same cipher, same password), so
they carry no additional confidentiality risk.

### Recovery
If a drawer opens with content you do not recognise — for example, after a save that ran while the disk was
full, or a crash between the two renames in `atomicWrite` — the previous state is in the backup file.

**Automatic recovery:** on startup, Clavis checks for `.bak` files whose live `.clavis` is missing (the crash
window). If found, the backup is renamed back into place automatically.

**Manual recovery:** if the live file exists but its content is wrong, you can restore a previous generation:

1. Quit Clavis.
2. Find the drawer file in your data directory:
   - **Linux:** `~/.config/Clavis/drawers/<id>.clavis`
   - **Windows:** `%APPDATA%/Clavis/drawers/<id>.clavis`
   - **macOS:** `~/Library/Application Support/Clavis/drawers/<id>.clavis`
3. Look for `<id>.clavis.bak` (previous state), `<id>.clavis.bak.1` (two saves ago), or `<id>.clavis.bak.2`
   (three saves ago).
4. Rename the backup you want to restore to `<id>.clavis` (overwriting the current file).
5. Restart Clavis and unlock the drawer with its password.

## Password recovery
Not possible by design — AES-256-GCM + Argon2id, no backdoor.

## Security notes
- Drawer contents are AES-256-GCM ciphertext under an Argon2id key. Titles, timestamps and icon colours are
  plaintext in the `.clavis` file — see `SECURITY.md`.
- Passwords are never written to disk, and there is no recovery path.
- One instance per profile: a second launch on the same profile exits and focuses the first.
- The Linux `.deb` and `.AppImage` and the Windows/macOS builds are unsigned (macOS: ad-hoc signed, not
  notarised). `SECURITY.md` documents the consequences and the Gatekeeper/SmartScreen overrides.
