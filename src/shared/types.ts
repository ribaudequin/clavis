export enum ErrorCode {
  INVALID_ID = 'INVALID_ID',
  PASSWORD_TOO_SHORT = 'PASSWORD_TOO_SHORT',
  // The password passes the length/shape rule but is in the bundled common-password
  // list, or is a common word repeated as a phrase. Separate from PASSWORD_TOO_SHORT
  // so the user is told to choose a different password, not a longer one.
  PASSWORD_TOO_COMMON = 'PASSWORD_TOO_COMMON',
  DECRYPT_FAILED = 'DECRYPT_FAILED',
  WRONG_PASSWORD = 'WRONG_PASSWORD',
  // P2.5 — The new password equals the current one; refuse instead of pretending it changed.
  PASSWORD_UNCHANGED = 'PASSWORD_UNCHANGED',
  WRITE_FAILED = 'WRITE_FAILED',
  FILE_NOT_FOUND = 'FILE_NOT_FOUND',
  INVALID_JSON = 'INVALID_JSON',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  // SAV-02/SAV-03 — A size refusal is not a generic write failure: reusing
  // WRITE_FAILED renders "The operation could not be completed." and throws away
  // the only message that tells the user why their drawer will not open.
  CONTENT_TOO_LARGE = 'CONTENT_TOO_LARGE',
  // SAV-01 — The *character* cap (Zod's .max on content, which counts code points) is
  // a different limit from CONTENT_TOO_LARGE (bytes, and the drawer file's own
  // ceiling). They collapse into the same code today, so the user cannot be told
  // which one refused the save; this code names the code-point cap.
  CONTENT_TOO_LONG = 'CONTENT_TOO_LONG',
  // SEC-01 — A drawer encrypted with argon2id cannot be read on a build whose native
  // argon2 module failed to load. Reporting that as DECRYPT_FAILED would tell the user
  // their correct password is wrong and feed the unlock rate limiter.
  KDF_UNAVAILABLE = 'KDF_UNAVAILABLE',
  // DATA-03 — Store layer errors that were previously swallowed.
  // The drawers directory could not be read (permissions, I/O error, corrupted profile).
  DIRECTORY_UNREADABLE = 'DIRECTORY_UNREADABLE',
  // A specific drawer file could not be read (permissions, I/O error).
  DRAWER_UNREADABLE = 'DRAWER_UNREADABLE',
  // A drawer could not be deleted due to permission denied (distinct from not found).
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  // ARCH-02 — The update check could not reach GitHub (timeout, redirect refusal, non-2xx,
  // unparseable payload). Distinct from "no update available", which is a successful check
  // whose answer is null.
  UPDATE_CHECK_FAILED = 'UPDATE_CHECK_FAILED',
  // P2.2 — Whole-vault backup (.clavis-vault). Vault refusals get their own codes:
  // reusing INVALID_JSON, CONTENT_TOO_LARGE or FILE_NOT_FOUND tells the user a drawer
  // is invalid or too large when the file is a vault.
  VAULT_INVALID = 'VAULT_INVALID',
  VAULT_TOO_LARGE = 'VAULT_TOO_LARGE',
  VAULT_TOO_MANY_DRAWERS = 'VAULT_TOO_MANY_DRAWERS',
  VAULT_UNREADABLE = 'VAULT_UNREADABLE',
  // One drawer in the profile blocks the export; `details.title` names it.
  VAULT_BAD_DRAWER = 'VAULT_BAD_DRAWER',
  VAULT_TOKEN_EXPIRED = 'VAULT_TOKEN_EXPIRED',
}

