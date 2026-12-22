import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { CHANNELS } from '../src/shared/channels';
import { startIdleLock, idleLockTimeoutMs, idleLockTimeoutForMinutes, IDLE_LOCK_MS, type IdleLockController } from '../src/main/idle-lock';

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

// Settings — the timeout is read live through getTimeoutMs (null = Never). The clock
// is armed only by an activity tick, and refresh() re-arms only an armed clock.
describe('idle lock — settings timeout', () => {
  function startWith(getTimeoutMs: () => number | null): IdleLockController {
    controller = startIdleLock({
      getWindow: () => win,
      powerMonitor: power as unknown as { on: (event: 'lock-screen' | 'suspend', listener: () => void) => unknown },
      getTimeoutMs,
    });
    controller.watchWindow(win as unknown as Parameters<IdleLockController['watchWindow']>[0]);
    return controller;
  }

  it('maps settings minutes to milliseconds, and never to null', () => {
    expect(idleLockTimeoutForMinutes(1)).toBe(60_000);
    expect(idleLockTimeoutForMinutes(5)).toBe(300_000);
    expect(idleLockTimeoutForMinutes(15)).toBe(900_000);
    expect(idleLockTimeoutForMinutes('never')).toBeNull();
  });

  it('uses the live timeout: refresh() re-arms an armed clock with the new value', () => {
    let ms: number | null = 60_000;
    startWith(() => ms);
    controller?.noteActivity();
    vi.advanceTimersByTime(59_000);
    expect(sentCount()).toBe(0);

    ms = 10_000;
    controller?.refresh();
    vi.advanceTimersByTime(9_999);
    expect(sentCount()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(sentCount()).toBe(1);
  });

  it('Never: noteActivity arms no timer at all, so nothing locks and no 0 ms loop exists', () => {
    startWith(() => null);
    controller?.noteActivity();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60 * 60_000);
    expect(sentCount()).toBe(0);
  });

  it('Never still locks on screen lock and suspend', () => {
    startWith(() => null);
    controller?.noteActivity();
    power.emit('lock-screen');
    expect(sentCount()).toBe(1);
    power.emit('suspend');
    expect(sentCount()).toBe(2);
  });

  it('refresh() does nothing when the clock is not armed; the next activity arms it', () => {
    let ms: number | null = null;
    startWith(() => ms);
    controller?.refresh();
    ms = 30_000;
    controller?.refresh();
    vi.advanceTimersByTime(120_000);
    expect(sentCount()).toBe(0);

    controller?.noteActivity();
    vi.advanceTimersByTime(30_000);
    expect(sentCount()).toBe(1);
  });

  it('switching to Never with refresh() disarms an armed clock', () => {
    let ms: number | null = 30_000;
    startWith(() => ms);
    controller?.noteActivity();
    ms = null;
    controller?.refresh();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(600_000);
    expect(sentCount()).toBe(0);
  });

  it('after a timeout the clock stays armed; refresh() applies a switch to Never', () => {
    let ms: number | null = 30_000;
    startWith(() => ms);
    controller?.noteActivity();
    vi.advanceTimersByTime(30_000);
    expect(sentCount()).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    // The timer already scheduled fires with the timeout it was armed with; only a
    // refresh() applies the new setting to an armed clock.
    ms = null;
    controller?.refresh();
    vi.advanceTimersByTime(30_000);
    expect(sentCount()).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
