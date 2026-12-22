import React, { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import HomeScreen from './pages/HomeScreen';
import ErrorBoundary from './components/ErrorBoundary';
import ToastProvider from './components/ToastProvider';
import { applyDocumentLanguage } from '../i18n';
import {
  getSettingsVersion,
  loadInitialSettings,
  subscribeSettings,
} from './utils/settingsStore';

import './index.css';

// Settings — the root subscribes to the settings source. When the language changes,
// the root re-renders and every component below it (HomeScreen, an open drawer, the
// modals, the class ErrorBoundary) picks up the new active locale from t(). There is
// no `key` remount: an open drawer and its unsaved text must survive a language switch.
function AppRoot(): React.JSX.Element {
  // The snapshot is a version counter: a new settings state bumps it, so the root
  // re-renders and every t() consumer below it renders in the new language.
  useSyncExternalStore(subscribeSettings, getSettingsVersion, getSettingsVersion);
  return (
    <React.StrictMode>
      <ErrorBoundary>
        <ToastProvider>
          <HomeScreen />
        </ToastProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}

// The bootstrap waits for the saved settings before the first render, so the first
// paint is already in the user's language and document.documentElement.lang agrees.
// Nothing renders until loadInitialSettings() settles (it resolves immediately when
// the bridge is absent, which keeps unit tests and a failed IPC call functional).
async function bootstrap(): Promise<void> {
  await loadInitialSettings();
  applyDocumentLanguage();
  createRoot(document.getElementById('root') as HTMLElement).render(<AppRoot />);
}

void bootstrap();
