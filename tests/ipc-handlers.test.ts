import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Mock, MockedFunction } from 'vitest';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  dialog: { showOpenDialog: vi.fn() },
  app: { quit: vi.fn(), getVersion: vi.fn(), relaunch: vi.fn() },
  // P1.2 — the clipboard the copy-secret handler writes to and clears.
  clipboard: { writeText: vi.fn(() => Promise.resolve()), readText: vi.fn(() => Promise.resolve('')), clear: vi.fn() },
}));

vi.mock('https', () => ({
  default: { get: vi.fn() },
}));

// The real module is spread first so the two error classes are the genuine ones: the
// handler now classifies a refused import with `instanceof`, and a mock that defined its
// own copies of those classes would make that assertion tautological — the handler and the
// test would be comparing the same fake against itself. Only the store functions are
// replaced; the classes are the subject of the test, not a dependency of it.
vi.mock('../src/main/store.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/main/store.js')>();
  return {
    ...actual,
    listDrawers: vi.fn(),
    createDrawer: vi.fn(),
    unlockDrawer: vi.fn(),
    saveDrawer: vi.fn(),
    changeDrawerPassword: vi.fn(),
    deleteDrawer: vi.fn(),
    readDrawerRaw: vi.fn(),
    importDrawerRaw: vi.fn(),
    exportVaultRaw: vi.fn(),
    importVaultRaw: vi.fn(),
    ensureDataDir: vi.fn(),
    // HYG-13b — MAX_DRAWER_FILE_SIZE is deliberately NOT overridden with a literal of
    // its own. The mock used to carry 20_004_096, which is a use of the number and
    // not an assertion of it: had the ceiling moved, this file would have kept
    // testing the old one and said nothing. The real value reaches the handler
    // through the spread above; its absolute value is pinned in
    // tests/limits.absolute.test.ts.
  };
});

vi.mock('../src/main/settings.js', () => ({
  getSettingsState: vi.fn(),
  updateSettings: vi.fn(),
}));

vi.mock('../src/main/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
  initializeLogger: vi.fn(),
}));

vi.mock('fs/promises', () => {
  const actual = require('fs/promises');
  return {
    ...actual,
    default: actual,
    readFile: vi.fn(),
    lstat: vi.fn(),
    open: vi.fn(),
    constants: actual.constants,
  };
});

import { registerIpcHandlers, __resetAllowedImportPaths, pendingExports } from '../src/main/ipc-handlers';
import type { IpcListener } from '../src/main/ipc-handlers';
import * as store from '../src/main/store';
import { logger } from '../src/main/logger';
import * as fsPromises from 'fs/promises';
import { app, clipboard } from 'electron';
import { MAX_CONTENT_CODE_POINTS } from '../src/shared/limits';
import https from 'https';
import { CHANNELS } from '../src/shared/channels';
import type { Channel } from '../src/shared/channels';
import { ErrorCode } from '../src/shared/types';
import type { Result } from '../src/shared/types';
import { CreateDrawerSchema } from '../src/main/validation';
import * as settingsModule from '../src/main/settings';
import type { SettingsState } from '../src/shared/types';
import { describePasswordPolicy } from '../src/shared/password-policy';
import { COPY_SECRET_CLEAR_MS, clearClipboardTimer } from '../src/main/ipc-handlers';
import type { ElectronAPI, EncryptedDrawer } from '../src/shared/types';

const VALID_UUID = '123e4567-e89b-12d3-a456-426614174000';
const VALID_UUID_2 = '123e4567-e89b-12d3-a456-426614174001';

// Maps every IPC channel to the preload-exposed method that invokes it, so the
// handlers under test are typed by the public ElectronAPI contract instead of
// hand-written signatures. Any drift between preload and main is a type error.
const API_BY_CHANNEL = {
  [CHANNELS.LIST_DRAWERS]: 'listDrawers',
  [CHANNELS.CREATE_DRAWER]: 'createDrawer',
  [CHANNELS.UNLOCK_DRAWER]: 'unlockDrawer',
  [CHANNELS.GET_UNLOCK_DELAY]: 'getUnlockDelay',
  [CHANNELS.SAVE_DRAWER]: 'saveDrawer',
  [CHANNELS.CHANGE_DRAWER_PASSWORD]: 'changeDrawerPassword',
  [CHANNELS.DELETE_DRAWER]: 'deleteDrawer',
  [CHANNELS.EXPORT_DRAWER]: 'exportDrawer',
  // Push channels: the renderer subscribes to them; there is no handler here —
  // they are sends, not invokes.
  [CHANNELS.EXPORT_DOWNLOAD_DONE]: 'onExportDownloadDone',
  [CHANNELS.LOCK_REQUEST]: 'onLockRequest',
  [CHANNELS.ACTIVITY_TICK]: 'reportActivity',
  [CHANNELS.OPEN_FILE_DIALOG]: 'openFile',
  [CHANNELS.IMPORT_DRAWER]: 'importDrawer',
  [CHANNELS.EXPORT_VAULT]: 'exportVault',
  [CHANNELS.OPEN_VAULT_FILE_DIALOG]: 'openVaultFile',
  [CHANNELS.IMPORT_VAULT]: 'importVault',
  [CHANNELS.COPY_SECRET]: 'copySecret',
  [CHANNELS.RESTART_APP]: 'restartApp',
  [CHANNELS.GET_APP_VERSION]: 'getAppVersion',
  [CHANNELS.CHECK_UPDATE]: 'checkUpdate',
  [CHANNELS.GET_SETTINGS]: 'getSettings',
  [CHANNELS.SET_SETTINGS]: 'setSettings',
  [CHANNELS.SETTINGS_CHANGED]: 'onSettingsChanged',
} as const satisfies Record<Channel, keyof ElectronAPI>;

type Handler<C extends Channel> = (
  event: unknown,
  ...args: Parameters<ElectronAPI[(typeof API_BY_CHANNEL)[C]]>
) => Awaited<ReturnType<ElectronAPI[(typeof API_BY_CHANNEL)[C]]>>;

let handlers: Map<Channel, IpcListener>;

// `fs/promises` exposes overloaded signatures; these narrow aliases describe the
// exact overloads the import handler uses, so mock expectations stay typed.
type MockStats = { isSymbolicLink: () => boolean; size?: number };
const lstatMock = fsPromises.lstat as unknown as MockedFunction<
  (path: string) => Promise<MockStats>
>;
const readFileMock = fsPromises.readFile as unknown as MockedFunction<
  (path: string, encoding: 'utf8') => Promise<string>
>;
const openMock = fsPromises.open as unknown as MockedFunction<
  (path: string, flags: number) => Promise<FileHandleMock>
>;

type FileHandleMock = {
  stat: () => Promise<MockStats>;
  readFile: (encoding: 'utf8') => Promise<string>;
  close: () => Promise<void>;
};

// `https.get` is overloaded too; the alias below pins the single overload the
// check-update handler uses, and the fake request/response objects implement
// exactly the members it touches — `.on()`, `.destroy()` and `statusCode`.
type Listener = (payload?: unknown) => void;
type MockResponse = {
  statusCode: number;
  /** Only redirects read this; the harness keeps it empty unless a script sets it. */
  headers: Record<string, string | undefined>;
  on: (event: string, listener: Listener) => MockResponse;
  /** The handler drains a redirect body instead of accumulating it. */
  resume: () => void;
  /** The body cap stops the transfer, not just the accumulation. */
  destroy: () => void;
};
type MockRequest = { on: (event: string, listener: Listener) => MockRequest; destroy: () => void };

const httpsGetMock = https.get as unknown as MockedFunction<
  (
    url: string,
    options: { headers: Record<string, string> },
    callback: (res: MockResponse) => void
  ) => MockRequest
>;

type HttpsScript = {
  statusCode?: number;
  body?: string;
  /** Emits `error` on the response instead of the body, after the headers. */
  streamError?: Error;
  /** Never emits anything — the connection stalls after the request is sent. */
  stall?: boolean;
  /** Redirect target, read only when the status is a 3xx. */
  location?: string;
};

interface HttpsStub {
  destroy: Mock;
  /** `res.destroy()` — the body cap stops the transfer, not only the accumulation. */
  responseDestroy: Mock;
  /** Called by the handler to drain a redirect body; one per redirect response. */
  resume: Mock;
  /** URLs the handler requested, in order — the evidence a chain was walked. */
  urls: string[];
  failRequest: (error: Error) => void;
}

/** Records whether a handler promise settled at all, and with what. */
type PendingSettlement =
  | { done: false }
  | { done: true; value: Result<{ tag_name?: string } | null> };

