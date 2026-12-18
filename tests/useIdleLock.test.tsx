// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { useIdleLock, ACTIVITY_TICK_INTERVAL_MS } from '../src/renderer/hooks/useIdleLock';

interface HarnessProps {
  active?: boolean;
  paused?: boolean;
  onLock?: () => void;
}

function Harness({ active = true, paused = false, onLock = () => {} }: HarnessProps): null {
  useIdleLock({ active, paused, onLock });
  return null;
}

let lockListener: (() => void) | null = null;
let reportActivity: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
  lockListener = null;
  reportActivity = vi.fn(async () => ({ ok: true as const, data: undefined }));
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    onLockRequest: (listener: () => void) => {
      lockListener = listener;
      return () => {
        lockListener = null;
      };
    },
    reportActivity,
  };
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  vi.useRealTimers();
});

describe('useIdleLock', () => {
  it('subscribes and reports activity on mount while active', () => {
    render(<Harness />);

    expect(lockListener).not.toBeNull();
    expect(reportActivity).toHaveBeenCalledTimes(1);
  });

  it('reports activity on keyboard, pointer, wheel and touch events, throttled', () => {
    render(<Harness />);
    vi.advanceTimersByTime(ACTIVITY_TICK_INTERVAL_MS);
    fireEvent.keyDown(document, { key: 'a' });
    expect(reportActivity).toHaveBeenCalledTimes(2);

    // Inside the throttle window: no extra IPC tick.
    fireEvent.mouseMove(document);
    fireEvent.wheel(document);
    fireEvent.touchStart(document);
    expect(reportActivity).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(ACTIVITY_TICK_INTERVAL_MS);
    fireEvent.pointerDown(document);
    expect(reportActivity).toHaveBeenCalledTimes(3);
  });

  it('sees non-bubbling input events on the textarea', () => {
    render(<Harness />);
    vi.advanceTimersByTime(ACTIVITY_TICK_INTERVAL_MS);
    const input = document.createElement('textarea');
    document.body.appendChild(input);
    fireEvent.input(input, { target: { value: 'x' } });
    expect(reportActivity).toHaveBeenCalledTimes(2);
    input.remove();
  });

  it('calls onLock when the main process sends the lock signal', () => {
    const onLock = vi.fn();
    render(<Harness onLock={onLock} />);

    act(() => lockListener?.());

    expect(onLock).toHaveBeenCalledOnce();
  });

  it('defers a lock signal while paused and runs it once unpaused', () => {
    const onLock = vi.fn();
    const { rerender } = render(<Harness paused onLock={onLock} />);

    act(() => lockListener?.());
    expect(onLock).not.toHaveBeenCalled();

    rerender(<Harness paused={false} onLock={onLock} />);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it('does not subscribe or report activity while inactive, and unsubscribes when deactivated', () => {
    const { rerender } = render(<Harness active={false} />);
    expect(lockListener).toBeNull();
    expect(reportActivity).not.toHaveBeenCalled();

    rerender(<Harness active />);
    expect(lockListener).not.toBeNull();
    expect(reportActivity).toHaveBeenCalledTimes(1);

    rerender(<Harness active={false} />);
    expect(lockListener).toBeNull();
  });

  it('removes its listeners on unmount', () => {
    const { unmount } = render(<Harness />);
    unmount();

    expect(lockListener).toBeNull();
    vi.advanceTimersByTime(ACTIVITY_TICK_INTERVAL_MS);
    fireEvent.keyDown(document, { key: 'a' });
    expect(reportActivity).toHaveBeenCalledTimes(1);
  });
});
