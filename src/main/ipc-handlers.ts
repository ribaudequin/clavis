import * as path from 'path';
import * as fs from 'fs/promises';
import { randomUUID } from 'crypto';
import { app, clipboard } from 'electron';
import type { Dialog } from 'electron';
import type { ClientRequest } from 'http';
import https from 'https';
import { z } from 'zod';
import {
  ensureDataDir,
  listDrawers,
  createDrawer,
  unlockDrawer,
  saveDrawer,
  changeDrawerPassword,
  deleteDrawer,
  readDrawerRaw,
  importDrawerRaw,
  exportVaultRaw,
  importVaultRaw,
  MAX_VAULT_FILE_SIZE,
  DrawerAlreadyExistsError,
  FileTooLargeError,
  MAX_DRAWER_FILE_SIZE,
  ListDrawersResult,
  ReadDrawerRawResult,
  DeleteDrawerResult,
} from './store.js';
import type { UnlockFailureReason, SaveFailureReason, ChangeDrawerPasswordFailureReason } from './store.js';
import {
  CreateDrawerSchema,
  UnlockDrawerSchema,
  SaveDrawerSchema,
  ChangeDrawerPasswordSchema,
  SAME_PASSWORD_MESSAGE,
  DeleteDrawerSchema,
  DrawerIdSchema,
  ExportDrawerSchema,
  ImportDrawerSchema,
  ImportVaultSchema,
  CopySecretSchema,
} from './validation.js';
import { Result, ErrorCode, DrawerListItem, EncryptedDrawer, SettingsState } from '../shared/types.js';
import { CHANNELS } from '../shared/channels.js';
import { SettingsPatchSchema } from '../shared/schemas.js';
import { getSettingsState, updateSettings } from './settings.js';
import type { Channel } from '../shared/channels.js';
import { logger } from './logger.js';
import { validateVaultPassword } from '../shared/password-policy.js';

export type IpcListener = (event: unknown, ...args: string[]) => unknown;

const allowedImportPaths = new Map<string, string>();
const importTimers: NodeJS.Timeout[] = [];
// SEC-04 — cap the token map to prevent unbounded growth from cancelled/stuck dialogs
const MAX_IMPORT_TOKENS = 8;

// UX-06 / P2.2 — Export tokens -> content (single drawers and vaults share this map;
// tokens are UUIDs and each export gets its own). Populated by export-drawer and
// export-vault; cleaned up by downloads.ts when the download completes (so the blob
// URL can be revoked). Capped oldest-out so a stream of downloads that never end
// cannot grow the map without bound.
export const pendingExports = new Map<string, string>(); // token -> content
const MAX_PENDING_EXPORTS = 8;

function rememberPendingExport(token: string, content: string): void {
  if (pendingExports.size >= MAX_PENDING_EXPORTS) {
    const oldest = pendingExports.keys().next().value;
    if (oldest !== undefined) pendingExports.delete(oldest);
  }
  pendingExports.set(token, content);
}

// One-shot dialog token for an allowed import path, with the existing token cap and
// five-minute expiry shared by drawer and vault imports.
function rememberImportPath(filePath: string): string {
  const token = randomUUID();
  if (allowedImportPaths.size >= MAX_IMPORT_TOKENS) {
    const oldest = allowedImportPaths.keys().next().value;
    if (oldest) allowedImportPaths.delete(oldest);
  }
  allowedImportPaths.set(token, filePath);
  const timer = setTimeout(() => {
    allowedImportPaths.delete(token);
    const idx = importTimers.indexOf(timer);
    if (idx >= 0) importTimers.splice(idx, 1);
  }, 5 * 60 * 1000);
  importTimers.push(timer);
  return token;
}

// Without a deadline a stalled GitHub request leaves the check-update promise
// unsettled forever: the Settings modal awaits it inside Promise.all when the user
// presses Check for updates, so the button stays on "checking" for the rest of the session.
const CHECK_UPDATE_TIMEOUT_MS = 5_000;

// The release payload is third-party input, so tag_name is either a string or
// absent — never coerced from whatever shape the wire delivers.
const GitHubReleaseSchema = z.object({ tag_name: z.string().optional() });

const LATEST_RELEASE_URL = 'https://api.github.com/repos/ribaudequin/clavis/releases/latest';

// GitHub redirects the /latest endpoint when a repository has been moved or renamed.
// Following the chain is what keeps the check working through that; the cap is what
// keeps a redirect loop from holding the request open until the timeout.
const CHECK_UPDATE_MAX_REDIRECTS = 5;
const CHECK_UPDATE_REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

// The release payload is a few kilobytes; 256 KiB is two orders of magnitude of
// headroom and small enough that a hostile response cannot exhaust the main process.
const CHECK_UPDATE_MAX_BODY_CHARS = 256 * 1024;

export function clearImportTimers(): void {
  importTimers.forEach((t) => clearTimeout(t));
  importTimers.length = 0;
}

// P1.2 — Clipboard auto-clear. The clipboard is owned by the main process: a
// renderer timer is throttled when the window is hidden and `navigator.clipboard`
// is not available to every surface. One pending clear at a time; a new copy
// replaces the previous timer, and the clear only runs if the clipboard still
// holds the copied text (so a later copy made elsewhere is never erased).
export const COPY_SECRET_CLEAR_MS = 30_000;

let copySecretTimer: NodeJS.Timeout | null = null;
let lastCopiedSecret: string | null = null;
// Bumped on every new copy. A pending clear captures the value before it awaits
// `clipboard.readText()`; if a new copy started during that await, the clear must
// not erase the newer text.
let copySecretGeneration = 0;

