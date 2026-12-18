import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { CHANNELS } from '../src/shared/channels';
import { startIdleLock, idleLockTimeoutMs, IDLE_LOCK_MS, type IdleLockController } from '../src/main/idle-lock';

class FakeWindow extends EventEmitter {
  webContents = { send: vi.fn() };
}

let power: EventEmitter;
let win: FakeWindow | null;
let controller: IdleLockController | null;

function start(timeoutMs?: number): IdleLockController {
  controller = startIdleLock({
    getWindow: () => win,
    powerMonitor: power as unknown as { on: (event: 'lock-screen' | 'suspend', listener: () => void) => unknown },
    timeoutMs,
  });
  controller.watchWindow(win as unknown as Parameters<IdleLockController['watchWindow']>[0]);
  return controller;
}

function sentCount(): number {
  return win ? win.webContents.send.mock.calls.filter(([c]) => c === CHANNELS.LOCK_REQUEST).length : 0;
}

beforeEach(() => {
  vi.useFakeTimers();
  power = new EventEmitter();
  win = new FakeWindow();
  controller = null;
});

afterEach(() => {
  controller?.dispose();
  vi.useRealTimers();
});

describe('idle lock (main process)', () => {
  it('uses a 5 minute default timeout', () => {
    expect(IDLE_LOCK_MS).toBe(5 * 60_000);
  });

  it('reads the e2e timeout override from CLAVIS_IDLE_LOCK_MS and ignores invalid values', () => {
    const previous = process.env.CLAVIS_IDLE_LOCK_MS;
    try {
      delete process.env.CLAVIS_IDLE_LOCK_MS;
      expect(idleLockTimeoutMs()).toBe(IDLE_LOCK_MS);

      process.env.CLAVIS_IDLE_LOCK_MS = '1500';
      expect(idleLockTimeoutMs()).toBe(1500);

      for (const bad of ['0', '-5', 'abc', '']) {
        process.env.CLAVIS_IDLE_LOCK_MS = bad;
        expect(idleLockTimeoutMs()).toBe(IDLE_LOCK_MS);
      }
    } finally {
      if (previous === undefined) delete process.env.CLAVIS_IDLE_LOCK_MS;
      else process.env.CLAVIS_IDLE_LOCK_MS = previous;
    }
  });

  it('sends the lock signal after the timeout and not before', () => {
    start();

    controller?.noteActivity();
    vi.advanceTimersByTime(IDLE_LOCK_MS - 1);
    expect(sentCount()).toBe(0);

    vi.advanceTimersByTime(1);
    expect(sentCount()).toBe(1);
  });

  it('resets the timer on a new activity tick', () => {
    start();

    controller?.noteActivity();
    vi.advanceTimersByTime(IDLE_LOCK_MS - 1_000);
    controller?.noteActivity();
    vi.advanceTimersByTime(IDLE_LOCK_MS - 1_000);
    expect(sentCount()).toBe(0);

    vi.advanceTimersByTime(1_000);
    expect(sentCount()).toBe(1);
  });

  it('does not lock before any activity tick', () => {
    start();
    vi.advanceTimersByTime(IDLE_LOCK_MS * 2);
    expect(sentCount()).toBe(0);
  });

  it.each(['lock-screen', 'suspend'] as const)(
    'locks at once on powerMonitor %s and keeps the idle clock armed',
    (event) => {
      start();
      controller?.noteActivity();

      power.emit(event);
      expect(sentCount()).toBe(1);

      // The clock did not stop at the lock: a screen left locked/suspended still
      // gets the next lock signal when the period expires.
      vi.advanceTimersByTime(IDLE_LOCK_MS);
      expect(sentCount()).toBe(2);
    },
  );

  it('keeps the idle clock armed after the timeout fires', () => {
    start();
    controller?.noteActivity();

    vi.advanceTimersByTime(IDLE_LOCK_MS);
    expect(sentCount()).toBe(1);

    vi.advanceTimersByTime(IDLE_LOCK_MS);
    expect(sentCount()).toBe(2);
  });

  it.each(['minimize', 'hide'] as const)(
    'does not lock at once on window %s, only restarts the idle clock',
    (event) => {
      start();
      controller?.noteActivity();

      win?.emit(event);
      expect(sentCount()).toBe(0);

      // A window left minimized/hidden locks when the period expires.
      vi.advanceTimersByTime(IDLE_LOCK_MS - 1);
      expect(sentCount()).toBe(0);
      vi.advanceTimersByTime(1);
      expect(sentCount()).toBe(1);
    },
  );

  it('does not start the idle clock on minimize when no drawer has reported activity', () => {
    start();

    win?.emit('minimize');
    win?.emit('hide');
    vi.advanceTimersByTime(IDLE_LOCK_MS * 2);

    expect(sentCount()).toBe(0);
  });

  it('restarts the idle clock on minimize so a left-minimized window still locks', () => {
    start();
    controller?.noteActivity();
    vi.advanceTimersByTime(IDLE_LOCK_MS - 1_000);

    win?.emit('minimize');
    // The event reset the clock: the original deadline does not fire.
    vi.advanceTimersByTime(1_000);
    expect(sentCount()).toBe(0);

    vi.advanceTimersByTime(IDLE_LOCK_MS - 1_000);
    expect(sentCount()).toBe(1);
  });

  it('does nothing when there is no window to signal', () => {
    win = null;
    controller = startIdleLock({
      getWindow: () => null,
      powerMonitor: power as unknown as { on: (event: 'lock-screen' | 'suspend', listener: () => void) => unknown },
    });
    controller.noteActivity();
    expect(() => {
      power.emit('lock-screen');
      vi.advanceTimersByTime(IDLE_LOCK_MS);
    }).not.toThrow();
  });

  it('clears the pending timer on dispose', () => {
    start();
    controller?.noteActivity();
    controller?.dispose();

    vi.advanceTimersByTime(IDLE_LOCK_MS * 2);
    expect(sentCount()).toBe(0);
  });
});