// `EventEmitter` semantics without the class: listeners register inside the
// production callback, so delivery happens on a later tick like the real stream.
//
// Accepts one script per hop and repeats the last one once the list is exhausted,
// so a redirect loop is expressed as a single script instead of six copies of it.
function stubHttps(...scripts: HttpsScript[]): HttpsStub {
  if (scripts.length === 0) throw new Error('stubHttps requires at least one script');

  let cursor = 0;
  const urls: string[] = [];
  const destroy = vi.fn();
  const responseDestroy = vi.fn();
  const resume = vi.fn();
  // `failRequest` targets the most recent hop: a request-level error belongs to the
  // connection that is open now, not to the first one in the chain.
  let lastRequestListeners = new Map<string, Listener[]>();

  const add = (map: Map<string, Listener[]>, event: string, listener: Listener): void => {
    map.set(event, [...(map.get(event) ?? []), listener]);
  };
  const emit = (map: Map<string, Listener[]>, event: string, payload?: unknown): void => {
    for (const listener of map.get(event) ?? []) listener(payload);
  };

  httpsGetMock.mockImplementation((url, _options, callback) => {
    const script = scripts[Math.min(cursor, scripts.length - 1)];
    cursor += 1;
    urls.push(url);

    // Per hop, not shared: a chain that reused one listener map would deliver the
    // second response's body to the first request's `end` handler as well.
    const resListeners = new Map<string, Listener[]>();
    const reqListeners = new Map<string, Listener[]>();
    lastRequestListeners = reqListeners;

    const request: MockRequest = {
      on: (event, listener) => {
        add(reqListeners, event, listener);
        return request;
      },
      destroy,
    };
    const response: MockResponse = {
      statusCode: script.statusCode ?? 200,
      headers: script.location ? { location: script.location } : {},
      on: (event, listener) => {
        add(resListeners, event, listener);
        return response;
      },
      resume,
      destroy: responseDestroy,
    };

    callback(response);
    if (!script.stall) {
      setImmediate(() => {
        if (script.streamError) {
          emit(resListeners, 'error', script.streamError);
          return;
        }
        const body = script.body ?? '';
        const mid = Math.ceil(body.length / 2);
        emit(resListeners, 'data', body.slice(0, mid));
        emit(resListeners, 'data', body.slice(mid));
        emit(resListeners, 'end');
      });
    }
    return request;
  });

  return { destroy, responseDestroy, resume, urls, failRequest: (error) => emit(lastRequestListeners, 'error', error) };
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetAllowedImportPaths();
  handlers = new Map<Channel, IpcListener>();
  registerIpcHandlers({
    ipcMain: {
      handle: (channel, listener) => {
        handlers.set(channel, listener);
      },
    },
    dialog: {
      showOpenDialog: vi.fn(),
    },
  });
});

function getHandler<C extends Channel>(channel: C): Handler<C> {
  const h = handlers.get(channel);
  if (!h) throw new Error(`Handler not registered: ${channel}`);
  return h as unknown as Handler<C>;
}

/**
 * Observes whether a handler call has settled, without awaiting it — a call
 * parked on a rate-limit timer must be observable as *not* settled.
 * `Handler<C>` is typed by the resolved value, so the promise is re-wrapped here
 * exactly as the check-update timeout test does it.
 */
function watch<T>(result: T): { settled: () => boolean } {
  const state = { done: false };
  void Promise.resolve(result).then(() => {
    state.done = true;
  });
  return { settled: () => state.done };
}

