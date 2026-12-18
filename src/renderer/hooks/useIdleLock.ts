import { useEffect, useRef } from 'react';

// P1.1 — How often activity events are forwarded to the main process. Mousemove
// fires far more often than the idle timeout needs; one tick a second keeps the
// main-process clock fresh without flooding IPC.
export const ACTIVITY_TICK_INTERVAL_MS = 1_000;

const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'mousemove', 'wheel', 'touchstart', 'touchmove'] as const;

interface UseIdleLockOptions {
  /** Whether the drawer is open and should be protected (false while locked). */
  active: boolean;
  /** While true (saving, deleting, confirmation modal), lock requests are deferred. */
  paused: boolean;
  onLock: () => void;
}

export function useIdleLock({ active, paused, onLock }: UseIdleLockOptions): void {
  const onLockRef = useRef(onLock);
  onLockRef.current = onLock;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const pendingLockRef = useRef(false);

  useEffect(() => {
    if (!active) {
      pendingLockRef.current = false;
      return;
    }
    const api = window.electronAPI;
    if (!api) return;

    let lastTick = 0;
    function reportActivity(): void {
      const now = Date.now();
      if (now - lastTick < ACTIVITY_TICK_INTERVAL_MS) return;
      lastTick = now;
      try {
        void api.reportActivity().catch(() => {});
      } catch {
        // A missing bridge must never break typing in the drawer.
      }
    }

    function requestLock(): void {
      if (pausedRef.current) {
        pendingLockRef.current = true;
        return;
      }
      onLockRef.current();
    }

    const unsubscribe = api.onLockRequest(requestLock);
    reportActivity();
    for (const name of ACTIVITY_EVENTS) {
      document.addEventListener(name, reportActivity, { passive: true });
    }
    // 'input' does not bubble, so listening on document misses the textarea; a
    // capturing listener on window sees every input event in the tree.
    window.addEventListener('input', reportActivity, true);

    return () => {
      unsubscribe();
      for (const name of ACTIVITY_EVENTS) {
        document.removeEventListener(name, reportActivity);
      }
      window.removeEventListener('input', reportActivity, true);
    };
  }, [active]);

  // A lock request that arrived during a save/delete/modal runs once the
  // operation settles — the drawer is not left unlocked because it was busy.
  useEffect(() => {
    if (paused || !active || !pendingLockRef.current) return;
    pendingLockRef.current = false;
    onLockRef.current();
  }, [paused, active]);
}
