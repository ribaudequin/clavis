import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useModalKeyboard } from '../hooks/useModalKeyboard';
import { t, tError, tPlural } from '../../i18n';
import { toast } from 'react-hot-toast';
import { ErrorCode, type Result, type Settings, type SettingsLocale } from '../../shared/types';
import { isNewerVersion } from '../utils/semver';
import {
  applySettings,
  getSettingsSnapshot,
  loadInitialSettings,
  subscribeSettings,
} from '../utils/settingsStore';
import AboutCredits, { type UpdateCheckState } from './AboutCredits';

type VaultBusy = 'export' | 'import' | null;

interface SettingsModalProps {
  busy: VaultBusy;
  onExport: () => void;
  onImport: () => void;
  onClose: () => void;
}

interface UpdateAPI {
  electronAPI?: {
    checkUpdate?: () => Promise<Result<{ tag_name?: string } | null>>;
    getAppVersion?: () => Promise<Result<string>>;
    setSettings?: (patch: Partial<Settings>) => Promise<Result<{ settings: Settings; resolvedLocale: 'en' | 'pt-PT' }>>;
  };
}

const FALLBACK_SETTINGS: Settings = { locale: 'system', idleLockMinutes: 5 };
const IDLE_CHOICES: readonly Settings['idleLockMinutes'][] = [1, 5, 15, 'never'];