describe('IPC handlers', () => {
  describe('list-drawers', () => {
    it('returns ok with data on success', async () => {
      const items = [{ id: VALID_UUID, title: 't', iconData: 'rgb(0,0,0)', updatedAt: 1 }];
      vi.mocked(store.listDrawers).mockResolvedValue({ ok: true, drawers: items });

      const handler = getHandler(CHANNELS.LIST_DRAWERS);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: items });
      expect(store.listDrawers).toHaveBeenCalledOnce();
    });

    it('returns DIRECTORY_UNREADABLE error when store returns unreadable', async () => {
      vi.mocked(store.listDrawers).mockResolvedValue({ ok: false, reason: 'unreadable' });

      const handler = getHandler(CHANNELS.LIST_DRAWERS);
      const result = await handler({});

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.DIRECTORY_UNREADABLE);
        expect(result.error.message).toBe('The drawer folder could not be read — check permissions');
      }
    });
  });

  describe('create-drawer', () => {
    // The tests below used 'password12345' and 'Str0ng!Pass', neither of which any real
    // Clavis version would accept: with the store mocked, the schema was the only thing
    // that could have refused them, and it did not. Create is now the one channel where
    // the schema applies the policy, so a compliant password is the fixture every
    // non-policy test has to reach the store with.
    const COMPLIANT_PASSWORD = 'Segur0#Strong!';

    it('returns ok with encrypted drawer on success', async () => {
      const drawer: EncryptedDrawer = {
        id: VALID_UUID,
        title: 'A',
        iconData: 'rgb(0,0,0)',
        createdAt: 0,
        updatedAt: 0,
        encryptedData: 'e',
        salt: 's',
        iv: 'i',
        authTag: 'a',
        keyDerivation: { algorithm: 'argon2id', iterations: 3, memory: 262144, parallelism: 4 },
      };
      vi.mocked(store.createDrawer).mockResolvedValue(drawer);

      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'My Drawer', COMPLIANT_PASSWORD);

      expect(result).toEqual({ ok: true, data: drawer });
      expect(store.createDrawer).toHaveBeenCalledWith('My Drawer', COMPLIANT_PASSWORD);
    });

    it('returns VALIDATION_ERROR on Zod failure (empty title)', async () => {
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, '', COMPLIANT_PASSWORD);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
        expect(result.error.message).toBe('Title is required');
      }
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('does not let a different field violation take over the policy verdict', async () => {
      // Both fields are invalid at once. PASSWORD_TOO_SHORT is deliberately chosen over
      // VALIDATION_ERROR and over the title's own issue message, because it is the code
      // with a translation and a fix attached; the title violation is not lost, it is
      // simply outranked. CreateDrawerModal screens an empty title before it ever calls
      // this channel, so the two together are a hand-crafted input rather than a real one.
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, '', 'short');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.PASSWORD_TOO_SHORT);
        expect(result.error.message).toBe(describePasswordPolicy());
      }
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('reports a policy-violating password as PASSWORD_TOO_SHORT, not as a generic validation failure', async () => {
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', 'short');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.PASSWORD_TOO_SHORT);
      }
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('carries the schema issue message verbatim, so the main process holds one wording', async () => {
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', 'short');

      // Compared against the schema's own issue rather than a literal: ipc-handlers used
      // to carry a third copy of the sentence, which is how "upper, lower, digit,
      // symbol" (store) and "uppercase, lowercase, digit, symbol" (this file) drifted
      // apart unnoticed.
      const parsed = CreateDrawerSchema.safeParse({ title: 'Title', password: 'short' });
      if (result.ok || parsed.success) throw new Error('expected both to fail');
      expect(result.error.message).toBe(parsed.error.issues[0].message);
    });

    it.each([
      ['too few characters', 'short'],
      ['no symbol', 'Password1Only'],
      ['no uppercase letter', 'correct-123!'],
      ['no digit', 'CorrectPassword!'],
      ['no lowercase letter', 'CORRECT-123!'],
    ])('classifies a password with %s as PASSWORD_TOO_SHORT', async (_why, password) => {
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', password);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.PASSWORD_TOO_SHORT);
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('reports a common password as PASSWORD_TOO_COMMON, not as too short', async () => {
      // 14 characters with all four classes: the shape rule accepts it, only the
      // common-password list refuses it, so the code has to be the common one.
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', 'Al#kS3!kSj0xX');

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.PASSWORD_TOO_COMMON);
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('reports a repeated common-word phrase as PASSWORD_TOO_COMMON', async () => {
      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', 'password password password');

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.PASSWORD_TOO_COMMON);
      expect(store.createDrawer).not.toHaveBeenCalled();
    });

    it('never classifies on message text: a store error carrying a policy-shaped wording is still a write failure', async () => {
      // The branch this suite used to pin did
      // `e.message.includes('Password must be at least 12 characters')` against the string
      // store.ts threw. Its own test compared two hardcoded copies of that sentence and
      // stayed green through any reword, while rewording the real string degraded the
      // create path to WRITE_FAILED / "Failed to create drawer" — the same cause reported
      // as a different failure. The schema now classifies, so the wording is inert.
      //
      // The literal below is deliberately arbitrary and is NOT the policy's wording: a
      // copy of the real sentence here would only prove that the sentence had not
      // changed — the live-to-live comparison that let a stale one survive — and it
      // would rot the day the policy moved. It stays shaped like a policy message on
      // purpose, so a handler that classified on the text would still be caught here.
      vi.mocked(store.createDrawer).mockRejectedValue(
        new Error('Password must be at least 42 characters with upper, lower, digit, symbol')
      );

      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', COMPLIANT_PASSWORD);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.message).toBe('Failed to create drawer');
      }
    });

    it('returns WRITE_FAILED on generic store error', async () => {
      vi.mocked(store.createDrawer).mockRejectedValue(new Error('disk full'));

      const handler = getHandler(CHANNELS.CREATE_DRAWER);
      const result = await handler({}, 'Title', COMPLIANT_PASSWORD);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.message).toBe('Failed to create drawer');
      }
    });
  });

  describe('unlock-drawer', () => {
    it('returns ok with content on success', async () => {
      const payload = { title: 'A', content: 'hello', iconData: 'rgb(0,0,0)' };
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: true, data: payload });

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'password12345');

      expect(result).toEqual({ ok: true, data: payload });
      expect(store.unlockDrawer).toHaveBeenCalledWith(VALID_UUID, 'password12345');
    });

    it('returns DECRYPT_FAILED with data:null mapped to error envelope when password wrong', async () => {
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'wrong-password');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.DECRYPT_FAILED);
        expect(result.error.message).toBe('Incorrect password or drawer not found');
        expect(result.error.details).toBeUndefined();
      }
    });

    it('reports an oversized drawer as CONTENT_TOO_LARGE rather than as a password failure', async () => {
      // The rescue path: a drawer already bricked on disk can never be unlocked, and
      // the honest answer is the only thing the user can act on. Reusing
      // DECRYPT_FAILED here would put them back in the lockout loop.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'too_large' });

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'correct-password123');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.CONTENT_TOO_LARGE);
        expect(result.error.message).toBe('Drawer content exceeds the maximum size');
      }
    });

    it('reports a drawer needing an absent KDF backend as KDF_UNAVAILABLE, not as a wrong password', async () => {
      // SEC-01 — The password was correct and was never the problem: the file needs
      // argon2 and this build did not load it. DECRYPT_FAILED would both lie to the
      // user and count the attempt against the unlock rate limiter.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'kdf_backend_unavailable' });

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'correct-password123');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.KDF_UNAVAILABLE);
      }
    });

    it('reports corrupt metadata as INVALID_JSON, not as a password failure', async () => {
      // SEC-05 — A damaged IV/title/icon is not a guess at the password.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'corrupt_metadata' });

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'correct-password123');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.INVALID_JSON);
        expect(result.error.message).toBe('The drawer metadata is corrupt');
      }
    });

    it('maps every unlock failure reason to its own code and message', async () => {
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const reasons = [
        'invalid_id',
        'read_failed',
        'parse_failed',
        'corrupt_metadata',
        'kdf_out_of_bounds',
        'kdf_backend_unavailable',
        'too_large',
        'wrong_password',
      ] as const;

      const envelopes = [];
      for (const reason of reasons) {
        vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason });
        const result = await handler({}, VALID_UUID, 'password12345');
        if (result.ok) throw new Error(`expected failure for ${reason}`);
        envelopes.push(`${result.error.code}:${result.error.message}`);
      }

      // Eight causes, eight distinguishable answers: a collapsed mapping is what made
      // an oversized drawer indistinguishable from a wrong password.
      expect(new Set(envelopes).size).toBe(reasons.length);
    });

    it('returns VALIDATION_ERROR on invalid id', async () => {
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, 'not-a-uuid', 'password12345');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
      expect(store.unlockDrawer).not.toHaveBeenCalled();
    });

    it('returns DECRYPT_FAILED when store throws', async () => {
      vi.mocked(store.unlockDrawer).mockRejectedValue(new Error('crypto broke'));

      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      const result = await handler({}, VALID_UUID, 'password12345');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.DECRYPT_FAILED);
        expect(result.error.message).toBe('Failed to unlock drawer');
      }
    });
  });

  // P0.6/SAV-02 — The limiter counts guesses. It used to count every failure,
  // which locked a user out of a drawer whose password had never been wrong.
  describe('unlock rate limiting', () => {
    // Each scenario uses its own id: the limiter state is module-private and there
    // is no reset hook, so ids are what keep these tests independent.
    const PASSWORD_ID = '123e4567-e89b-12d3-a456-426614174050';
    const SIZE_ID = '123e4567-e89b-12d3-a456-426614174051';
    const CORRUPT_ID = '123e4567-e89b-12d3-a456-426614174052';
    const CONCURRENT_ID = '123e4567-e89b-12d3-a456-426614174053';

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('still locks out after repeated wrong passwords', async () => {
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);

      // Three failures are free; the fourth is parked on the 1s delay.
      for (let attempt = 0; attempt < 3; attempt++) {
        const early = watch(handler({}, PASSWORD_ID, 'wrong-password'));
        await vi.advanceTimersByTimeAsync(0);
        expect(early.settled()).toBe(true);
      }

      const locked = watch(handler({}, PASSWORD_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);
      expect(locked.settled()).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(locked.settled()).toBe(true);
    });

    it('serialises concurrent attempts so the second cannot skip the delay the first unlocks', async () => {
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });

      // Two failures bring the counter to 2; the third failure arms the 1s delay.
      for (let i = 0; i < 2; i++) {
        const done = watch(handler({}, CONCURRENT_ID, 'wrong-password'));
        await vi.advanceTimersByTimeAsync(0);
        expect(done.settled()).toBe(true);
      }
      expect(store.unlockDrawer).toHaveBeenCalledTimes(2);

      // Third and fourth overlap: the third is still deriving when the fourth arrives.
      // Before the per-id queue both read count = 2 and ran together; now the fourth
      // waits for the third to fail and then serves the 1s delay.
      let releaseThird!: (value: { ok: false; reason: 'wrong_password' }) => void;
      vi.mocked(store.unlockDrawer).mockImplementationOnce(
        () => new Promise((resolve) => { releaseThird = resolve; })
      );
      const third = handler({}, CONCURRENT_ID, 'wrong-password');
      const fourth = watch(handler({}, CONCURRENT_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.unlockDrawer).toHaveBeenCalledTimes(3);

      releaseThird({ ok: false, reason: 'wrong_password' });
      await vi.advanceTimersByTimeAsync(0);
      expect(fourth.settled()).toBe(false);
      expect(store.unlockDrawer).toHaveBeenCalledTimes(3);

      await vi.advanceTimersByTimeAsync(1_000);
      expect(fourth.settled()).toBe(true);
      expect(store.unlockDrawer).toHaveBeenCalledTimes(4);
      await third;
    });

    it('never counts a non-password failure against the limiter', async () => {
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'too_large' });
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);

      // Well past the threshold: with the old condition these attempts would be
      // parked on 1s/5s/30s timers, and the user would wait out a lockout for a
      // drawer that cannot be opened at all.
      for (let attempt = 0; attempt < 8; attempt++) {
        const settled = watch(handler({}, SIZE_ID, 'correct-password123'));
        await vi.advanceTimersByTimeAsync(0);
        expect(settled.settled()).toBe(true);
      }

      // And the count was genuinely never accumulated: a wrong password on the same
      // id starts from zero rather than inheriting the failures above.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const firstGuess = watch(handler({}, SIZE_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);
      expect(firstGuess.settled()).toBe(true);
    });

    it('never counts corrupt metadata against the limiter', async () => {
      // SEC-05 — The failure happened in the schema, before any key was derived or
      // any password was tried, so it is not a guess and must not be counted.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'corrupt_metadata' });
      const handler = getHandler(CHANNELS.UNLOCK_DRAWER);

      for (let attempt = 0; attempt < 8; attempt++) {
        const settled = watch(handler({}, CORRUPT_ID, 'correct-password123'));
        await vi.advanceTimersByTimeAsync(0);
        expect(settled.settled()).toBe(true);
      }

      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const firstGuess = watch(handler({}, CORRUPT_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);
      expect(firstGuess.settled()).toBe(true);
    });
  });

  // UX-08 — The read-only delay query.
  //
  // The countdown the renderer shows and the wait the user actually suffers are
  // two numbers that must be one number, and the only way to keep them one
  // number is to keep one owner: the module-private getUnlockDelay, read by the
  // unlock path and by this channel. The project has already been bitten by a
  // policy written twice (HYG-22), so the tests below
  // exist to catch the two ways that can break: the channel answering from its
  // own copy of the ladder, and one of the two readers stopping at the seam.
  describe('get-unlock-delay', () => {
    // The limiter's state is module-private and there is no reset hook, so each
    // scenario needs a drawer id of its own — these ids are the price of that,
    // and they are why the file's ids are not reused here.
    const NO_FAILURES_ID = '123e4567-e89b-12d3-a456-426614174060';
    const TIER_1S_ID = '123e4567-e89b-12d3-a456-426614174061';
    const TIER_5S_ID = '123e4567-e89b-12d3-a456-426614174062';
    const TIER_30S_ID = '123e4567-e89b-12d3-a456-426614174063';
    const AGREEMENT_ID = '123e4567-e89b-12d3-a456-426614174064';
    const OWNER_ID = '123e4567-e89b-12d3-a456-426614174065';
    const NON_PASSWORD_ID = '123e4567-e89b-12d3-a456-426614174066';

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Arms the real limiter: `failures` wrong passwords on `id`, with the clock
     * pushed through whatever waits those attempts trigger on the way.
     *
     * The counter has exactly one writer — the unlock handler — so the only way
     * to reach a tier is to fail the unlock that many times. The store is the
     * only thing that can fail it, which is why the failures go through the
     * channel that a user would have used.
     */
    async function armWithWrongPasswords(id: string, failures: number): Promise<void> {
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const unlock = getHandler(CHANNELS.UNLOCK_DRAWER);

      for (let attempt = 0; attempt < failures; attempt++) {
        const settled = watch(unlock({}, id, 'wrong-password'));
        await vi.advanceTimersByTimeAsync(0);
        if (!settled.settled()) {
          // Parked on the limiter's own delay. Let the wait run out so the attempt
          // can fail — and count — instead of hanging on the timer: the counter
          // only moves when the attempt actually reaches the store.
          await vi.advanceTimersByTimeAsync(30_000);
          expect(settled.settled()).toBe(true);
        }
      }
    }

    /**
     * The delayMs the unlock path logged for its most recent rate-limited
     * attempt, read back out of the log instead of restated as a constant — the
     * point of the agreement test is to compare two values the code produced,
     * not two copies of a number the test wrote down.
     */
    function lastAppliedDelayMs(since = 0): number | undefined {
      const calls = vi.mocked(logger.warn).mock.calls.slice(since);
      for (let i = calls.length - 1; i >= 0; i--) {
        const [message, context] = calls[i];
        if (message === 'Unlock rate-limited') {
          return (context as { delayMs?: number } | undefined)?.delayMs;
        }
      }
      return undefined;
    }

    it('reports no wait for a drawer that has never failed', async () => {
      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);

      expect(await delay({}, NO_FAILURES_ID)).toEqual({ ok: true, data: 0 });
      // A query never touches the store: asking how long the wait is cannot
      // count as an attempt.
      expect(store.unlockDrawer).not.toHaveBeenCalled();
    });

    it.each([
      { id: TIER_1S_ID, failures: 3, expectedMs: 1_000 },
      { id: TIER_5S_ID, failures: 5, expectedMs: 5_000 },
      { id: TIER_30S_ID, failures: 10, expectedMs: 30_000 },
    ])('reports the $expectedMs ms tier after $failures wrong passwords', async ({ id, failures, expectedMs }) => {
      await armWithWrongPasswords(id, failures);

      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);
      expect(await delay({}, id)).toEqual({ ok: true, data: expectedMs });
    });

    it('agrees with the delay the unlock path actually applies', async () => {
      await armWithWrongPasswords(AGREEMENT_ID, 5);

      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);
      const unlock = getHandler(CHANNELS.UNLOCK_DRAWER);

      const reportedResult = await delay({}, AGREEMENT_ID);
      expect(reportedResult).toEqual({ ok: true, data: 5_000 });
      const reported = reportedResult.ok ? reportedResult.data : 0;

      // Only the calls logged from here on belong to the attempt under test.
      const loggedBefore = vi.mocked(logger.warn).mock.calls.length;
      const attempt = watch(unlock({}, AGREEMENT_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);

      // Parked: the wait is real, not a number the handler reported and ignored.
      expect(attempt.settled()).toBe(false);
      // And the wait it parked on is the one the channel announced.
      expect(lastAppliedDelayMs(loggedBefore)).toBe(reported);

      // The wait lasts exactly as long as it said it would — one millisecond
      // short of it, the attempt is still waiting.
      await vi.advanceTimersByTimeAsync(reported - 1);
      expect(attempt.settled()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(attempt.settled()).toBe(true);
    });

    it('is a query, not a decision: both readers go through the one policy', async () => {
      // A delay nobody would ship (4242 ms): the value is a marker, not a
      // policy. What matters is that the channel and the unlock path ask the
      // same function for it — which is the only thing that keeps a policy
      // written once.
      const injected = vi.fn(() => 4242);
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog: vi.fn() },
        getUnlockDelay: injected,
      });

      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);
      const unlock = getHandler(CHANNELS.UNLOCK_DRAWER);

      // The channel reads the policy...
      expect(await delay({}, OWNER_ID)).toEqual({ ok: true, data: 4242 });
      expect(injected).toHaveBeenCalledWith(OWNER_ID);

      // ...and so does the unlock path, which is the reader that decides.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const callsBefore = injected.mock.calls.length;
      const attempt = watch(unlock({}, OWNER_ID, 'wrong-password'));
      await vi.advanceTimersByTimeAsync(0);

      expect(injected.mock.calls.length).toBe(callsBefore + 1);
      // Parked on the injected delay, not on the module-private policy: a copy
      // of the ladder living in the renderer would show one number and the
      // handler would wait another.
      expect(attempt.settled()).toBe(false);
      await vi.advanceTimersByTimeAsync(4242);
      expect(attempt.settled()).toBe(true);

      // Leave the harness as the file-level beforeEach left it.
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog: vi.fn() },
      });
    });

    it('answers 0 for an invalid drawer id, without throwing and without touching the store', async () => {
      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);

      await expect(delay({}, 'not-a-uuid')).resolves.toEqual({ ok: true, data: 0 });
      expect(store.unlockDrawer).not.toHaveBeenCalled();
    });

    it('does not arm the limiter on a failure that was never a guess', async () => {
      // The unlock path's own rule is covered by the block above; this is the
      // channel agreeing with it. A drawer that cannot be opened at all must not
      // be reported as one that needs a wait — that is the lockout SAV-02 and
      // SEC-01 removed from the unlock side, and the countdown must not bring
      // it back.
      vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'too_large' });
      const unlock = getHandler(CHANNELS.UNLOCK_DRAWER);

      for (let attempt = 0; attempt < 8; attempt++) {
        const settled = watch(unlock({}, NON_PASSWORD_ID, 'correct-password123'));
        await vi.advanceTimersByTimeAsync(0);
        expect(settled.settled()).toBe(true);
      }

      const delay = getHandler(CHANNELS.GET_UNLOCK_DELAY);
      expect(await delay({}, NON_PASSWORD_ID)).toEqual({ ok: true, data: 0 });
    });
  });

  describe('save-drawer', () => {
    it('returns ok on success', async () => {
      vi.mocked(store.saveDrawer).mockResolvedValue({ ok: true });

      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, VALID_UUID, 'password12345', 'Title', 'content');

      expect(result).toEqual({ ok: true, data: undefined });
      expect(store.saveDrawer).toHaveBeenCalledWith(VALID_UUID, 'password12345', 'Title', 'content');
    });

    it('reports an invalid id as VALIDATION_ERROR, not as a password problem', async () => {
      vi.mocked(store.saveDrawer).mockResolvedValue({ ok: false, reason: 'invalid_id' });

      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, VALID_UUID, 'wrong-password', 'Title', 'content');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
        expect(result.error.message).toBe('Invalid drawer ID');
      }
    });

    it('reports an oversized note as CONTENT_TOO_LARGE', async () => {
      // The guard working: a refusal to store is not a generic write failure, and the
      // old code reported it as "invalid ID or password".
      vi.mocked(store.saveDrawer).mockResolvedValue({ ok: false, reason: 'content_too_large' });

      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, VALID_UUID, 'password12345', 'Title', 'content');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.CONTENT_TOO_LARGE);
        expect(result.error.message).toBe('Content exceeds the maximum size');
      }
    });

    // The Zod branch of the save handler had no coverage at all, and it is invisible to
    // the test above: both it and the SaveFailureReason map emit the same
    // 'Content exceeds the maximum size', so mutating `iss.code === 'too_big'` to a
    // wrong string left all 56 tests green. Two violations, two classifications.
    //
    // SAV-01 — The two caps are now told apart in the code the renderer receives: the
    // schema ceiling counts CODE POINTS, while store's `content_too_large` counts UTF-8
    // BYTES. Collapsing them meant the user could not be told which limit refused them.
    it('classifies a schema ceiling violation as CONTENT_TOO_LONG and any other as VALIDATION_ERROR', async () => {
      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const tooBig = await handler({}, VALID_UUID, 'password12345', 'Title', 'x'.repeat(MAX_CONTENT_CODE_POINTS + 1));
      // An empty password: SaveDrawerSchema holds a sanity `.min(1)` and no policy, so
      // this is the "some other schema violation" case. 'short' cannot be used — under
      // the strong policy it is still a legal save password, which is the point of
      // HYG-22's split.
      const tooShort = await handler({}, VALID_UUID, '', 'Title', 'content');
      expect({
        tooBig: { ok: tooBig.ok, code: tooBig.ok ? null : tooBig.error.code },
        tooShort: { ok: tooShort.ok, code: tooShort.ok ? null : tooShort.error.code },
      }).toEqual({
        tooBig: { ok: false, code: ErrorCode.CONTENT_TOO_LONG },
        tooShort: { ok: false, code: ErrorCode.VALIDATION_ERROR },
      });
    });

    // HYG-22 — 'password_too_weak' was removed from the union and from SAVE_ERRORS
    // because saveDrawer cannot produce it. Listing the reasons exhaustively is what
    // keeps a removed reason from lingering in the map: the handler indexes SAVE_ERRORS
    // by reason, so an entry for a reason no store returns is untested and unreachable.
    it('maps every save failure reason to its own code and message', async () => {
      vi.mocked(store.saveDrawer).mockResolvedValue({ ok: true });
      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const reasons = [
        'invalid_id',
        'wrong_password',
        'kdf_out_of_bounds',
        'kdf_backend_unavailable',
        'content_too_large',
        'too_large',
        'write_failed',
      ] as const;

      const envelopes = [];
      for (const reason of reasons) {
        vi.mocked(store.saveDrawer).mockResolvedValue({ ok: false, reason });
        const result = await handler({}, VALID_UUID, 'password12345', 'Title', 'content');
        if (result.ok) throw new Error(`expected failure for ${reason}`);
        envelopes.push(`${result.error.code}:${result.error.message}`);
      }

      expect(new Set(envelopes).size).toBe(reasons.length);
    });

    it('reports a failed password check on save as WRONG_PASSWORD, not as a validation or write failure', async () => {
      // WRONG_PASSWORD had no assertion anywhere in the suite before HYG-22: it appears
      // in only one place in SAVE_ERRORS and in the i18n map, so deleting it — or
      // pointing it at WRITE_FAILED, which "Failed to save drawer" renders as the
      // generic "The operation could not be completed." — changed nothing observable.
      vi.mocked(store.saveDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });

      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, VALID_UUID, 'wrong-password', 'Title', 'content');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRONG_PASSWORD);
        expect(result.error.message).toBe('Password is incorrect');
      }
    });

    it('returns VALIDATION_ERROR on invalid id', async () => {
      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, 'bad', 'password12345', 'Title', 'content');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
      expect(store.saveDrawer).not.toHaveBeenCalled();
    });

    it('returns WRITE_FAILED when store throws', async () => {
      vi.mocked(store.saveDrawer).mockRejectedValue(new Error('io error'));

      const handler = getHandler(CHANNELS.SAVE_DRAWER);
      const result = await handler({}, VALID_UUID, 'password12345', 'Title', 'content');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.message).toBe('Failed to save drawer');
      }
    });
  });

  describe('delete-drawer', () => {
    it('returns ok on success', async () => {
      vi.mocked(store.deleteDrawer).mockResolvedValue({ ok: true });

      const handler = getHandler(CHANNELS.DELETE_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result).toEqual({ ok: true, data: undefined });
    });

    it('returns FILE_NOT_FOUND when store returns not_found', async () => {
      vi.mocked(store.deleteDrawer).mockResolvedValue({ ok: false, reason: 'not_found' });

      const handler = getHandler(CHANNELS.DELETE_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.FILE_NOT_FOUND);
        expect(result.error.message).toBe('Drawer not found');
      }
    });

    it('returns PERMISSION_DENIED when store returns permission_denied', async () => {
      vi.mocked(store.deleteDrawer).mockResolvedValue({ ok: false, reason: 'permission_denied' });

      const handler = getHandler(CHANNELS.DELETE_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.PERMISSION_DENIED);
        expect(result.error.message).toBe('Permission denied — cannot delete drawer');
      }
    });

    it('returns VALIDATION_ERROR on invalid id', async () => {
      const handler = getHandler(CHANNELS.DELETE_DRAWER);
      const result = await handler({}, 'not-a-uuid');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
      expect(store.deleteDrawer).not.toHaveBeenCalled();
    });

    it('returns WRITE_FAILED when store throws', async () => {
      vi.mocked(store.deleteDrawer).mockRejectedValue(new Error('disk error'));

      const handler = getHandler(CHANNELS.DELETE_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
      }
    });
  });

  describe('export-drawer', () => {
    it('returns ok with token and content on success', async () => {
      const raw = '{"id":"x","title":"t"}';
      vi.mocked(store.readDrawerRaw).mockResolvedValue({ ok: true, data: raw });

      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toHaveProperty('token');
        expect(typeof result.data.token).toBe('string');
        expect(result.data.content).toBe(raw);
      }
    });

    it('returns FILE_NOT_FOUND when store returns not_found', async () => {
      vi.mocked(store.readDrawerRaw).mockResolvedValue({ ok: false, reason: 'not_found' });

      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.FILE_NOT_FOUND);
        expect(result.error.message).toBe('Drawer not found');
      }
    });

    it('returns CONTENT_TOO_LARGE when store returns too_large', async () => {
      vi.mocked(store.readDrawerRaw).mockResolvedValue({ ok: false, reason: 'too_large' });

      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.CONTENT_TOO_LARGE);
        expect(result.error.message).toBe('Drawer file exceeds the maximum size');
      }
    });

    it('returns DRAWER_UNREADABLE when store returns unreadable', async () => {
      vi.mocked(store.readDrawerRaw).mockResolvedValue({ ok: false, reason: 'unreadable' });

      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.DRAWER_UNREADABLE);
        expect(result.error.message).toBe('Drawer file could not be read — check permissions');
      }
    });

    it('returns VALIDATION_ERROR on invalid id', async () => {
      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, 'not-a-uuid');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
      expect(store.readDrawerRaw).not.toHaveBeenCalled();
    });

    it('returns WRITE_FAILED when store throws', async () => {
      vi.mocked(store.readDrawerRaw).mockRejectedValue(new Error('eio'));

      const handler = getHandler(CHANNELS.EXPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
      }
    });
  });

  describe('open-file-dialog', () => {
    it('returns ok with data:null when user cancels (no file selected)', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: [] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });

      const result = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      expect(result).toEqual({ ok: true, data: null });
      expect(showOpenDialog).toHaveBeenCalledWith({
        properties: ['openFile'],
        filters: [{ name: 'Clavis Drawers', extensions: ['clavis'] }],
      });
    });

    it('returns ok with token and fileName on valid selection', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/home/user/secret.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });

      const result = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).not.toBeNull();
        expect(result.data!.fileName).toBe('secret.clavis');
        expect(result.data!.token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      }
      expect(showOpenDialog).toHaveBeenCalledOnce();
    });

    it('returns FILE_NOT_FOUND error when dialog throws', async () => {
      const showOpenDialog = vi.fn().mockRejectedValue(new Error('dialog crash'));
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });

      const result = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.FILE_NOT_FOUND);
        expect(result.error.message).toBe('Failed to open file dialog');
      }
    });
  });

  describe('import-drawer', () => {
    beforeEach(() => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: [] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      // Reset file handle mock
      openMock.mockReset();
    });

    it('returns VALIDATION_ERROR for non-uuid token', async () => {
      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, 'not-a-uuid');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
    });

    it('returns VALIDATION_ERROR "Invalid or expired import token" for unknown uuid token', async () => {
      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, VALID_UUID);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
        expect(result.error.message).toBe('Invalid or expired import token');
      }
      expect(openMock).not.toHaveBeenCalled();
    });

    it('returns ok after successful import and consumes token (one-shot)', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/import.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      expect(dialogResult.ok).toBe(true);
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('{"id":"x","title":"t","iconData":"i","createdAt":0,"updatedAt":0,"encryptedData":"e","salt":"s","iv":"i","authTag":"a","keyDerivation":{"algorithm":"x","iterations":1,"memory":1,"parallelism":1}}'),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);
      vi.mocked(store.importDrawerRaw).mockResolvedValue(true);

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result).toEqual({ ok: true, data: undefined });
      expect(openMock).toHaveBeenCalledWith('/tmp/import.clavis', fsPromises.constants.O_RDONLY | fsPromises.constants.O_NOFOLLOW);
      expect(fileHandleMock.stat).toHaveBeenCalled();
      expect(fileHandleMock.readFile).toHaveBeenCalledWith('utf8');
      expect(fileHandleMock.close).toHaveBeenCalled();
      expect(store.importDrawerRaw).toHaveBeenCalledOnce();

      const replay = await handler({}, token);
      expect(replay.ok).toBe(false);
      if (!replay.ok) {
        expect(replay.error.message).toBe('Invalid or expired import token');
      }
    });

    it('returns INVALID_JSON when importDrawerRaw returns false', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/bad.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('garbage'),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);
      vi.mocked(store.importDrawerRaw).mockResolvedValue(false);

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.INVALID_JSON);
        expect(result.error.message).toBe('Failed to import drawer (invalid file format)');
      }
    });

    it('returns FILE_NOT_FOUND when fs.open throws', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/missing.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      openMock.mockRejectedValue(new Error('ENOENT'));

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.FILE_NOT_FOUND);
        expect(result.error.message).toBe('Failed to read import file');
      }
    });

    it('strips exception details from import error envelope (details === undefined)', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/leak.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      openMock.mockRejectedValue(new Error('read failed: file contents leaked into message'));

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.FILE_NOT_FOUND);
        expect(result.error.details).toBeUndefined();
      }
    });

    it('returns VALIDATION_ERROR "Refusing to import a symbolic link" when file is a symlink', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/link.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => true }),
        readFile: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.VALIDATION_ERROR);
        expect(result.error.message).toBe('Refusing to import a symbolic link');
      }
      expect(fileHandleMock.readFile).not.toHaveBeenCalled();
      expect(store.importDrawerRaw).not.toHaveBeenCalled();
    });

    // Block B — The import handler already held the lstat result and discarded
    // stat.size, so the read itself stayed unbounded: the cap in importDrawerRaw
    // runs on a string already in memory. The shape that can fail on the real
    // defect: stat resolves over the cap, readFile would throw if called, and
    // the handler must refuse — a call-shape assertion ("stat was consulted")
    // stays green if the comparison uses the wrong constant or the wrong branch.
    it('refuses an over-cap file before reading it, using the stat size', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/huge.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: store.MAX_DRAWER_FILE_SIZE + 1 }),
        readFile: vi.fn().mockRejectedValue(new Error('must not read an over-cap file')),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);
      vi.mocked(store.importDrawerRaw).mockResolvedValue(true);

      const handler = getHandler(CHANNELS.IMPORT_DRAWER);
      const result = await handler({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        // Locale-independent: the handler's message is built in getLocale(),
        // so the assertion pins *which* message, not which language.
        expect(result.error.message).toMatch(/too large|demasiado grande/i);
      }
      expect(fileHandleMock.readFile).not.toHaveBeenCalled();
      expect(store.importDrawerRaw).not.toHaveBeenCalled();
    });

    // The two refusals importDrawerRaw throws by type, re-thrown by it specifically so this
    // layer can name them. The handler used to read their message text instead, which meant a
    // reword of either class turned a known refusal into "Failed to read import file". These
    // two tests reword the message on purpose: classification has to follow the type.
    it.each([
      {
        name: 'FileTooLargeError',
        build: () => new store.FileTooLargeError(),
        expected: /too large|demasiado grande/i,
      },
      {
        name: 'DrawerAlreadyExistsError',
        build: () => new store.DrawerAlreadyExistsError('11111111-1111-4111-8111-111111111111'),
        expected: /already exists|já existe/i,
      },
    ])('names a $name by its type even after its message is reworded', async ({ build, expected }) => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/import.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dialogResult.ok) throw new Error('expected ok');
      const token = dialogResult.data!.token;

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('{"id":"x"}'),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);
      const thrown = build();
      thrown.message = 'a wording this handler has never seen';
      vi.mocked(store.importDrawerRaw).mockRejectedValue(thrown);

      const result = await getHandler(CHANNELS.IMPORT_DRAWER)({}, token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.message).toMatch(expected);
      }
    });
  });

  describe('get-app-version', () => {
    it('returns the version reported by electron', async () => {
      vi.mocked(app.getVersion).mockReturnValue('0.4.9-beta');

      const handler = getHandler(CHANNELS.GET_APP_VERSION);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: '0.4.9-beta' });
      expect(app.getVersion).toHaveBeenCalledOnce();
    });
  });

  describe('restart-app', () => {
    it('relaunches, quits on the next tick and returns ok', async () => {
      const handler = getHandler(CHANNELS.RESTART_APP);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: undefined });
      expect(app.relaunch).toHaveBeenCalledOnce();

      // `setImmediate(() => app.quit())` is scheduled, not awaited, by the handler;
      // letting it drain here keeps the assertion honest and leaves no pending
      // immediate that could land inside a later test.
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(app.quit).toHaveBeenCalledOnce();
    });

    it('returns a WRITE_FAILED envelope when relaunch throws, and never quits', async () => {
      vi.mocked(app.relaunch).mockImplementationOnce(() => {
        throw new Error('spawn ENOENT');
      });

      const handler = getHandler(CHANNELS.RESTART_APP);
      const result = await handler({});

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.message).toBe('Failed to restart app');
        expect(result.error.details).toBeUndefined();
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(app.quit).not.toHaveBeenCalled();
    });
  });

  describe('check-update', () => {
    it('returns the tag from a well-formed 2xx body', async () => {
      stubHttps({ body: '{"tag_name":"v9.9.9","name":"Clavis 9.9.9"}' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: { tag_name: 'v9.9.9' } });
      expect(httpsGetMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/ribaudequin/clavis/releases/latest',
        { headers: { 'User-Agent': 'Clavis' } },
        expect.any(Function)
      );
    });

    it('returns no tag for a 2xx body without one', async () => {
      stubHttps({ body: '{}' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: null });
    });

    it('returns null when the response stream errors after the headers', async () => {
      stubHttps({ body: '{"tag_name":"v9.9.9"}', streamError: new Error('ECONNRESET') });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
    });

    it('returns null when the request errors', async () => {
      const stub = stubHttps({ stall: true });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const settled = handler({});
      stub.failRequest(new Error('ENOTFOUND'));

      expect((await settled).ok).toBe(false);
    });

    it('returns null on a non-2xx status without parsing the body and closes the response', async () => {
      const stub = stubHttps({ statusCode: 403, body: '{"message":"API rate limit exceeded"}' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
      // The timeout is cleared when the promise settles, so the response body must be
      // destroyed instead of being left attached to an open socket.
      expect(stub.responseDestroy).toHaveBeenCalledOnce();
    });

    it('returns null on a 5xx status', async () => {
      stubHttps({ statusCode: 503, body: '{"tag_name":"v9.9.9"}' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
    });

    it('returns null on malformed JSON', async () => {
      stubHttps({ body: 'not-json{' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
    });

    it('returns null, not "42", when tag_name is not a string', async () => {
      stubHttps({ body: '{"tag_name":42}' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
    });

    it('returns null when a payload without an object root arrives', async () => {
      stubHttps({ body: '"v9.9.9"' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
    });

    it('resolves null and destroys the request when the response never arrives', async () => {
      const stub = stubHttps({ stall: true });
      vi.useFakeTimers();
      try {
        let settled: PendingSettlement = { done: false };
        // `Handler<C>` is typed by the resolved value, so wrap the real promise
        // back up to observe *whether* it settles, not only what it resolves to.
        void Promise.resolve(getHandler(CHANNELS.CHECK_UPDATE)({})).then((value) => {
          settled = { done: true, value };
        });

        // Ten virtual minutes: no timeout value a reviewer would accept survives
        // this, so the test pins "it settles", not "it settles in 5s".
        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);

        expect(settled).toEqual({
          done: true,
          value: { ok: false, error: { code: ErrorCode.UPDATE_CHECK_FAILED, message: expect.any(String) } },
        });
        expect(stub.destroy).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    });

    it('follows a redirect chain and returns the tag from the final hop', async () => {
      // Two hops: a relative Location (as GitHub sends it for renamed repos) and an
      // absolute one. Both must be resolved against the hop that served them.
      const stub = stubHttps(
        { statusCode: 301, location: '/repos/ribaudequin/clavis/releases/1' },
        { statusCode: 302, location: 'https://api.github.com/final' },
        { body: '{"tag_name":"v9.9.9"}' }
      );

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result).toEqual({ ok: true, data: { tag_name: 'v9.9.9' } });
      expect(stub.urls).toEqual([
        'https://api.github.com/repos/ribaudequin/clavis/releases/latest',
        'https://api.github.com/repos/ribaudequin/clavis/releases/1',
        'https://api.github.com/final',
      ]);
      // A redirect's body is drained, never accumulated: one resume per redirect.
      expect(stub.resume).toHaveBeenCalledTimes(2);
    });

    it('refuses a redirect that leaves https instead of following it', async () => {
      // The same request in clear text is the failure this prevents. The URL list is
      // the assertion that matters: refusing after requesting would still leak it.
      const stub = stubHttps({ statusCode: 302, location: 'http://api.github.com/latest' });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
      expect(stub.urls).toEqual(['https://api.github.com/repos/ribaudequin/clavis/releases/latest']);
      // The refused redirect's body is not drained for reuse or left open: it is closed.
      expect(stub.responseDestroy).toHaveBeenCalledOnce();
    });

    it('refuses a sixth redirect rather than following a loop', async () => {
      // The last script repeats, so this is an unbounded loop as far as the handler
      // can tell. Six requests: the initial one plus five followed redirects.
      const stub = stubHttps({
        statusCode: 307,
        location: 'https://api.github.com/repos/ribaudequin/clavis/releases/latest',
      });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
      expect(stub.urls).toHaveLength(6);
    });

    it('refuses a response body over the 256 KiB cap and stops the transfer', async () => {
      // The cap counts characters, and the payload is refused rather than truncated:
      // a truncated body is not JSON, so parsing it would only produce a second,
      // less truthful refusal. The destroy is the half that is easy to omit — stopping
      // the concatenation alone leaves the peer streaming into a process that answered.
      const stub = stubHttps({ body: 'x'.repeat(256 * 1024 + 1) });

      const handler = getHandler(CHANNELS.CHECK_UPDATE);
      const result = await handler({});

      expect(result.ok).toBe(false);
      expect(stub.responseDestroy).toHaveBeenCalled();
      // The connection itself is left to the response; destroying the request here would
      // be a second teardown of a socket the cap already closed.
      expect(stub.destroy).not.toHaveBeenCalled();
    });
  });

  describe('vault export/import channels (P2.2)', () => {
    beforeEach(() => {
      pendingExports.clear();
      openMock.mockReset();
    });

    it('export-vault returns a token and content and remembers the pending export', async () => {
      vi.mocked(store.exportVaultRaw).mockResolvedValue({ ok: true, data: '{"format":"clavis-vault"}' });

      const result = await getHandler(CHANNELS.EXPORT_VAULT)({});

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.data.content).toBe('{"format":"clavis-vault"}');
      expect(pendingExports.get(result.data.token)).toBe('{"format":"clavis-vault"}');
    });

    it('export-vault maps store failures to distinct vault error codes', async () => {
      vi.mocked(store.exportVaultRaw).mockResolvedValueOnce({ ok: false, reason: 'too_large' });
      const tooLarge = await getHandler(CHANNELS.EXPORT_VAULT)({});
      expect(tooLarge.ok).toBe(false);
      if (!tooLarge.ok) expect(tooLarge.error.code).toBe(ErrorCode.VAULT_TOO_LARGE);

      vi.mocked(store.exportVaultRaw).mockResolvedValueOnce({ ok: false, reason: 'unreadable' });
      const unreadable = await getHandler(CHANNELS.EXPORT_VAULT)({});
      expect(unreadable.ok).toBe(false);
      if (!unreadable.ok) expect(unreadable.error.code).toBe(ErrorCode.VAULT_UNREADABLE);

      vi.mocked(store.exportVaultRaw).mockResolvedValueOnce({ ok: false, reason: 'bad_drawer', title: 'Banco' });
      const badDrawer = await getHandler(CHANNELS.EXPORT_VAULT)({});
      expect(badDrawer.ok).toBe(false);
      if (!badDrawer.ok) {
        expect(badDrawer.error.code).toBe(ErrorCode.VAULT_BAD_DRAWER);
        expect(badDrawer.error.details).toEqual({ title: 'Banco' });
        expect(badDrawer.error.message).toContain('Banco');
      }
    });

    it('caps pendingExports oldest-out', async () => {
      vi.mocked(store.exportVaultRaw).mockResolvedValue({ ok: true, data: 'vault' });
      for (let i = 0; i < 12; i += 1) {
        await getHandler(CHANNELS.EXPORT_VAULT)({});
      }
      expect(pendingExports.size).toBeLessThanOrEqual(8);
    });

    it('open-vault-file-dialog cancels with data:null and filters .clavis-vault', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: [] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });

      const result = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});

      expect(result).toEqual({ ok: true, data: null });
      expect(showOpenDialog).toHaveBeenCalledWith({
        properties: ['openFile'],
        filters: [{ name: 'Clavis Vault', extensions: ['clavis-vault'] }],
      });
    });

    it('import-vault imports through the one-shot token and returns counts', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/backup.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      expect(dialogResult.ok).toBe(true);
      if (!dialogResult.ok || dialogResult.data === null) throw new Error('expected token');

      const fileHandleMock = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('{"format":"clavis-vault"}'),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValue(fileHandleMock);
      vi.mocked(store.importVaultRaw).mockResolvedValue({ ok: true, imported: 2, skipped: 1 });

      const handler = getHandler(CHANNELS.IMPORT_VAULT);
      const result = await handler({}, dialogResult.data.token);

      expect(result).toEqual({ ok: true, data: { imported: 2, skipped: 1 } });
      expect(store.importVaultRaw).toHaveBeenCalledWith('{"format":"clavis-vault"}');
      expect(fileHandleMock.close).toHaveBeenCalled();

      const replay = await handler({}, dialogResult.data.token);
      expect(replay.ok).toBe(false);
      if (!replay.ok) expect(replay.error.code).toBe(ErrorCode.VAULT_TOKEN_EXPIRED);
    });

    it('import-vault reports a partial import with the count written so far', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/backup.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!dialogResult.ok || dialogResult.data === null) throw new Error('expected token');
      openMock.mockResolvedValue({
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('{"format":"clavis-vault"}'),
        close: vi.fn().mockResolvedValue(undefined),
      });
      vi.mocked(store.importVaultRaw).mockResolvedValue({ ok: false, reason: 'write_failed', imported: 3 });

      const result = await getHandler(CHANNELS.IMPORT_VAULT)({}, dialogResult.data.token);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCode.WRITE_FAILED);
        expect(result.error.details).toEqual({ imported: 3 });
      }
    });

    it('import-vault maps store limit and size failures to their own codes', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/backup.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      openMock.mockResolvedValue({
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 100 }),
        readFile: vi.fn().mockResolvedValue('{}'),
        close: vi.fn().mockResolvedValue(undefined),
      });

      const first = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!first.ok || first.data === null) throw new Error('expected token');
      vi.mocked(store.importVaultRaw).mockResolvedValueOnce({ ok: false, reason: 'limit_exceeded', imported: 0 });
      const tooMany = await getHandler(CHANNELS.IMPORT_VAULT)({}, first.data.token);
      expect(tooMany.ok).toBe(false);
      if (!tooMany.ok) expect(tooMany.error.code).toBe(ErrorCode.VAULT_TOO_MANY_DRAWERS);

      const second = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!second.ok || second.data === null) throw new Error('expected token');
      vi.mocked(store.importVaultRaw).mockResolvedValueOnce({ ok: false, reason: 'too_large', imported: 0 });
      const tooLarge = await getHandler(CHANNELS.IMPORT_VAULT)({}, second.data.token);
      expect(tooLarge.ok).toBe(false);
      if (!tooLarge.ok) expect(tooLarge.error.code).toBe(ErrorCode.VAULT_TOO_LARGE);
    });

    it('import-vault maps a read failure to VAULT_UNREADABLE', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/backup.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!dialogResult.ok || dialogResult.data === null) throw new Error('expected token');
      openMock.mockRejectedValueOnce(new Error('EACCES'));

      const result = await getHandler(CHANNELS.IMPORT_VAULT)({}, dialogResult.data.token);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.VAULT_UNREADABLE);
    });

    it('import-vault maps an invalid vault to VAULT_INVALID', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/bad.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dialogResult = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!dialogResult.ok || dialogResult.data === null) throw new Error('expected token');
      openMock.mockResolvedValue({
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: 10 }),
        readFile: vi.fn().mockResolvedValue('nope'),
        close: vi.fn().mockResolvedValue(undefined),
      });
      vi.mocked(store.importVaultRaw).mockResolvedValue({ ok: false, reason: 'invalid_format', imported: 0 });

      const result = await getHandler(CHANNELS.IMPORT_VAULT)({}, dialogResult.data.token);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCode.VAULT_INVALID);
    });

    it('import-vault refuses a symlink and an oversized file before reading', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/x.clavis-vault'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const first = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!first.ok || first.data === null) throw new Error('expected token');
      const symlinkHandle = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => true, size: 10 }),
        readFile: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValueOnce(symlinkHandle);
      const symlinkResult = await getHandler(CHANNELS.IMPORT_VAULT)({}, first.data.token);
      expect(symlinkResult.ok).toBe(false);
      if (!symlinkResult.ok) expect(symlinkResult.error.code).toBe(ErrorCode.VAULT_INVALID);
      expect(symlinkHandle.readFile).not.toHaveBeenCalled();

      const second = await getHandler(CHANNELS.OPEN_VAULT_FILE_DIALOG)({});
      if (!second.ok || second.data === null) throw new Error('expected token');
      const bigHandle = {
        stat: vi.fn().mockResolvedValue({ isSymbolicLink: () => false, size: store.MAX_VAULT_FILE_SIZE + 1 }),
        readFile: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
      };
      openMock.mockResolvedValueOnce(bigHandle);
      const bigResult = await getHandler(CHANNELS.IMPORT_VAULT)({}, second.data.token);
      expect(bigResult.ok).toBe(false);
      if (!bigResult.ok) expect(bigResult.error.code).toBe(ErrorCode.VAULT_TOO_LARGE);
      expect(bigHandle.readFile).not.toHaveBeenCalled();
    });
  });

  describe('handler registration', () => {
    it('registers all expected channels', () => {
      const expected: Channel[] = [
        CHANNELS.LIST_DRAWERS,
        CHANNELS.CREATE_DRAWER,
        CHANNELS.UNLOCK_DRAWER,
        CHANNELS.GET_UNLOCK_DELAY,
        CHANNELS.SAVE_DRAWER,
        CHANNELS.CHANGE_DRAWER_PASSWORD,
        CHANNELS.DELETE_DRAWER,
        CHANNELS.EXPORT_DRAWER,
        CHANNELS.OPEN_FILE_DIALOG,
        CHANNELS.IMPORT_DRAWER,
        CHANNELS.EXPORT_VAULT,
        CHANNELS.OPEN_VAULT_FILE_DIALOG,
        CHANNELS.IMPORT_VAULT,
        CHANNELS.ACTIVITY_TICK,
        CHANNELS.COPY_SECRET,
        CHANNELS.RESTART_APP,
        CHANNELS.GET_APP_VERSION,
        CHANNELS.CHECK_UPDATE,
        CHANNELS.GET_SETTINGS,
        CHANNELS.SET_SETTINGS,
      ];
      for (const channel of expected) {
        expect(handlers.has(channel), `missing handler for ${channel}`).toBe(true);
      }
      expect(handlers.size).toBe(expected.length);
    });
  });

  describe('P1.1 activity tick', () => {
    it('resets the main-process idle timer through the injected callback', async () => {
      const onActivity = vi.fn();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog: vi.fn() },
        onActivity,
      });

      const result = await getHandler(CHANNELS.ACTIVITY_TICK)({});

      expect(result).toEqual({ ok: true, data: undefined });
      expect(onActivity).toHaveBeenCalledOnce();
    });

    it('still answers ok when no activity callback is wired', async () => {
      const result = await getHandler(CHANNELS.ACTIVITY_TICK)({});
      expect(result).toEqual({ ok: true, data: undefined });
    });
  });

  describe('Result envelope', () => {
    it('always returns either ok:true with data or ok:false with structured error', async () => {
      vi.mocked(store.listDrawers).mockResolvedValue({ ok: false, reason: 'unreadable' });
      const handler = getHandler(CHANNELS.LIST_DRAWERS);
      const result = await handler({});
      expect('ok' in result).toBe(true);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toHaveProperty('code');
        expect(result.error).toHaveProperty('message');
        expect(Object.values(ErrorCode)).toContain(result.error.code);
      }
    });
  });

  describe('token whitelist (allowedImportPaths)', () => {
    it('__resetAllowedImportPaths clears the whitelist', async () => {
      const showOpenDialog = vi.fn().mockResolvedValue({ filePaths: ['/tmp/a.clavis'] });
      handlers.clear();
      registerIpcHandlers({
        ipcMain: { handle: (channel, listener) => { handlers.set(channel, listener); } },
        dialog: { showOpenDialog },
      });
      const dlgResult = await getHandler(CHANNELS.OPEN_FILE_DIALOG)({});
      if (!dlgResult.ok) throw new Error('expected ok');
      const token = dlgResult.data!.token;

      readFileMock.mockResolvedValue('{}');
      vi.mocked(store.importDrawerRaw).mockResolvedValue(true);
      await getHandler(CHANNELS.IMPORT_DRAWER)({}, token);

      __resetAllowedImportPaths();
      const replay = await getHandler(CHANNELS.IMPORT_DRAWER)({}, VALID_UUID_2);
      expect(replay.ok).toBe(false);
      if (!replay.ok) {
        expect(replay.error.message).toBe('Invalid or expired import token');
      }
    });
  });

  // P1.2 — Copy with automatic clipboard clearing. Timers are faked so the 30 s
  // clear is observable without sleeping.
  describe('copy-secret', () => {
    const writeText = clipboard.writeText as unknown as Mock;
    const readText = clipboard.readText as unknown as Mock;
    const clear = clipboard.clear as unknown as Mock;

    beforeEach(async () => {
      vi.useFakeTimers();
      writeText.mockReset();
      writeText.mockResolvedValue(undefined);
      readText.mockReset();
      clear.mockClear();
      await clearClipboardTimer();
    });

    afterEach(async () => {
      // A race test may leave `readText` on a pending promise; resolve it so the
      // cleanup clear cannot hang.
      readText.mockReturnValue('');
      await clearClipboardTimer();
      vi.useRealTimers();
    });

    it('writes the text to the clipboard and clears it after 30 seconds', async () => {
      readText.mockReturnValue('secret text');
      const handler = getHandler(CHANNELS.COPY_SECRET);

      const result = await handler({}, 'secret text');

      expect(result).toEqual({ ok: true, data: undefined });
      expect(writeText).toHaveBeenCalledExactlyOnceWith('secret text');

      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS - 1);
      await Promise.resolve();
      expect(clear).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      await Promise.resolve();
      expect(clear).toHaveBeenCalledOnce();
    });

    it('leaves the clipboard alone when the user copied something else later', async () => {
      readText.mockReturnValue('later copy');
      const handler = getHandler(CHANNELS.COPY_SECRET);

      await handler({}, 'secret text');
      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS);
      await Promise.resolve();

      expect(clear).not.toHaveBeenCalled();
    });

    it('replaces the previous timer when a second copy arrives', async () => {
      readText.mockReturnValue('second');
      const handler = getHandler(CHANNELS.COPY_SECRET);

      await handler({}, 'first');
      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS - 10);
      await handler({}, 'second');

      vi.advanceTimersByTime(10);
      await Promise.resolve();
      expect(clear).not.toHaveBeenCalled();

      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS);
      await Promise.resolve();
      expect(clear).toHaveBeenCalledOnce();
    });

    it('rejects an empty text without touching the clipboard', async () => {
      const handler = getHandler(CHANNELS.COPY_SECRET);

      const result = await handler({}, '');

      expect(result.ok).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
    });

    it('rejects text above the content code-point ceiling', async () => {
      const handler = getHandler(CHANNELS.COPY_SECRET);
      const result = await handler({}, 'x'.repeat(10_000_001));
      expect(result.ok).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
    });

    it('clears the clipboard and the timer on quit', async () => {
      readText.mockReturnValue('secret text');
      const handler = getHandler(CHANNELS.COPY_SECRET);
      await handler({}, 'secret text');

      await clearClipboardTimer();

      expect(clear).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS);
      await Promise.resolve();
      expect(clear).toHaveBeenCalledOnce();
    });

    it('reports a failed clipboard write without arming a timer', async () => {
      writeText.mockRejectedValueOnce(new Error('clipboard denied'));
      const handler = getHandler(CHANNELS.COPY_SECRET);

      const result = await handler({}, 'secret text');

      expect(result).toEqual({
        ok: false,
        error: { code: ErrorCode.WRITE_FAILED, message: 'Failed to copy secret', details: undefined },
      });
      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS);
      await Promise.resolve();
      expect(clear).not.toHaveBeenCalled();
    });

    it('does not clear a newer copy while an older clear is reading the clipboard', async () => {
      let resolveOldRead: (value: string) => void = () => {};
      readText.mockReturnValueOnce(new Promise<string>((resolve) => { resolveOldRead = resolve; }));
      const handler = getHandler(CHANNELS.COPY_SECRET);

      await handler({}, 'old');
      vi.advanceTimersByTime(COPY_SECRET_CLEAR_MS);
      await handler({}, 'new');

      resolveOldRead('old');
      await Promise.resolve();
      await Promise.resolve();

      expect(clear).not.toHaveBeenCalled();
    });
  });

  describe('change-drawer-password', () => {
    const CHANGE_ID = '123e4567-e89b-12d3-a456-426614174180';
    const UNLOCK_SHARED_ID = '123e4567-e89b-12d3-a456-426614174181';
    const CURRENT = 'Current!Pass123';
    const NEW = 'New!Password456';

    it('calls the store and returns ok on success', async () => {
      vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: true });
      const handler = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
      const result = await handler({}, VALID_UUID, CURRENT, NEW);
      expect(result).toEqual({ ok: true, data: undefined });
      expect(store.changeDrawerPassword).toHaveBeenCalledWith(VALID_UUID, CURRENT, NEW);
    });

    it('refuses the same password with PASSWORD_UNCHANGED and never calls the store', async () => {
      const handler = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
      const result = await handler({}, VALID_UUID, CURRENT, CURRENT);
      expect(result).toMatchObject({ ok: false, error: { code: ErrorCode.PASSWORD_UNCHANGED } });
      expect(store.changeDrawerPassword).not.toHaveBeenCalled();
    });

    it('refuses weak and common new passwords with the policy codes', async () => {
      const handler = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
      const short = await handler({}, VALID_UUID, CURRENT, 'short');
      const common = await handler({}, VALID_UUID, CURRENT, 'password password password');
      expect(short).toMatchObject({ ok: false, error: { code: ErrorCode.PASSWORD_TOO_SHORT } });
      expect(common).toMatchObject({ ok: false, error: { code: ErrorCode.PASSWORD_TOO_COMMON } });
      expect(store.changeDrawerPassword).not.toHaveBeenCalled();
    });

    it('rejects an invalid id or missing current password as VALIDATION_ERROR', async () => {
      const handler = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
      const badId = await handler({}, 'not-a-uuid', CURRENT, NEW);
      const noCurrent = await handler({}, VALID_UUID, '', NEW);
      expect(badId).toMatchObject({ ok: false, error: { code: ErrorCode.VALIDATION_ERROR } });
      expect(noCurrent).toMatchObject({ ok: false, error: { code: ErrorCode.VALIDATION_ERROR } });
      expect(store.changeDrawerPassword).not.toHaveBeenCalled();
    });

    it('maps a wrong current password to WRONG_PASSWORD', async () => {
      vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: false, reason: 'wrong_password' });
      const handler = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
      const result = await handler({}, VALID_UUID, 'wrong', NEW);
      expect(result).toMatchObject({ ok: false, error: { code: ErrorCode.WRONG_PASSWORD } });
    });

    it('shares the unlock queue and rate limiter with unlock attempts', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: false, reason: 'wrong_password' });
        vi.mocked(store.unlockDrawer).mockResolvedValue({ ok: false, reason: 'wrong_password' });
        const change = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
        const unlock = getHandler(CHANNELS.UNLOCK_DRAWER);

        // Three failed current-password guesses arm the 1s delay for the next attempt.
        await change({}, UNLOCK_SHARED_ID, 'wrong', NEW);
        await change({}, UNLOCK_SHARED_ID, 'wrong', NEW);
        await change({}, UNLOCK_SHARED_ID, 'wrong', NEW);

        // An unlock on the same id waits for the shared ladder.
        const pending = watch(unlock({}, UNLOCK_SHARED_ID, 'wrong'));
        await vi.advanceTimersByTimeAsync(0);
        expect(pending.settled()).toBe(false);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(pending.settled()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('resets the limiter after a successful change and does not count non-password failures', async () => {
      vi.useFakeTimers();
      try {
        const change = getHandler(CHANNELS.CHANGE_DRAWER_PASSWORD);
        vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: false, reason: 'wrong_password' });
        await change({}, CHANGE_ID, 'wrong', NEW);
        await change({}, CHANGE_ID, 'wrong', NEW);
        vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: true });
        await change({}, CHANGE_ID, CURRENT, NEW);

        // Success cleared the two failures: the next failure is immediate.
        vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: false, reason: 'wrong_password' });
        const afterSuccess = watch(change({}, CHANGE_ID, 'wrong', NEW));
        await vi.advanceTimersByTimeAsync(0);
        expect(afterSuccess.settled()).toBe(true);

        // A write failure never counts as a guess.
        vi.mocked(store.changeDrawerPassword).mockResolvedValue({ ok: false, reason: 'write_failed' });
        for (let i = 0; i < 5; i++) {
          const p = watch(change({}, CHANGE_ID, CURRENT, NEW));
          await vi.advanceTimersByTimeAsync(0);
          expect(p.settled()).toBe(true);
        }
        const result = await change({}, CHANGE_ID, CURRENT, NEW);
        expect(result).toMatchObject({ ok: false, error: { code: ErrorCode.WRITE_FAILED } });
      } finally {
        vi.useRealTimers();
      }
    });
  });

});

