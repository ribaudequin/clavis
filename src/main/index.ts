import { app, BrowserWindow, ipcMain, dialog, shell, Menu, powerMonitor } from 'electron';

import * as path from 'path';
import { ensureDataDir, setDataDir, setUserDataOverridden } from './store.js';
import {
  registerIpcHandlers,
  clearImportTimers,
  clearClipboardTimer,
  hasPendingClipboardSecret,
} from './ipc-handlers.js';
import { observeDownloads } from './downloads.js';
import { logger, initializeLogger } from './logger.js';
import { acquireSingleInstanceLock } from './single-instance.js';
import { windowOptions, windowLoadTarget } from './window-options.js';
import { contextMenuLabels } from './context-menu-labels.js';
import { startIdleLock, idleLockEnvOverrideMs, idleLockTimeoutForMinutes, type IdleLockController } from './idle-lock.js';
import { loadSettings, getSettingsState, setSystemLocaleGetter } from './settings.js';
import { CHANNELS } from '../shared/channels.js';

let mainWindow: BrowserWindow | null = null;
let idleLock: IdleLockController | null = null;

// The log has to follow the profile. Electron's default log directory sits
// inside `userData` on Linux and Windows, but at `~/Library/Logs/<app name>` on
// macOS — Electron 44's own `setAppLogsPath()` documentation says so — so under
// `--user-data-dir=<profile>` the log would land outside the throwaway profile,
// in a file shared by every Clavis process on the machine, and the e2e specs
// would read whichever process wrote there last.
// `app.setAppLogsPath()` overrides the same path service that
// `app.getPath('logs')` reads, so the log stays where the app says it is and the
// specs — which ask the running app — cannot disagree with it. On Linux and
// Windows the resolved path is the one Electron already reports
// (`<userData>/logs`), so this changes nothing there.
let logRelocationError: string | null = null;
if (app.commandLine.hasSwitch('user-data-dir')) {
  try {
    app.setAppLogsPath(path.join(app.getPath('userData'), 'logs'));
  } catch (e) {
    // A failure here must never stop the app from starting: the log simply
    // stays where Electron put it.
    logRelocationError = e instanceof Error ? e.message : String(e);
  }
}

// ARCH-03 — The store and the logger no longer reach into Electron from inside their
// own functions. index.ts owns Electron, so it injects the two values they need at
// module scope, before anything can use the store or the logger: the data directory
// (userData) and whether the profile was overridden (--user-data-dir), which gates the
// legacy-data migration. Both must be set before initializeLogger(), whose file
// transport the first log line depends on.
setDataDir(app.getPath('userData'));
setUserDataOverridden(app.commandLine.hasSwitch('user-data-dir'));

// SEC-09 — The logger is initialized here instead of inside the ready handler
// because the "another instance is already running" line is written before the
// app is ready, and electron-log writes to its own default location until
// `initializeLogger()` points the file transport at the project's log file.
// `app.getPath('logs')` carries no "must be called after ready" restriction in
// the Electron API, and it was measured to return the same path before and
// after ready on Electron 44 — so resolving it this early is safe.
initializeLogger(path.join(app.getPath('logs'), 'Clavis'));

// Reported here and not inside the catch above: `logger.warn` is only safe
// once `initializeLogger()` has pointed the file transport at the log file.
if (logRelocationError) {
  logger.warn('Could not move the log directory into the userData profile', {
    error: logRelocationError,
  });
}

// The lock has to be requested at module scope, before `app.whenReady()` and
// before any window exists: two processes that both passed this point would
// each create a window over the same `userData` directory, and `saveDrawer` is
// a read-modify-write with no lock of its own, so the second write would
// silently discard the first (SEC-09). Electron's own documented pattern is
// the same shape — request the lock at startup, quit immediately if it is
// refused, and let the primary instance carry on loading.
const isPrimaryInstance = acquireSingleInstanceLock({
  app,
  getWindow: () => mainWindow,
});

// DATA-04 — Crash hooks. Registered at module scope, before app.whenReady(), so a crash
// during startup is still captured. Only registered on the primary instance: the process
// that lost the lock race never opened the store, never created a window and never
// registered the IPC handlers, so there is no state worth diagnosing.
//
// `uncaughtException` is the only one that is fatal. It logs the stack, shows the user a
// dialog explaining that unsaved edits in the current drawer are still on disk (the last
// successful save), and exits with code 1. `app.exit(1)` rather than `app.quit()` because
// `before-quit`/`will-quit` handlers may themselves throw, and re-entering our code in a
// crash path is the wrong shape.
//
// `unhandledRejection` is not fatal — an unhandled promise rejection does not kill
// Electron — but it does mean a code path silently swallowed a failure. It is logged but
// not surfaced: showing a dialog for every unhandled rejection would train the user to
// click OK without reading, and the renderer's ErrorBoundary covers the user-facing case.
//
// `render-process-gone` fires when the renderer is killed (OOM, crash, OS). The window
// is already dead, so there is no dialog to show — the log is for post-mortem diagnosis.
if (isPrimaryInstance) {
  process.on('uncaughtException', (err) => {
    logger.error('DATA-04 Uncaught exception in main process', {
      error: err instanceof Error ? (err.stack ?? err.message) : String(err),
    });
    dialog.showErrorBox(
      'Clavis',
      'Clavis encountered an unexpected error and will close. '
      + 'Any unsaved changes in the current drawer were kept — the last successful save is on disk.'
    );
    app.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('DATA-04 Unhandled rejection in main process', {
      error: reason instanceof Error ? (reason.stack ?? reason.message) : String(reason),
    });
  });

  app.on('render-process-gone', (_event, _webContents, details) => {
    // `reason` is 'clean-exit' | 'abnormal-exit' | 'killed' | 'crashed' | 'oom' |
    // 'launch-failed' | 'integrity-failure'. The window is already dead; this is for the log.
    logger.error('DATA-04 Renderer process gone', {
      reason: details.reason,
      exitCode: details.exitCode,
    });
  });
}