// Settings — the one modal behind the header gear. Sections: General (language, idle
// lock), Backup (whole-vault export/import, formerly a modal of its own) and About &
// credits (formerly a modal of its own, with an explicit Check for updates button).
//
// DESIGN.md modal contract: role=dialog, aria-modal, labelled + described, focus trap,
// ESC, initial focus on Close (the safe action), focus returns to the gear on close.
// While a vault export/import is in flight (`busy`) the vault actions, selects and Close
// are disabled, ESC and backdrop/Close are ignored, and focus moves to the dialog
// container — the same guard the old backup modal had.
function SettingsModal({ busy, onExport, onImport, onClose }: SettingsModalProps): React.JSX.Element {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const snapshot = useSyncExternalStore(subscribeSettings, getSettingsSnapshot, getSettingsSnapshot);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<UpdateCheckState>('idle');
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const updateAttempt = useRef(0);

  const settings = snapshot?.settings ?? FALLBACK_SETTINGS;

  // The store is normally loaded by the bootstrap; a direct mount (unit tests, a future
  // second entry point) loads it here so the selects never show stale defaults.
  useEffect(() => {
    if (snapshot === null) void loadInitialSettings();
  }, [snapshot]);

  // Read the installed version on open. Local IPC only — no network.
  useEffect(() => {
    let cancelled = false;
    const api = (window as UpdateAPI).electronAPI;
    async function loadVersion(): Promise<void> {
      try {
        const current = await api?.getAppVersion?.();
        if (cancelled) return;
        if (current?.ok) {
          const version = String(current.data || '').replace(/^v/, '');
          if (version) setAppVersion(version);
        }
      } catch {
        // The name stays; the version line is optional (same as before).
      }
    }
    void loadVersion();
    return () => {
      cancelled = true;
    };
  }, []);

  // The GitHub request runs only on this click — never on open (SECURITY.md).
  async function handleCheckUpdate(): Promise<void> {
    const api = (window as UpdateAPI).electronAPI;
    const attempt = ++updateAttempt.current;
    setUpdateState('checking');
    setNewVersion(null);
    try {
      const [update, current] = await Promise.all([
        api?.checkUpdate?.(),
        api?.getAppVersion?.(),
      ]);
      if (attempt !== updateAttempt.current) return;
      const version = current?.ok ? String(current.data || '').replace(/^v/, '') : appVersion ?? '';
      if (version) setAppVersion(version);
      if (!update || !update.ok) {
        setUpdateState('failed');
        return;
      }
      const tag = (update.data?.tag_name || '').replace(/^v/, '');
      if (tag && version && isNewerVersion(tag, version)) {
        setNewVersion(update.data?.tag_name || tag);
        setUpdateState('available');
      } else {
        setNewVersion(null);
        setUpdateState('up-to-date');
      }
    } catch {
      if (attempt !== updateAttempt.current) return;
      setUpdateState('failed');
    }
  }

  async function applyPatch(patch: Partial<Settings>): Promise<void> {
    if (busy !== null) return;
    const api = (window as UpdateAPI).electronAPI;
    try {
      const result = await api?.setSettings?.(patch);
      if (!result) return;
      if (!result.ok) {
        // Keep the old value selected; the user is told why.
        toast.error(tError(result.error));
        return;
      }
      applySettings(result.data);
    } catch {
      toast.error(tError({ code: ErrorCode.WRITE_FAILED, message: 'Failed to save settings' }));
    }
  }

  function handleClose(): void {
    if (busy !== null) return;
    onClose();
  }

  useFocusTrap(modalRef, { isActive: true });
  useModalKeyboard(modalRef, { onEscape: handleClose });

  // Initial focus on Close; return focus to whatever opened the dialog (the gear) on
  // unmount. With focus trap and ESC listening on `document`, both work from anywhere.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    window.focus();
    return () => {
      previous?.focus();
    };
  }, []);

  // While a vault action is in flight every button is disabled, so focus moves to the
  // dialog container to stay inside; when it ends, focus goes back to Close.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (busy !== null) {
      wasBusy.current = true;
      modalRef.current?.focus();
    } else if (wasBusy.current) {
      wasBusy.current = false;
      closeRef.current?.focus();
    }
  }, [busy]);

  function handleBackdropClick(e: React.MouseEvent<HTMLDivElement>): void {
    if (e.target === e.currentTarget) handleClose();
  }

  function idleLabel(value: Settings['idleLockMinutes']): string {
    if (value === 'never') return t('settings.idle_never');
    return tPlural(value, 'settings.minute_one', 'settings.minute_other', { n: String(value) });
  }

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 outline-none"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      aria-describedby="settings-desc"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 max-h-[85vh] overflow-y-auto overscroll-contain outline-none">
        <div className="relative p-6 pb-2">
          <div className="flex items-start gap-3 mb-2">
            <h2 id="settings-title" className="text-xl font-bold text-gray-900 text-pretty leading-tight">
              {t('settings.title')}
            </h2>
          </div>
          <p id="settings-desc" className="text-sm text-gray-600 mb-3">
            {t('settings.description')}
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={handleClose}
            disabled={busy !== null}
            className="absolute top-4 right-4 p-2 text-gray-500 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
            aria-label={t('btn.close')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className="px-6 pb-2 space-y-5">
          <section aria-labelledby="settings-general-heading">
            <h3 id="settings-general-heading" className="text-sm font-semibold text-gray-800 uppercase tracking-wide mb-3">
              {t('settings.general')}
            </h3>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="settings-language" className="text-sm text-gray-700">
                  {t('settings.language')}
                </label>
                <select
                  id="settings-language"
                  value={settings.locale}
                  disabled={busy !== null}
                  onChange={(e) => void applyPatch({ locale: e.target.value as SettingsLocale })}
                  className="px-3 py-2 text-sm border border-gray-300 rounded bg-white text-gray-800 disabled:opacity-50"
                >
                  <option value="system">{t('settings.language_system')}</option>
                  <option value="en">English</option>
                  <option value="pt-PT">Português</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="settings-idle" className="text-sm text-gray-700">
                  {t('settings.idle_lock')}
                </label>
                <select
                  id="settings-idle"
                  value={String(settings.idleLockMinutes)}
                  disabled={busy !== null}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const value = (raw === 'never' ? 'never' : Number(raw)) as Settings['idleLockMinutes'];
                    void applyPatch({ idleLockMinutes: value });
                  }}
                  className="px-3 py-2 text-sm border border-gray-300 rounded bg-white text-gray-800 disabled:opacity-50"
                >
                  {IDLE_CHOICES.map((choice) => (
                    <option key={String(choice)} value={String(choice)}>
                      {idleLabel(choice)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section aria-labelledby="settings-backup-heading" className="border-t border-gray-100 pt-4">
            <h3 id="settings-backup-heading" className="text-sm font-semibold text-gray-800 uppercase tracking-wide mb-2">
              {t('label.vault')}
            </h3>
            <p className="text-sm text-gray-600 mb-3">{t('vault.description')}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onExport}
                disabled={busy !== null}
                className="flex-1 px-3 py-2 text-sm text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {busy === 'export' ? t('btn.exporting') : t('btn.export_vault')}
              </button>
              <button
                type="button"
                onClick={onImport}
                disabled={busy !== null}
                className="flex-1 px-3 py-2 text-sm text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
              >
                {busy === 'import' ? t('btn.importing') : t('btn.import_vault')}
              </button>
            </div>
          </section>

          <section aria-labelledby="settings-about-heading" className="border-t border-gray-100 pt-4">
            <h3 id="settings-about-heading" className="text-sm font-semibold text-gray-800 uppercase tracking-wide mb-3">
              {t('label.credits_title')}
            </h3>
            <AboutCredits
              appVersion={appVersion}
              updateState={updateState}
              newVersion={newVersion}
              onCheckUpdate={() => void handleCheckUpdate()}
            />
          </section>
        </div>

        <div className="px-6 pb-6 pt-2 flex justify-end">
          <button
            type="button"
            onClick={handleClose}
            disabled={busy !== null}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white transition-colors disabled:opacity-50"
          >
            {t('btn.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
