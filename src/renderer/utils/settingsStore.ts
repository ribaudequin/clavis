import type { SettingsState } from '../../shared/types';
import { resolveLocale } from '../../shared/locale';
import { setActiveLocale } from '../../i18n';

// Renderer-side settings source. The bootstrap loads the state once before the first
// render; the main-process `settings-changed` push updates it afterwards. The source
// tolerates a partial `window.electronAPI` (unit tests stub only the methods they
// need): without getSettings/onSettingsChanged it falls back to the system language.

type Listener = () => void;

let state: SettingsState | null = null;
let unsubscribeBridge: (() => void) | null = null;
let bridgeWired = false;
let version = 0;
const listeners = new Set<Listener>();

function fallbackState(): SettingsState {
  return {
    settings: { locale: 'system', idleLockMinutes: 5 },
    resolvedLocale: resolveLocale(navigator.language || 'en'),
  };
}

function notify(): void {
  version += 1;
  for (const listener of listeners) listener();
}

export function applySettings(next: SettingsState): void {
  state = next;
  setActiveLocale(next.resolvedLocale);
  notify();
}

export function getSettingsVersion(): number {
  return version;
}

export function getSettingsSnapshot(): SettingsState | null {
  return state;
}

// Reads the saved settings before the first paint. Language is applied here, not in a
// React effect, so the window never paints in the wrong language.
export async function loadInitialSettings(): Promise<SettingsState> {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (api && typeof api.getSettings === 'function') {
    try {
      const result = await api.getSettings();
      if (result.ok) {
        state = result.data;
        setActiveLocale(result.data.resolvedLocale);
        notify();
        return result.data;
      }
    } catch {
      // Fall through to the system fallback; the app must still start.
    }
  }
  const fallback = fallbackState();
  state = fallback;
  setActiveLocale(fallback.resolvedLocale);
  notify();
  return fallback;
}

function wireBridge(): void {
  if (bridgeWired) return;
  bridgeWired = true;
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (!api || typeof api.onSettingsChanged !== 'function') return;
  unsubscribeBridge = api.onSettingsChanged((next) => applySettings(next));
}

export function subscribeSettings(listener: Listener): () => void {
  wireBridge();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Tests: forget the state and the bridge subscription.
export function __resetSettingsStoreForTests(): void {
  unsubscribeBridge?.();
  unsubscribeBridge = null;
  bridgeWired = false;
  state = null;
  version = 0;
  listeners.clear();
}
