import { CHANNELS } from '../shared/channels.js';

// P1.1 — The idle timeout lives in the main process. A renderer timer is throttled
// when the window is hidden or the OS is busy, and `blur` fires on native dialogs,
// so a renderer-only timer would not be a reliable lock. The renderer forwards
// activity ticks; this module owns the clock and pushes the lock signal.
export const IDLE_LOCK_MS = 5 * 60_000;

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
  /** Sends the lock signal now and disarms the timer. */
  lockNow: () => void;
  /** Attaches the minimize/hide lock signals to a (possibly recreated) window. */
  watchWindow: (win: IdleLockWindow) => void;
  /** Clears the pending timer (quit/tests). */
  dispose: () => void;
}

export function startIdleLock(deps: IdleLockDeps): IdleLockController {
  const timeoutMs = deps.timeoutMs ?? IDLE_LOCK_MS;
  let timer: NodeJS.Timeout | null = null;

  function disarm(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function lockNow(): void {
    disarm();
    const win = deps.getWindow();
    win?.webContents.send(CHANNELS.LOCK_REQUEST);
  }

  function noteActivity(): void {
    disarm();
    timer = setTimeout(() => {
      timer = null;
      lockNow();
    }, timeoutMs);
  }

  deps.powerMonitor.on('lock-screen', lockNow);
  deps.powerMonitor.on('suspend', lockNow);

  return {
    noteActivity,
    lockNow,
    watchWindow: (win) => {
      win.on('minimize', lockNow);
      win.on('hide', lockNow);
    },
    dispose: disarm,
  };
}
