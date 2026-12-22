import { CHANNELS } from '../shared/channels.js';
import type { IdleLockSetting } from '../shared/types.js';

// P1.1 — The idle timeout lives in the main process. A renderer timer is throttled
// when the window is hidden or the OS is busy, and `blur` fires on native dialogs,
// so a renderer-only timer would not be a reliable lock. The renderer forwards
// activity ticks; this module owns the clock and pushes the lock signal.
export const IDLE_LOCK_MS = 5 * 60_000;

// The e2e suite shortens the timeout through this environment variable. Returns null
// when unset or invalid, so the caller can fall back to the saved setting.
export function idleLockEnvOverrideMs(): number | null {
  const raw = process.env.CLAVIS_IDLE_LOCK_MS;
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// Kept for tests and callers that want the env-or-default number.
export function idleLockTimeoutMs(): number {
  return idleLockEnvOverrideMs() ?? IDLE_LOCK_MS;
}

// Settings value -> milliseconds; null means Never (no idle timer at all).
export function idleLockTimeoutForMinutes(minutes: IdleLockSetting): number | null {
  return minutes === 'never' ? null : minutes * 60_000;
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
  /** Live timeout in ms; null = Never (no idle timer). Read on every arm. */
  getTimeoutMs?: () => number | null;
  /** Fixed timeout for tests; ignored when getTimeoutMs is supplied. */
  timeoutMs?: number;
}

export interface IdleLockController {
  /** Resets the idle timer (called for every activity tick from the renderer). */
  noteActivity: () => void;
  /** Sends the lock signal now; the idle timer stays armed if it was armed. */
  lockNow: () => void;
  /** Re-reads the timeout: re-arms only an already-armed clock. */
  refresh: () => void;
  /** Attaches the minimize/hide signals: these reset the idle timer, not lock at once. */
  watchWindow: (win: IdleLockWindow) => void;
  /** Clears the pending timer (quit/tests). */
  dispose: () => void;
}

export function startIdleLock(deps: IdleLockDeps): IdleLockController {
  let timer: NodeJS.Timeout | null = null;

  function resolveTimeout(): number | null {
    if (deps.getTimeoutMs) return deps.getTimeoutMs();
    if (deps.timeoutMs !== undefined) return deps.timeoutMs;
    return idleLockTimeoutMs();
  }

  function disarm(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function arm(): void {
    disarm();
    const timeoutMs = resolveTimeout();
    // Never: no timer at all. Handing null to setTimeout would coerce it to 0 ms and
    // fire a lock request in a tight loop, so this is the guard that stops that.
    if (timeoutMs === null || timeoutMs <= 0) return;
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
    refresh: () => {
      if (timer !== null) arm();
    },
    watchWindow: (win) => {
      win.on('minimize', restartClock);
      win.on('hide', restartClock);
    },
    dispose: disarm,
  };
}
