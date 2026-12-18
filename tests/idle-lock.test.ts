import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'events';
import { CHANNELS } from '../src/shared/channels';
import { startIdleLock, IDLE_LOCK_MS, type IdleLockController } from '../src/main/idle-lock';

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

  it.each(['lock-screen', 'suspend'] as const)('locks at once on powerMonitor %s', (event) => {
    start();
    controller?.noteActivity();

    power.emit(event);

    expect(sentCount()).toBe(1);
    // The timer was disarmed by the immediate lock: no duplicate signal later.
    vi.advanceTimersByTime(IDLE_LOCK_MS);
    expect(sentCount()).toBe(1);
  });

  it.each(['minimize', 'hide'] as const)('locks at once when the window emits %s', (event) => {
    start();
    controller?.noteActivity();

    win?.emit(event);

    expect(sentCount()).toBe(1);
    vi.advanceTimersByTime(IDLE_LOCK_MS);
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