export interface AppError {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

// ARCH-04 — The drawer shape is defined once, by the Zod schema in shared/schemas.ts,
// and the TypeScript type is derived from it. Imported here (type-only, so the renderer
// bundle does not pull in Zod) for the ElectronAPI signatures below and re-exported for
// callers that import their types from shared/types. DrawerMetadata used to live here as
// a hand-written duplicate; it was never imported and is gone.
import type { EncryptedDrawer } from './schemas.js';
export type { EncryptedDrawer };

export interface DrawerListItem {
  id: string;
  title: string;
  iconData: string;
  // P1.3 — used by the home-screen sort (newest/oldest first); never sorted here.
  updatedAt: number;
}

/**
 * How a download ended.
 *
 * `completed` is the only one that means the file was written; `cancelled` is the user
 * closing the save dialog and `interrupted` is the transfer failing (a disk error, or
 * the blob being gone before Chromium took it).
 */
export type DownloadOutcome = 'completed' | 'cancelled' | 'interrupted';

/** What the main process knows about a finished download. */
export interface DownloadResult {
  /** The file name Chromium gave it — the renderer matches the pending export by it. */
  fileName: string;
  outcome: DownloadOutcome;
  /** UX-06 — Token returned by export-drawer; matches the renderer's pendingExports key. */
  token?: string;
}

// Settings — language preference and idle-lock timeout. `locale: 'system'` follows the
// operating system; the resolved locale is computed in main (one owner for both the
// renderer and the context menu). No theme field: dark styles do not exist yet.
export type SettingsLocale = 'system' | 'en' | 'pt-PT';
export type IdleLockSetting = 1 | 5 | 15 | 'never';

export interface Settings {
  locale: SettingsLocale;
  idleLockMinutes: IdleLockSetting;
}

export type SettingsPatch = Partial<Settings>;

export interface SettingsState {
  settings: Settings;
  resolvedLocale: 'en' | 'pt-PT';
}

export interface ElectronAPI {
  listDrawers: () => Promise<Result<DrawerListItem[]>>;
  createDrawer: (title: string, password: string) => Promise<Result<EncryptedDrawer>>;
  unlockDrawer: (id: string, password: string) => Promise<Result<{ title: string; content: string; iconData: string } | null>>;
  /**
   * How long the *next* unlock attempt on this drawer would wait, in milliseconds.
   *
   * A read-only query, not a decision: the unlock path computes the delay itself at
   * attempt time. The renderer asks so it can show the countdown, and the answer is
   * exact because the only writer of the counter is a failed attempt — the attempt in
   * question is the one about to be made.
   */
  getUnlockDelay: (id: string) => Promise<Result<number>>;
  saveDrawer: (id: string, password: string, title: string, content: string) => Promise<Result<void>>;
  changeDrawerPassword: (id: string, currentPassword: string, newPassword: string) => Promise<Result<void>>;
  deleteDrawer: (id: string) => Promise<Result<void>>;
  // UX-06 — Returns token + content; renderer uses token as pendingExports key.
  exportDrawer: (id: string) => Promise<Result<{ token: string; content: string }>>;
  /**
   * How the export download ended.
   *
   * The renderer hands Chromium a blob URL and a download filename; the blob URL can
   * only be revoked once the browser is done with it, and only the main process knows
   * when that is — the renderer gets no download event. This is a push, not a query:
   * the app is the only thing that downloads, so the notification carries the file
   * name and the renderer matches it to the export that is waiting for it.
   *
   * Returns the unsubscribe function.
   */
  onExportDownloadDone: (listener: (result: DownloadResult) => void) => () => void;
  // P1.1 — The main process asks the open drawer to lock (idle timeout, screen
  // lock, suspend, window minimise/hide). Returns the unsubscribe function.
  onLockRequest: (listener: () => void) => () => void;
  importDrawer: (token: string) => Promise<Result<void>>;
  // P1.1 — Reports user activity so the main process can reset its idle-lock
  // timer while a drawer is open.
  reportActivity: () => Promise<Result<void>>;
  // P2.2 — Whole-vault backup (.clavis-vault). Export returns a token + content,
  // like exportDrawer; the download outcome arrives on onExportDownloadDone and is
  // matched by token. Import reports how many drawers were imported and how many
  // were skipped because a drawer with the same id already existed.
  exportVault: () => Promise<Result<{ token: string; content: string }>>;
  openVaultFile: () => Promise<Result<{ token: string; fileName: string } | null>>;
  importVault: (token: string) => Promise<Result<{ imported: number; skipped: number }>>;
  // P1.2 — Copies a secret to the clipboard from the main process; the clipboard
  // is cleared automatically after a short delay (see COPY_SECRET_CLEAR_MS).
  copySecret: (text: string) => Promise<Result<void>>;
  openFile: () => Promise<Result<{ token: string; fileName: string } | null>>;
  restartApp: () => Promise<Result<void>>;
  getAppVersion: () => Promise<Result<string>>;
  /**
   * ARCH-02 — A failed check is a value, not an absence.
   *
   * `ok: false` means GitHub could not be reached; `ok: true, data: null` means the
   * check succeeded and no newer release exists. Before this, both arrived as null and
   * the About card silently dropped its version line when the network was down.
   */
  checkUpdate: () => Promise<Result<{ tag_name?: string } | null>>;
  // Settings — language and idle-lock timeout. `resolvedLocale` is computed by main
  // (settings locale, or app.getLocale() when the setting is 'system'), so the UI and
  // the context menu share one answer for "system".
  getSettings: () => Promise<Result<SettingsState>>;
  setSettings: (patch: SettingsPatch) => Promise<Result<SettingsState>>;
  // Push after a successful set-settings. Returns the unsubscribe function.
  onSettingsChanged: (listener: (state: SettingsState) => void) => () => void;
}
