import { CHANNELS } from '../shared/channels.js';

// P1.1 — The idle timeout lives in the main process. A renderer timer is throttled
// when the window is hidden or the OS is busy, and `blur` fires on native dialogs,
// so a renderer-only timer would not be a reliable lock. The renderer forwards
// activity ticks; this module owns the clock and pushes the lock signal.
export const IDLE_LOCK_MS = 5 * 60_000;

// The e2e suite shortens the timeout through this environment variable; anything
// invalid (or unset) falls back to the 5 minute default. A shorter lock is never
// weaker security, and the value is local to the launched process.
export function idleLockTimeoutMs(): number {
  const raw = process.env.CLAVIS_IDLE_LOCK_MS;
  if (!raw) return IDLE_LOCK_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : IDLE_LOCK_MS;
}

// Structural types instead of Electron's: the controller only needs `on` and
// `send`, and keeping them structural lets the unit tests drive plain EventEmitters.
export interface IdleLockWindow {
  on(event: 'minimize' | 'hide', listener: () => void): unknown;
  webContents: { send(channel: string): void };
}

export interface IdleLockPowerMonitor {
  on(event: 'lock-screen' | 'suspend', listener: () => void): unknown;
}

export interface IdleLockDeps {
  getWindow: () => IdleLockWindow | null;
  powerMonitor: IdleLockPowerMonitor;
  timeoutMs?: number;
}

export interface IdleLockController {
  /** Resets the idle timer (called for every activity tick from the renderer). */
  noteActivity: () => void;
  /** Sends the lock signal now; the idle timer stays armed if it was armed. */
  lockNow: () => void;
  /** Attaches the minimize/hide signals: these reset the idle timer, not lock at once. */
  watchWindow: (win: IdleLockWindow) => void;
  /** Clears the pending timer (quit/tests). */
  dispose: () => void;
}

export function startIdleLock(deps: IdleLockDeps): IdleLockController {
  const timeoutMs = deps.timeoutMs ?? idleLockTimeoutMs();
  let timer: NodeJS.Timeout | null = null;

  function disarm(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function arm(): void {
    disarm();
    timer = setTimeout(() => {
      timer = null;
      sendLock();
      // Keep the clock armed after a timeout so a screen left locked/suspended
      // (or a window left minimized/hidden) is locked again on the next period.
      arm();
    }, timeoutMs);
  }

  function sendLock(): void {
    const win = deps.getWindow();
    win?.webContents.send(CHANNELS.LOCK_REQUEST);
  }

  function lockNow(): void {
    const wasArmed = timer !== null;
    sendLock();
    // The idle clock does not stop at a lock signal: a screen locked or suspended
    // (or a window left minimized/hidden) must still lock when the period expires.
    if (wasArmed) arm();
  }

  // Minimize/hide must not close a clean drawer at once; it only restarts the
  // idle clock, so a window left minimized/hidden locks when the period expires.
  // With no clock running (no drawer open), there is nothing to restart.
  function restartClock(): void {
    if (timer !== null) arm();
  }

  deps.powerMonitor.on('lock-screen', lockNow);
  deps.powerMonitor.on('suspend', lockNow);

  return {
    noteActivity: arm,
    lockNow,
    watchWindow: (win) => {
      win.on('minimize', restartClock);
      win.on('hide', restartClock);
    },
    dispose: disarm,
  };
}