function cancelCopySecretTimer(): void {
  if (copySecretTimer !== null) {
    clearTimeout(copySecretTimer);
    copySecretTimer = null;
  }
}

async function clearClipboardIfStillSecret(): Promise<void> {
  const secret = lastCopiedSecret;
  lastCopiedSecret = null;
  if (secret === null) return;
  const generation = copySecretGeneration;
  try {
    if ((await clipboard.readText()) === secret && generation === copySecretGeneration) {
      clipboard.clear();
    }
  } catch (e) {
    logger.warn('copy-secret: clipboard clear failed', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

// True while a copied secret is still waiting for its clear. `will-quit` only
// needs to wait for the async clipboard API in that case; deferring the quit when
// there is nothing to clear made the app hang on close.
export function hasPendingClipboardSecret(): boolean {
  return lastCopiedSecret !== null;
}

// Called from `will-quit`: cancels the pending timer and clears the clipboard if
// it still holds the secret, so quitting does not leave the secret behind.
export async function clearClipboardTimer(): Promise<void> {
  cancelCopySecretTimer();
  await clearClipboardIfStillSecret();
}

// P0.6 — Rate limiting for unlock attempts
interface RateLimitState {
  count: number;
  lastAttempt: number;
}
const unlockRateLimits = new Map<string, RateLimitState>();

function getUnlockDelay(id: string): number {
  const state = unlockRateLimits.get(id);
  if (!state) return 0;
  const now = Date.now();
  if (now - state.lastAttempt > 120_000) {
    unlockRateLimits.delete(id); // reset after 2 min of inactivity
    return 0;
  }
  if (state.count >= 10) return 30_000; // progressive lockout
  if (state.count >= 5) return 5_000;
  if (state.count >= 3) return 1_000;
  return 0;
}

// P0.6 — Serialise unlock attempts per drawer. The delay is read before the attempt
// runs and the counter only moves when it fails; two overlapping attempts used to read
// the same pre-failure count, both see delay 0, and derive keys in parallel. Each
// attempt now waits for the previous one on the same id to finish before reading the
// ladder, so the delay and the counter always describe the same history.
const unlockQueues = new Map<string, Promise<void>>();

async function withUnlockQueue<T>(id: string, op: () => Promise<T>): Promise<T> {
  const previous = unlockQueues.get(id) ?? Promise.resolve();
  const run = previous.then(op);
  // The next caller waits for `run` to settle, including a rejection.
  const tail = run.then(() => {}, () => {});
  unlockQueues.set(id, tail);
  try {
    return await run;
  } finally {
    if (unlockQueues.get(id) === tail) unlockQueues.delete(id);
  }
}

// P0.6/P2.5 — One owner for the unlock queue, delay and failure counter. Both
// unlock-drawer and change-drawer-password verify a drawer password, so both must
// share the same per-drawer queue and ladder; keeping the ladder here stops the two
// paths from drifting apart.
async function runRateLimitedAttempt<T, F extends string>(params: {
  id: string;
  label: string;
  errors: Record<F, { code: ErrorCode; message: string }>;
  getDelay: (id: string) => number;
  attempt: () => Promise<{ ok: true; data: T } | { ok: false; reason: F }>;
}): Promise<Result<T>> {
  const { id, label, errors, getDelay, attempt } = params;
  return withUnlockQueue(id, async () => {
    const delay = getDelay(id);
    if (delay > 0) {
      logger.warn(`${label} rate-limited`, { id, delayMs: delay });
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const result = await attempt();
    if (!result.ok) {
      // P0.6 — Only a wrong password is a guess. An oversized, corrupt or
      // unreadable drawer is not evidence of anything, and counting those walked
      // users into the lockout for a password that was never incorrect.
      if ((result.reason as string) === 'wrong_password') {
        const state = unlockRateLimits.get(id) || { count: 0, lastAttempt: 0 };
        state.count += 1;
        state.lastAttempt = Date.now();
        unlockRateLimits.set(id, state);
        logger.warn(`${label} failed: incorrect password`, { id, attemptCount: state.count });
      } else {
        logger.warn(`${label} refused`, { id, reason: result.reason });
      }
      const mapped = errors[result.reason];
      return { ok: false, error: { code: mapped.code, message: mapped.message } };
    }
    unlockRateLimits.delete(id);
    return { ok: true, data: result.data };
  });
}

export function __resetAllowedImportPaths(): void {
  allowedImportPaths.clear();
}

export interface IpcDeps {
  ipcMain: {
    handle: (channel: Channel, listener: IpcListener) => void;
  };
  dialog: Pick<Dialog, 'showOpenDialog'>;
  /**
   * The unlock delay policy, injected so a test can replace it without reaching
   * into module state.
   *
   * It is a seam rather than a module-level import because the policy has to have
   * exactly one owner (getUnlockDelay below) and *two* readers: the unlock path
   * that applies the wait, and the read-only query that tells the renderer how
   * long the wait is. Both read it through here, so they cannot drift.
   */
  getUnlockDelay?: (id: string) => number;
  /** P1.1 — Resets the main-process idle-lock timer on a renderer activity tick. */
  onActivity?: () => void;
  /**
   * Called after a successful set-settings with the new state. index.ts uses it to
   * refresh the idle-lock timeout and to push settings-changed to the window.
   */
  onSettingsChanged?: (state: SettingsState) => void;
}

// SAV-02 — The six ways an unlock can fail used to share one message and one
// rate-limiter increment, so a correct password against an oversized or corrupt
// drawer told the user it was wrong and then locked them out for retrying it.
// tError resolves user-visible text from the code alone (every error.* key exists,
// so the message below is for the logs), which is why 'too_large' needs a code of
// its own rather than a re-worded DECRYPT_FAILED.
const UNLOCK_ERRORS: Record<UnlockFailureReason, { code: ErrorCode; message: string }> = {
  invalid_id: { code: ErrorCode.VALIDATION_ERROR, message: 'Invalid drawer ID' },
  read_failed: { code: ErrorCode.FILE_NOT_FOUND, message: 'Failed to read the drawer file' },
  parse_failed: { code: ErrorCode.INVALID_JSON, message: 'The drawer file is corrupt' },
  corrupt_metadata: { code: ErrorCode.INVALID_JSON, message: 'The drawer metadata is corrupt' },
  kdf_out_of_bounds: { code: ErrorCode.VALIDATION_ERROR, message: 'Drawer key derivation parameters are out of bounds' },
  kdf_backend_unavailable: { code: ErrorCode.KDF_UNAVAILABLE, message: 'This drawer requires a KDF backend this build does not include' },
  too_large: { code: ErrorCode.CONTENT_TOO_LARGE, message: 'Drawer content exceeds the maximum size' },
  wrong_password: { code: ErrorCode.DECRYPT_FAILED, message: 'Incorrect password or drawer not found' },
};

// SAV-03 — Same reasoning for the write side: a store that refuses a note for
// being too large must not be reported as a bad password, which is what the bare
// boolean used to do. 'password_too_weak' used to sit in this map; saveDrawer cannot
// produce it (see SaveFailureReason) and its presence had two tests asserting a
// failure that does not exist. DATA-02 adds 'parse_failed' and 'corrupt_metadata' —
// both map to INVALID_JSON so the renderer shows a distinct message without
// incrementing the rate limiter.
const SAVE_ERRORS: Record<SaveFailureReason, { code: ErrorCode; message: string }> = {
  invalid_id: { code: ErrorCode.VALIDATION_ERROR, message: 'Invalid drawer ID' },
  wrong_password: { code: ErrorCode.WRONG_PASSWORD, message: 'Password is incorrect' },
  kdf_out_of_bounds: { code: ErrorCode.VALIDATION_ERROR, message: 'Drawer key derivation parameters are out of bounds' },
  kdf_backend_unavailable: { code: ErrorCode.KDF_UNAVAILABLE, message: 'This drawer requires a KDF backend this build does not include' },
  content_too_large: { code: ErrorCode.CONTENT_TOO_LARGE, message: 'Content exceeds the maximum size' },
  too_large: { code: ErrorCode.CONTENT_TOO_LARGE, message: 'Drawer file exceeds the maximum size' },
  parse_failed: { code: ErrorCode.INVALID_JSON, message: 'Drawer file is not valid JSON' },
  corrupt_metadata: { code: ErrorCode.INVALID_JSON, message: 'Drawer metadata is corrupted or malformed' },
  write_failed: { code: ErrorCode.WRITE_FAILED, message: 'Failed to save drawer' },
};

const CHANGE_PASSWORD_ERRORS: Record<ChangeDrawerPasswordFailureReason, { code: ErrorCode; message: string }> = {
  ...UNLOCK_ERRORS,
  wrong_password: { code: ErrorCode.WRONG_PASSWORD, message: 'Current password is incorrect' },
  same_password: { code: ErrorCode.PASSWORD_UNCHANGED, message: 'New password must be different from the current password' },
  weak_password: { code: ErrorCode.VALIDATION_ERROR, message: 'New password does not meet the password policy' },
  write_failed: { code: ErrorCode.WRITE_FAILED, message: 'Failed to change drawer password' },
};

// HYG-22 — The only password-policy issue CreateDrawerSchema can raise: the refine
// that applies isPasswordCompliant. Zod tags a failed refine as 'custom', and it is
// the sole source of that code on this schema, so path + code identifies it without
// reading the message. Matching on the wording instead meant that reword either side
// — the schema's message or store.ts's throw — and the create path silently degraded
// to WRITE_FAILED / "Failed to create drawer": the same cause, reported as a
// different failure.
function isPasswordPolicyIssue(issue: z.core.$ZodIssue): boolean {
  return issue.path[0] === 'password' && issue.code === 'custom';
}

/**
 * The one owner of the Zod → Result mapping.
 *
 * Every schema-validated channel used to repeat the same try / ZodError /
 * generic-error scaffolding, which meant a new channel could invent a fourth
 * error shape by copying the wrong one. The scaffolding lives here; a handler
 * supplies only its schema, its body and the failure it reports when the body
 * throws something that is not a validation error.
 *
 * `mapZodError` is the escape hatch for the two channels that must answer a
 * specific code instead of VALIDATION_ERROR (create-drawer's password policy,
 * save-drawer's code-point cap). Returning null falls through to the generic
 * validation answer.
 */
async function handleValidated<S, D>(
  handler: string,
  schema: z.ZodType<S>,
  args: unknown,
  body: (validated: S) => Promise<Result<D>>,
  failure: { code: ErrorCode; message: string },
  options?: {
    context?: Record<string, unknown>;
    mapZodError?: (error: z.ZodError) => Result<D> | null;
  },
): Promise<Result<D>> {
  try {
    logger.debug('IPC handler called', { handler, ...options?.context });
    const validated = schema.parse(args);
    return await body(validated);
  } catch (e) {
    if (e instanceof z.ZodError) {
      logger.warn(`${handler} validation failed`, { issues: e.issues.length });
      const mapped = options?.mapZodError?.(e);
      if (mapped) return mapped;
      return {
        ok: false,
        error: {
          code: ErrorCode.VALIDATION_ERROR,
          message: e.issues[0]?.message || 'Validation failed',
        },
      };
    }
    logger.error(`${handler} failed`, { error: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: { code: failure.code, message: failure.message } };
  }
}

export function registerIpcHandlers(deps: IpcDeps): void {
  const { ipcMain, dialog } = deps;
  // The policy has one owner; this is the only way either reader gets to it.
  const unlockDelayFor = deps.getUnlockDelay ?? getUnlockDelay;

  ipcMain.handle(CHANNELS.LIST_DRAWERS, async (): Promise<Result<DrawerListItem[]>> => {
    logger.debug('IPC handler called', { handler: 'list-drawers' });
    const result = await listDrawers();
    if (!result.ok) {
      logger.error('list-drawers failed: directory unreadable', {});
      return {
        ok: false,
        error: {
          code: ErrorCode.DIRECTORY_UNREADABLE,
          message: 'The drawer folder could not be read — check permissions',
          // details: undefined (ERR-01 fixed),
        },
      };
    }
    return { ok: true, data: result.drawers };
  });

  ipcMain.handle(CHANNELS.CREATE_DRAWER, async (_e, title: string, password: string): Promise<Result<EncryptedDrawer>> =>
    handleValidated(
      'create-drawer',
      CreateDrawerSchema,
      { title, password },
      async (validated) => {
        const data = await createDrawer(validated.title, validated.password);
        return { ok: true, data };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to create drawer' },
      {
        context: { titleLength: title?.length || 0 },
        mapZodError: (e) => {
          // Checked before the generic branch so a weak password reaches the renderer as
          // the one code with a translation for it. PASSWORD_TOO_SHORT wins over a
          // co-occurring too_big because a password over 128 characters is still not
          // policy-compliant, and the fix the user needs is a different password.
          const policyIssue = e.issues.find(isPasswordPolicyIssue);
          if (!policyIssue) return null;
          logger.warn('create-drawer password policy violated', {});
          const reason = validateVaultPassword(password).reason;
          const code =
            reason === 'common' || reason === 'repeated'
              ? ErrorCode.PASSWORD_TOO_COMMON
              : ErrorCode.PASSWORD_TOO_SHORT;
          return {
            ok: false,
            error: { code, message: policyIssue.message },
          };
        },
      },
    ),
  );

  ipcMain.handle(CHANNELS.UNLOCK_DRAWER, async (_e, id: string, password: string): Promise<Result<{ title: string; content: string; iconData: string } | null>> =>
    handleValidated(
      'unlock-drawer',
      UnlockDrawerSchema,
      { id, password },
      async (validated) =>
        runRateLimitedAttempt({
          id: validated.id,
          label: 'Unlock',
          errors: UNLOCK_ERRORS,
          getDelay: unlockDelayFor,
          attempt: () => unlockDrawer(validated.id, validated.password),
        }),
      { code: ErrorCode.DECRYPT_FAILED, message: 'Failed to unlock drawer' },
      { context: { id } },
    ),
  );

  // UX-08 — How long the *next* attempt on this drawer would wait.
  //
  // A read-only query, and the answer comes from the same function the unlock path
  // calls, so the countdown the renderer shows and the wait the user actually
  // suffers cannot be two different numbers (the project has already been bitten by
  // a policy written twice — HYG-22).
  //
  // The answer reflects the failures already counted when it is asked. An attempt still
  // in flight for the same id may fail before the next one starts; the unlock path
  // re-reads the ladder at its turn inside the per-id queue, so the wait the user is
  // actually served is always the current one.
  //
  // It is a query, not a decision. The unlock path still computes the delay itself
  // at attempt time — if it started trusting this answer, a stale query would become
  // a wrong wait.
  ipcMain.handle(CHANNELS.GET_UNLOCK_DELAY, async (_e, id: string): Promise<Result<number>> => {
    try {
      const validated = DrawerIdSchema.parse({ id });
      return { ok: true, data: unlockDelayFor(validated.id) };
    } catch (e) {
      // An id that is not a drawer's has no delay to report, and the unlock path
      // validates the same id on its own — so the honest answer here is "no wait",
      // not a refusal the renderer would have to turn into an error. Refusing would
      // also make this channel a way to probe the limiter's state for ids that are
      // not drawers.
      logger.warn('get-unlock-delay: invalid drawer ID', {
        issues: e instanceof z.ZodError ? e.issues.length : 0,
      });
      return { ok: true, data: 0 };
    }
  });

  ipcMain.handle(CHANNELS.SAVE_DRAWER, async (_e, id: string, password: string, title: string, content: string): Promise<Result<void>> =>
    handleValidated(
      'save-drawer',
      SaveDrawerSchema,
      { id, password, title, content },
      async (validated) => {
        const result = await saveDrawer(validated.id, validated.password, validated.title, validated.content);
        if (!result.ok) {
          const mapped = SAVE_ERRORS[result.reason];
          logger.warn('Save refused', { id, reason: result.reason });
          return { ok: false, error: { code: mapped.code, message: mapped.message } };
        }
        return { ok: true, data: undefined };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to save drawer' },
      {
        context: { id },
        mapZodError: (e) => {
          // Zod tags every .max() violation with code 'too_big' regardless of the message,
          // so that is the whole test. The message used to be sniffed for the word
          // "maximum" as a fallback — dead, because the code check always fires first, and
          // actively harmful, because any validation message containing that word would be
          // misreported as a size refusal.
          //
          // SAV-01 — This branch is the *code-point* cap, not the byte cap: it fires on
          // content that is too long by characters, while encrypt()'s ContentTooLargeError
          // fires on content that is too large by UTF-8 bytes. CONTENT_TOO_LARGE is left to
          // the byte cap and the drawer-file cap, so the user can be told which limit
          // refused the save (see error.content_too_long in the i18n error map).
          if (!e.issues.some((iss) => iss.code === 'too_big')) return null;
          return {
            ok: false,
            error: {
              code: ErrorCode.CONTENT_TOO_LONG,
              message: 'Content exceeds the maximum length',
            },
          };
        },
      },
    ),
  );

  ipcMain.handle(
    CHANNELS.CHANGE_DRAWER_PASSWORD,
    async (_e, id: string, currentPassword: string, newPassword: string): Promise<Result<void>> =>
      handleValidated(
        'change-drawer-password',
        ChangeDrawerPasswordSchema,
        { id, currentPassword, newPassword },
        async (validated) => {
          // Shares the unlock queue and rate limiter: the current password is verified
          // like an unlock, so a wrong guess counts on the same ladder.
          return runRateLimitedAttempt({
            id: validated.id,
            label: 'Change password',
            errors: CHANGE_PASSWORD_ERRORS,
            getDelay: unlockDelayFor,
            attempt: async () => {
              const result = await changeDrawerPassword(validated.id, validated.currentPassword, validated.newPassword);
              return result.ok ? { ok: true as const, data: undefined } : result;
            },
          });
        },
        { code: ErrorCode.WRITE_FAILED, message: 'Failed to change drawer password' },
        {
          context: { id },
          mapZodError: (e) => {
            const issue = e.issues.find((iss) => iss.path[0] === 'newPassword' && iss.code === 'custom');
            if (!issue) return null;
            if (issue.message === SAME_PASSWORD_MESSAGE) {
              logger.warn('change-drawer-password refused: new password equals current', { id });
              return {
                ok: false,
                error: { code: ErrorCode.PASSWORD_UNCHANGED, message: issue.message },
              };
            }
            logger.warn('change-drawer-password password policy violated', {});
            const reason = validateVaultPassword(newPassword).reason;
            const code =
              reason === 'common' || reason === 'repeated'
                ? ErrorCode.PASSWORD_TOO_COMMON
                : ErrorCode.PASSWORD_TOO_SHORT;
            return { ok: false, error: { code, message: issue.message } };
          },
        },
      ),
  );

  ipcMain.handle(CHANNELS.DELETE_DRAWER, async (_e, id: string): Promise<Result<void>> =>
    handleValidated(
      'delete-drawer',
      DeleteDrawerSchema,
      { id },
      async (validated) => {
        const result = await deleteDrawer(validated.id);
        if (!result.ok) {
          if (result.reason === 'not_found') {
            logger.warn('Delete failed: drawer not found', { id });
            return {
              ok: false,
              error: { code: ErrorCode.FILE_NOT_FOUND, message: 'Drawer not found' },
            };
          }
          // permission_denied
          logger.error('Delete failed: permission denied', { id });
          return {
            ok: false,
            error: {
              code: ErrorCode.PERMISSION_DENIED,
              message: 'Permission denied — cannot delete drawer',
            },
          };
        }
        return { ok: true, data: undefined };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to delete drawer' },
      { context: { id } },
    ),
  );

  // UX-06 — Export returns a token; renderer uses it to key the pending export
  // and refuses a second export while one is pending. The token is also used as
  // the download filename so the main process can correlate the download outcome.
  // pendingExports is exported at module top level.

  ipcMain.handle(CHANNELS.EXPORT_DRAWER, async (_e, id: string): Promise<Result<{ token: string; content: string }>> =>
    handleValidated(
      'export-drawer',
      ExportDrawerSchema,
      { id },
      async (validated) => {
        const result = await readDrawerRaw(validated.id);
        if (!result.ok) {
          if (result.reason === 'not_found') {
            logger.warn('Export failed: drawer not found', { id });
            return {
              ok: false,
              error: { code: ErrorCode.FILE_NOT_FOUND, message: 'Drawer not found' },
            };
          }
          if (result.reason === 'too_large') {
            logger.warn('Export failed: drawer too large', { id });
            return {
              ok: false,
              error: {
                code: ErrorCode.CONTENT_TOO_LARGE,
                message: 'Drawer file exceeds the maximum size',
              },
            };
          }
          // unreadable
          logger.error('Export failed: drawer unreadable', { id });
          return {
            ok: false,
            error: {
              code: ErrorCode.DRAWER_UNREADABLE,
              message: 'Drawer file could not be read — check permissions',
            },
          };
        }
        const token = randomUUID();
        rememberPendingExport(token, result.data);
        logger.info('Drawer exported', { id, token });
        return { ok: true, data: { token, content: result.data } };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to export drawer' },
      { context: { id } },
    ),
  );

  // P2.2 — Whole-vault backup: every drawer's raw encrypted record in one file.
  // Vault exports share the download outcome push and pendingExports map with a
  // single-drawer export, matched by token.
  ipcMain.handle(CHANNELS.EXPORT_VAULT, async (): Promise<Result<{ token: string; content: string }>> => {
    try {
      const result = await exportVaultRaw();
      if (!result.ok) {
        if (result.reason === 'too_large') {
          return {
            ok: false,
            error: { code: ErrorCode.VAULT_TOO_LARGE, message: 'Vault file exceeds the maximum size' },
          };
        }
        if (result.reason === 'bad_drawer') {
          return {
            ok: false,
            error: {
              code: ErrorCode.VAULT_BAD_DRAWER,
              message: `Drawer "${result.title}" could not be included in the vault`,
              details: { title: result.title },
            },
          };
        }
        return {
          ok: false,
          error: { code: ErrorCode.VAULT_UNREADABLE, message: 'Drawers could not be read' },
        };
      }
      const token = randomUUID();
      rememberPendingExport(token, result.data);
      logger.info('Vault exported', { token });
      return { ok: true, data: { token, content: result.data } };
    } catch (e) {
      logger.error('export-vault failed', { error: e instanceof Error ? e.message : String(e) });
      return { ok: false, error: { code: ErrorCode.WRITE_FAILED, message: 'Failed to export vault' } };
    }
  });

  ipcMain.handle(CHANNELS.OPEN_VAULT_FILE_DIALOG, async (): Promise<Result<{ token: string; fileName: string } | null>> => {
    try {
      logger.debug('IPC handler called', { handler: 'open-vault-file-dialog' });
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Clavis Vault', extensions: ['clavis-vault'] }],
      });
      const filePath = result.filePaths[0];
      if (!filePath) {
        logger.debug('Vault file dialog cancelled', {});
        return { ok: true, data: null };
      }
      const token = rememberImportPath(filePath);
      logger.debug('Vault file dialog completed', { fileName: path.basename(filePath) });
      return { ok: true, data: { token, fileName: path.basename(filePath) } };
    } catch (e) {
      logger.error('open-vault-file-dialog failed', { error: e instanceof Error ? e.message : String(e) });
      return {
        ok: false,
        error: { code: ErrorCode.VAULT_UNREADABLE, message: 'Failed to open file dialog' },
      };
    }
  });

  ipcMain.handle(CHANNELS.IMPORT_VAULT, async (_e, token: string): Promise<Result<{ imported: number; skipped: number }>> =>
    handleValidated(
      'import-vault',
      ImportVaultSchema,
      { token },
      async (validated) => {
        const filePath = allowedImportPaths.get(validated.token);
        if (!filePath) {
          logger.warn('import-vault: invalid or expired token', {});
          return {
            ok: false,
            error: { code: ErrorCode.VAULT_TOKEN_EXPIRED, message: 'Invalid or expired import token' },
          };
        }
        allowedImportPaths.delete(validated.token);

        try {
          // Same O_NOFOLLOW open-once pattern as import-drawer: no TOCTOU between the
          // symlink/size checks and the read, and no symlink is followed.
          const flags = fs.constants.O_RDONLY | (process.platform === 'win32' ? 0 : fs.constants.O_NOFOLLOW);
          const handle = await fs.open(filePath, flags);
          try {
            const stat = await handle.stat();
            if (stat.isSymbolicLink()) {
              logger.warn('import-vault: refusing symlink', { fileName: path.basename(filePath) });
              return {
                ok: false,
                error: { code: ErrorCode.VAULT_INVALID, message: 'Refusing to import a symbolic link' },
              };
            }
            if (stat.size > MAX_VAULT_FILE_SIZE) {
              logger.warn('import-vault: file too large', { fileName: path.basename(filePath), size: stat.size });
              return {
                ok: false,
                error: { code: ErrorCode.VAULT_TOO_LARGE, message: 'Vault file too large' },
              };
            }
            const fileContent = await handle.readFile('utf8');
            const result = await importVaultRaw(fileContent);
            if (!result.ok) {
              if (result.reason === 'too_large' || result.reason === 'limit_exceeded') {
                return {
                  ok: false,
                  error: {
                    code: result.reason === 'limit_exceeded' ? ErrorCode.VAULT_TOO_MANY_DRAWERS : ErrorCode.VAULT_TOO_LARGE,
                    message: result.reason === 'limit_exceeded' ? 'Vault contains too many drawers' : 'Vault file too large',
                  },
                };
              }
              if (result.reason === 'write_failed') {
                return {
                  ok: false,
                  error: {
                    code: ErrorCode.WRITE_FAILED,
                    message: 'Failed to write vault drawers',
                    details: { imported: result.imported },
                  },
                };
              }
              return {
                ok: false,
                error: { code: ErrorCode.VAULT_INVALID, message: 'Vault file is not a valid Clavis vault' },
              };
            }
            return { ok: true, data: { imported: result.imported, skipped: result.skipped } };
          } finally {
            await handle.close();
          }
        } catch (e) {
          logger.error('import-vault read failed', { error: e instanceof Error ? e.message : String(e) });
          return {
            ok: false,
            error: { code: ErrorCode.VAULT_UNREADABLE, message: 'Failed to read vault file' },
          };
        }
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to import vault' },
    ),
  );

  ipcMain.handle(CHANNELS.OPEN_FILE_DIALOG, async (): Promise<Result<{ token: string; fileName: string } | null>> => {
    try {
      logger.debug('IPC handler called', { handler: 'open-file-dialog' });
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Clavis Drawers', extensions: ['clavis'] }],
      });
      const filePath = result.filePaths[0];
      if (!filePath) {
        logger.debug('File dialog cancelled', {});
        return { ok: true, data: null };
      }

      // SEC-04 — cap the map (oldest-out is fine: a token is single-use)
      const token = rememberImportPath(filePath);

      logger.debug('File dialog completed', { fileName: path.basename(filePath) });
      return { ok: true, data: { token, fileName: path.basename(filePath) } };
    } catch (e) {
      logger.error('open-file-dialog failed', { error: e instanceof Error ? e.message : String(e) });
      return {
        ok: false,
        error: {
          code: ErrorCode.FILE_NOT_FOUND,
          message: 'Failed to open file dialog',
          // details: undefined (ERR-01 fixed),
        },
      };
    }
  });

  ipcMain.handle(CHANNELS.IMPORT_DRAWER, async (_e, token: string): Promise<Result<void>> =>
    handleValidated('import-drawer', ImportDrawerSchema, { token }, async (validated) => {
      const filePath = allowedImportPaths.get(validated.token);
      if (!filePath) {
        logger.warn('import-drawer: invalid or expired token', {});
        return {
          ok: false,
          error: {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Invalid or expired import token',
          },
        };
      }

      allowedImportPaths.delete(validated.token);

      try {
        // SEC-04 — open once with O_NOFOLLOW to avoid TOCTOU between lstat and readFile
        const flags = fs.constants.O_RDONLY | (process.platform === 'win32' ? 0 : fs.constants.O_NOFOLLOW);
        const handle = await fs.open(filePath, flags);
        try {
          const stat = await handle.stat();
          if (stat.isSymbolicLink()) {
            logger.warn('import-drawer: refusing symlink', { fileName: path.basename(filePath) });
            return {
              ok: false,
              error: {
                code: ErrorCode.VALIDATION_ERROR,
                message: 'Refusing to import a symbolic link',
              },
            };
          }
          // Size check on the opened handle — no TOCTOU window
          if (stat.size > MAX_DRAWER_FILE_SIZE) {
            logger.warn('import-drawer: file too large', {
              fileName: path.basename(filePath),
              size: stat.size,
            });
            return {
              ok: false,
              error: {
                code: ErrorCode.WRITE_FAILED,
                message: 'File too large.',
              },
            };
          }
          const fileContent = await handle.readFile('utf8');
          const success = await importDrawerRaw(fileContent);
          if (!success) {
            logger.warn('import-drawer: invalid file format', {});
            return {
              ok: false,
              error: {
                code: ErrorCode.INVALID_JSON,
                message: 'Failed to import drawer (invalid file format)',
              },
            };
          }
        } finally {
          await handle.close();
        }
        return { ok: true, data: undefined };
      } catch (e) {
        // importDrawerRaw re-throws both of these by type specifically so this layer can say
        // something useful; matching on their message text instead meant a reword of either
        // class turned a known refusal into the generic "Failed to read import file".
        if (e instanceof FileTooLargeError) {
          logger.warn('import-drawer: file too large', {});
          return {
            ok: false,
            error: {
              code: ErrorCode.WRITE_FAILED,
              message: 'File too large.',
            },
          };
        }
        if (e instanceof DrawerAlreadyExistsError) {
          logger.warn('import-drawer: drawer already exists', { error: e.message });
          return {
            ok: false,
            error: {
              code: ErrorCode.WRITE_FAILED,
              message: 'Drawer already exists — overwrite blocked.',
            },
          };
        }
        logger.error('import-drawer read failed', { error: e instanceof Error ? e.message : String(e) });
        return {
          ok: false,
          error: {
            code: ErrorCode.FILE_NOT_FOUND,
            message: 'Failed to read import file',
            details: undefined,
          },
        };
      }
    }, { code: ErrorCode.WRITE_FAILED, message: 'Failed to import drawer' }),
  );

  ipcMain.handle(CHANNELS.ACTIVITY_TICK, async (): Promise<Result<void>> => {
    deps.onActivity?.();
    return { ok: true, data: undefined };
  });

  ipcMain.handle(CHANNELS.COPY_SECRET, async (_e, text: string): Promise<Result<void>> =>
    handleValidated(
      'copy-secret',
      CopySecretSchema,
      { text },
      async (validated) => {
        copySecretGeneration += 1;
        await clipboard.writeText(validated.text);
        cancelCopySecretTimer();
        lastCopiedSecret = validated.text;
        copySecretTimer = setTimeout(() => {
          copySecretTimer = null;
          void clearClipboardIfStillSecret();
        }, COPY_SECRET_CLEAR_MS);
        logger.info('Secret copied to clipboard', { length: validated.text.length });
        return { ok: true, data: undefined };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to copy secret' },
    ),
  );

  ipcMain.handle(CHANNELS.GET_APP_VERSION, async (): Promise<Result<string>> => {
    return { ok: true, data: app.getVersion() };
  });

  ipcMain.handle(CHANNELS.CHECK_UPDATE, async (): Promise<Result<{ tag_name?: string } | null>> => {
    return new Promise((resolve) => {
      // Every hop is tracked, not only the newest: a chain is at most six requests,
      // and destroying one that has already completed is a no-op — whereas tracking
      // only the last assignment would leave an earlier, still-open socket behind.
      const inFlight = new Set<ClientRequest>();
      let settled = false;

      // One deadline for the whole chain, not per hop: a redirect loop or a chain of
      // stalled responses must not extend the wait the renderer sees.
      const timer = setTimeout(() => {
        inFlight.forEach((req) => req.destroy());
        logger.warn('check-update: request timed out', { timeoutMs: CHECK_UPDATE_TIMEOUT_MS });
        fail();
      }, CHECK_UPDATE_TIMEOUT_MS);

      // Hoisted rather than a const arrow so it can close over `timer` above without
      // the two referring to each other through a temporal dead zone.
      function finish(result: Result<{ tag_name?: string } | null>): void {
        // A destroyed response can still emit `error` after the body cap refused it;
        // settling twice would only re-resolve an already-resolved promise, but the
        // guard keeps that path from clearing a timer that no longer exists.
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      }

      // ARCH-02 — A successful check with no newer release and a check that never
      // reached GitHub are different answers; only the second is a failure.
      function settle(value: { tag_name?: string } | null): void {
        finish({ ok: true, data: value?.tag_name ? value : null });
      }

      function fail(): void {
        finish({
          ok: false,
          error: {
            code: ErrorCode.UPDATE_CHECK_FAILED,
            message: 'Could not reach GitHub to check for updates',
          },
        });
      }

      function requestRelease(url: string, redirectsLeft: number): void {
        const req = https.get(
          url,
          { headers: { 'User-Agent': 'Clavis' } },
          (res) => {
            const status = res.statusCode ?? 0;
            // A response stream can die or stall after the headers arrive, and the
            // request-level handler below never sees it. Attached to every response —
            // redirects and non-2xx refusals included — so a destroyed stream cannot
            // surface as an unhandled 'error' event.
            res.on('error', () => fail());

            if (CHECK_UPDATE_REDIRECT_STATUS.has(status)) {
              const location = res.headers.location;
              if (!location) {
                logger.warn('check-update: redirect without a Location header', { status });
                res.destroy();
                fail();
                return;
              }
              if (redirectsLeft === 0) {
                logger.warn('check-update: too many redirects', {
                  max: CHECK_UPDATE_MAX_REDIRECTS,
                  status,
                });
                res.destroy();
                fail();
                return;
              }
              let next: URL;
              try {
                // Relative to this hop, as the HTTP spec defines it.
                next = new URL(location, url);
              } catch {
                logger.warn('check-update: unparseable redirect location', { status });
                res.destroy();
                fail();
                return;
              }
              // Downgrading to http would send the same request in clear text; any
              // other scheme is not a release API at all.
              if (next.protocol !== 'https:') {
                logger.warn('check-update: refusing non-https redirect', {
                  protocol: next.protocol,
                });
                res.destroy();
                fail();
                return;
              }
              // The redirect's body is never the payload: drain it so the socket can
              // be reused, but do not accumulate a single byte of it.
              res.resume();
              requestRelease(next.toString(), redirectsLeft - 1);
              return;
            }

            // A 403/5xx body parses into a payload with no tag, which the About card
            // cannot tell apart from "up to date".
            if (status < 200 || status >= 300) {
              logger.warn('check-update: unexpected response status', { status });
              // Close the response instead of leaving its body attached to an open socket;
              // the timeout that would have covered it is cleared when the promise settles.
              res.destroy();
              fail();
              return;
            }

            let data = '';
            res.on('data', (chunk: string | Buffer) => {
              if (settled) return;
              data += chunk;
              if (data.length > CHECK_UPDATE_MAX_BODY_CHARS) {
                logger.warn('check-update: response body exceeds cap', {
                  maxChars: CHECK_UPDATE_MAX_BODY_CHARS,
                });
                // Stop the transfer, not just the accumulation: without the destroy
                // the peer would keep streaming into a process that already answered.
                res.destroy();
                fail();
              }
            });
            res.on('end', () => {
              if (settled) return;
              try {
                const json: unknown = JSON.parse(data);
                const parsed = GitHubReleaseSchema.safeParse(json);
                if (!parsed.success) {
                  logger.warn('check-update: unexpected payload shape', { issues: parsed.error.issues.length });
                  fail();
                  return;
                }
                settle({ tag_name: parsed.data.tag_name });
              } catch {
                fail();
              }
            });
          }
        );
        inFlight.add(req);
        req.on('error', () => fail());
      }

      requestRelease(LATEST_RELEASE_URL, CHECK_UPDATE_MAX_REDIRECTS);
    });
  });

  ipcMain.handle(CHANNELS.GET_SETTINGS, async (): Promise<Result<SettingsState>> => {
    return { ok: true, data: getSettingsState() };
  });

  ipcMain.handle(CHANNELS.SET_SETTINGS, async (_e, patch: unknown): Promise<Result<SettingsState>> =>
    handleValidated(
      'set-settings',
      SettingsPatchSchema,
      patch,
      async (validated) => {
        const state = await updateSettings(validated);
        try {
          deps.onSettingsChanged?.(state);
        } catch (e) {
          logger.warn('set-settings: onSettingsChanged callback failed', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
        return { ok: true, data: state };
      },
      { code: ErrorCode.WRITE_FAILED, message: 'Failed to save settings' },
    ),
  );

  ipcMain.handle(CHANNELS.RESTART_APP, async (): Promise<Result<void>> => {
    try {
      logger.info('Restart requested via IPC', {});
      app.relaunch();
      setImmediate(() => app.quit());
      return { ok: true, data: undefined };
    } catch (e) {
      logger.error('restart-app failed', { error: e instanceof Error ? e.message : String(e) });
      return {
        ok: false,
        error: {
          code: ErrorCode.WRITE_FAILED,
          message: 'Failed to restart app',
        },
      };
    }
  });
}