// Settings — get-settings reads the settings store; set-settings validates the patch
// (strict schema), saves it, notifies index.ts (idle-lock refresh + push) and returns
// the new state. A write failure is WRITE_FAILED, a bad patch is VALIDATION_ERROR.
describe('settings channels', () => {
  const STATE: SettingsState = {
    settings: { locale: 'pt-PT', idleLockMinutes: 1 },
    resolvedLocale: 'pt-PT',
  };

  function registerWithSettingsSpy(): ReturnType<typeof vi.fn> {
    const onSettingsChanged = vi.fn();
    handlers = new Map<Channel, IpcListener>();
    registerIpcHandlers({
      ipcMain: {
        handle: (channel, listener) => {
          handlers.set(channel, listener);
        },
      },
      dialog: { showOpenDialog: vi.fn() },
      onSettingsChanged,
    });
    return onSettingsChanged;
  }

  it('get-settings returns the state from the settings module', async () => {
    vi.mocked(settingsModule.getSettingsState).mockReturnValue(STATE);
    const result = await getHandler(CHANNELS.GET_SETTINGS)({});
    expect(result).toEqual({ ok: true, data: STATE });
  });

  it('set-settings validates, saves, notifies and returns the new state', async () => {
    const onSettingsChanged = registerWithSettingsSpy();
    vi.mocked(settingsModule.updateSettings).mockResolvedValue(STATE);

    const result = await getHandler(CHANNELS.SET_SETTINGS)({}, { locale: 'pt-PT', idleLockMinutes: 1 });

    expect(settingsModule.updateSettings).toHaveBeenCalledWith({ locale: 'pt-PT', idleLockMinutes: 1 });
    expect(onSettingsChanged).toHaveBeenCalledWith(STATE);
    expect(result).toEqual({ ok: true, data: STATE });
  });

  it('refuses an unknown key or a bad value with VALIDATION_ERROR and saves nothing', async () => {
    const onSettingsChanged = registerWithSettingsSpy();

    // Casts on purpose: this is the untrusted renderer payload the schema must refuse.
    const unknown = await getHandler(CHANNELS.SET_SETTINGS)({}, { theme: 'dark' } as never);
    const bad = await getHandler(CHANNELS.SET_SETTINGS)({}, { idleLockMinutes: 2 } as never);

    expect(unknown).toMatchObject({ ok: false, error: { code: ErrorCode.VALIDATION_ERROR } });
    expect(bad).toMatchObject({ ok: false, error: { code: ErrorCode.VALIDATION_ERROR } });
    expect(settingsModule.updateSettings).not.toHaveBeenCalled();
    expect(onSettingsChanged).not.toHaveBeenCalled();
  });

  it('maps a failed write to WRITE_FAILED and does not notify', async () => {
    const onSettingsChanged = registerWithSettingsSpy();
    vi.mocked(settingsModule.updateSettings).mockRejectedValue(new Error('disk full'));

    const result = await getHandler(CHANNELS.SET_SETTINGS)({}, { locale: 'en' });

    expect(result).toMatchObject({ ok: false, error: { code: ErrorCode.WRITE_FAILED } });
    expect(onSettingsChanged).not.toHaveBeenCalled();
  });
});