function createWindow(): void {
  const opts = windowOptions(app.isPackaged, __dirname, process.platform);
  mainWindow = new BrowserWindow(opts);
  // P1.1 — A recreated window (macOS activate) gets the minimize/hide lock signals too.
  idleLock?.watchWindow(mainWindow);

  mainWindow.loadFile(windowLoadTarget(app.isPackaged, __dirname));

  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-attach-webview', (e) => e.preventDefault());

  // Context menu (cut/copy/paste) — global for all text inputs
  mainWindow.webContents.on('context-menu', (event, params) => {
    // Settings — the context menu follows the resolved locale from the settings store
    // (the saved language, or app.getLocale() when the setting is 'system'), the same
    // value the renderer renders with.
    const labels = contextMenuLabels(getSettingsState().resolvedLocale);
    const menu = Menu.buildFromTemplate([
      { role: 'cut', label: labels.cut, enabled: params.editFlags.canCut },
      { role: 'copy', label: labels.copy, enabled: params.editFlags.canCopy },
      { role: 'paste', label: labels.paste, enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll', label: labels.selectAll, enabled: params.editFlags.canSelectAll },
    ]);
    const win = mainWindow;
    if (win) {
      menu.popup({ window: win });
    }
  });
}

if (!isPrimaryInstance) {
  // Another instance already owns this `userData` directory. Say so in the
  // project's log file and leave without touching a single drawer: the whole
  // point of the lock is that this process never opens the store, never
  // registers the IPC handlers and never creates a window.
  logger.info('Another instance is already running — this one exits', {
    version: app.getVersion(),
    platform: process.platform,
  });
  app.quit();
} else {
  app.whenReady().then(async () => {
    logger.info('Clavis started', { version: app.getVersion(), platform: process.platform, arch: process.arch });
    // Non-fatal check: argon2 native may be unavailable on cross-built Windows artifacts
    try {
      const { isArgon2Available, getArgon2LoadError } = await import('./encryption.js');
      if (!isArgon2Available()) {
        const err = getArgon2LoadError();
        logger.warn('Running with scrypt fallback — argon2 native unavailable', {
          error: err?.message,
        });
      }
    } catch (e) {
      logger.error('Failed to check argon2 availability', { error: e instanceof Error ? e.message : String(e) });
    }
    await ensureDataDir();
    // Settings — main is the single owner of the effective locale: "system" resolves
    // through app.getLocale() here, not through the renderer's navigator.language.
    setSystemLocaleGetter(() => app.getLocale());
    await loadSettings();
    if (idleLockEnvOverrideMs() !== null) {
      logger.info('Idle lock env override active', { env: 'CLAVIS_IDLE_LOCK_MS' });
    }
    Menu.setApplicationMenu(null);
    // P1.1 — The lock clock lives in the main process; the renderer sends activity
    // ticks and listens for the lock signal. The window is resolved per signal, not
    // captured, because macOS recreates it on activate.
    // Settings — the timeout is read live: the e2e env override wins when valid,
    // otherwise the saved setting (null = Never, no idle timer).
    idleLock = startIdleLock({
      getWindow: () => BrowserWindow.getAllWindows()[0] ?? null,
      powerMonitor,
      getTimeoutMs: () =>
        idleLockEnvOverrideMs() ?? idleLockTimeoutForMinutes(getSettingsState().settings.idleLockMinutes),
    });
    registerIpcHandlers({
      ipcMain,
      dialog,
      onActivity: () => idleLock?.noteActivity(),
      onSettingsChanged: (state) => {
        idleLock?.refresh();
        for (const win of BrowserWindow.getAllWindows()) {
          win.webContents.send(CHANNELS.SETTINGS_CHANGED, state);
        }
      },
    });
    createWindow();
    // HYG-24 — The renderer may only revoke the export's blob URL once Chromium is
    // done with it, and only this process can see the download end. The window is
    // resolved per notification, not captured: on macOS the window is recreated when
    // the app is reactivated, and a captured one would point at a destroyed window.
    observeDownloads(() => BrowserWindow.getAllWindows()[0] ?? null);
  });
}

app.on('window-all-closed', () => {
  logger.info('Clavis shutdown', {});
  if (process.platform !== 'darwin') app.quit();
});

// P1.2 — Electron 44's clipboard API is async, so `will-quit` waits for the
// clipboard clear before the process exits — but only while a secret is actually
// waiting to be cleared. Preventing the quit with nothing pending left the app
// hanging on close. The re-entered event is skipped with a flag, and `app.exit(0)`
// ends the process without emitting `will-quit` again.
let quitClipboardHandled = false;
app.on('will-quit', (event) => {
  clearImportTimers();
  idleLock?.dispose();
  if (quitClipboardHandled || !hasPendingClipboardSecret()) return;
  event.preventDefault();
  void clearClipboardTimer().finally(() => {
    quitClipboardHandled = true;
    app.exit(0);
  });
});

app.on('activate', () => {
  // The process that lost the lock race quits as soon as it knows it lost it;
  // without this guard a late `activate` (a macOS dock click) could still open
  // a window in that process — a window with no IPC handlers behind it,
  // because the startup sequence never ran there.
  if (!isPrimaryInstance) return;
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
