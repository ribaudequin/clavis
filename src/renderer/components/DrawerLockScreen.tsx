import React, { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { t } from '../../i18n';

interface DrawerLockScreenProps {
  onSubmit: (password: string) => Promise<void>;
  error: string | null;
}

// P1.1 — Shown instead of the editor when a drawer with unsaved edits is locked.
// It renders no title or content: the edits stay in React state, hidden until the
// drawer password is entered again. There is no dismiss path (no Cancel, no Escape)
// — the only way back is the password.
function DrawerLockScreen({ onSubmit, error }: DrawerLockScreenProps): React.JSX.Element {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useFocusTrap(panelRef, { isActive: true });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!loading) inputRef.current?.focus();
  }, [loading]);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (loading || password === '') return;
    setLoading(true);
    try {
      await onSubmit(password);
    } catch {
      // The parent maps a thrown bridge call to lockError; nothing to add here.
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-lock-title"
        className="bg-white rounded-lg shadow-xs p-6 w-full max-w-sm"
      >
        <h2 id="drawer-lock-title" className="text-lg font-semibold text-gray-800 mb-2">
          {t('label.drawer_locked')}
        </h2>
        <p className="text-sm text-gray-600 mb-4">{t('msg.drawer_locked_hint')}</p>
        <form onSubmit={handleSubmit}>
          <label htmlFor="drawer-lock-password" className="block text-sm text-gray-600 mb-1">
            {t('label.password')}
          </label>
          <input
            id="drawer-lock-password"
            ref={inputRef}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            className="w-full border border-input rounded px-2 py-1 text-sm mb-3 disabled:opacity-50"
            placeholder={t('label.password')}
            autoComplete="current-password"
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={error ? 'drawer-lock-error' : undefined}
          />
          {error && (
            <p id="drawer-lock-error" className="text-red-700 text-xs mb-3" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-1 text-sm text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? t('btn.decrypting') : t('btn.unlock')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default DrawerLockScreen;
