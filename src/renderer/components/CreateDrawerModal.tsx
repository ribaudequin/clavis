import React, { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useModalKeyboard } from '../hooks/useModalKeyboard';
import { EyeOpenIcon, EyeClosedIcon } from '../components/EyeIcons';
import { t, tError } from '../../i18n';
import { toast } from 'react-hot-toast';
import { isPasswordCompliant, validateVaultPassword } from '../../shared/password-policy';
import PasswordStrengthMeter from './PasswordStrengthMeter';
import { generateSecret, type GeneratedSecretKind } from '../utils/generator';

interface CreateDrawerModalProps {
  onClose: () => void;
  onCreated: () => void;
  existingTitles?: string[];
}

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase();
}

function findDuplicateTitle(title: string, existingTitles?: string[]): string | null {
  if (!existingTitles) return null;
  const target = normalizeTitle(title);
  if (target === '') return null;
  return existingTitles.find((candidate) => normalizeTitle(candidate) === target) ?? null;
}

function CreateDrawerModal({ onClose, onCreated, existingTitles }: CreateDrawerModalProps): React.JSX.Element {
  const [title, setTitle] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [duplicateTitle, setDuplicateTitle] = useState<string | null>(null);
  // P2.4 — When the user has already typed a password, generating a new one waits
  // for an inline confirmation instead of silently discarding their input.
  const [pendingReplace, setPendingReplace] = useState<GeneratedSecretKind | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const changeTitleRef = useRef<HTMLButtonElement>(null);
  const cancelReplaceRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useFocusTrap(modalRef, { isActive: true });
  useModalKeyboard(modalRef, { onEscape: onClose });

  useEffect(() => {
    titleRef.current?.focus();
    window.focus();
  }, []);

  useEffect(() => {
    if (duplicateTitle !== null) {
      changeTitleRef.current?.focus();
    }
  }, [duplicateTitle]);

  // The replace confirmation focuses Cancel first — the safe action for a stray Enter.
  useEffect(() => {
    if (pendingReplace !== null) {
      cancelReplaceRef.current?.focus();
    }
  }, [pendingReplace]);

  function applyGenerated(kind: GeneratedSecretKind): void {
    let generated: string;
    try {
      generated = generateSecret(kind);
    } catch {
      toast.error(t('msg.generate_failed'));
      return;
    }
    setPassword(generated);
    setConfirmPassword(generated);
    setPendingReplace(null);
  }

  function handleGenerate(kind: GeneratedSecretKind): void {
    if (isLoading) return;
    if (password !== '') {
      setPendingReplace(kind);
      return;
    }
    applyGenerated(kind);
  }

  async function handleCopyPassword(): Promise<void> {
    if (password === '') return;
    try {
      const result = await window.electronAPI.copySecret(password);
      if (!result.ok) {
        toast.error(t('msg.copy_failed'));
        return;
      }
      toast.success(t('msg.secret_copied'));
    } catch {
      toast.error(t('msg.copy_failed'));
    }
  }

  async function createDrawer(): Promise<void> {
    setIsLoading(true);
    try {
      const result = await window.electronAPI.createDrawer(title, password);
      if (!result.ok) {
        toast.error(tError(result.error));
        return;
      }
      toast.success(t('msg.drawer_created'));
      onCreated();
    } catch {
      toast.error(t('msg.error_create'));
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSubmit(e?: React.FormEvent): Promise<void> {
    if (e) e.preventDefault();
    if (title.trim() === '') {
      toast.error(t('msg.title_empty'));
      return;
    }
    if (password !== confirmPassword) {
      toast.error(t('msg.password_mismatch'));
      return;
    }
    // The gate is the shared predicate, not a second copy of the rule. The inline
    // check it replaced had its own regexes and its own length, and it refused the
    // long passphrases the main process accepts — the user was told "too short" for
    // a 27-character passphrase. One module, one rule, two processes.
    if (!isPasswordCompliant(password)) {
      const reason = validateVaultPassword(password).reason;
      const isCommon = reason === 'common' || reason === 'repeated';
      toast.error(t(isCommon ? 'msg.password_too_common' : 'msg.password_too_short'));
      return;
    }
    const duplicate = findDuplicateTitle(title, existingTitles);
    if (duplicate !== null) {
      setDuplicateTitle(duplicate);
      return;
    }
    await createDrawer();
  }

  async function handleCreateAnyway(): Promise<void> {
    await createDrawer();
  }

  function handleChangeTitle(): void {
    setDuplicateTitle(null);
    titleRef.current?.focus();
  }

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-drawer-title"
    >
      <div className="bg-white rounded-lg p-6 w-80">
        <h2 id="create-drawer-title" className="text-lg font-semibold mb-4">
          {t('label.new_drawer')}
        </h2>
        {duplicateTitle === null ? (
          <form onSubmit={handleSubmit}>
          <div className="space-y-3">
            <div>
              <label htmlFor="drawer-title" className="block text-sm text-gray-600 mb-1">
                {t('label.title')}
              </label>
              <input
                id="drawer-title"
                ref={titleRef}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLoading}
                className="w-full border border-input rounded px-2 py-1 text-sm disabled:opacity-50"
                placeholder={t('label.title')}
              />
            </div>
            <div>
              <label htmlFor="drawer-password" className="block text-sm text-gray-600 mb-1">
                {t('label.password')}
              </label>
              <div className="relative">
                <input
                  id="drawer-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPendingReplace(null);
                  }}
                  disabled={isLoading}
                  className="w-full border border-input rounded px-2 py-1 text-sm pr-8 disabled:opacity-50"
                  placeholder={t('label.password')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:opacity-50"
                  aria-label={showPassword ? t('label.hide_password') : t('label.show_password')}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => handleGenerate('password')}
                  disabled={isLoading}
                  className="px-2 py-1 text-xs text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
                >
                  {t('btn.generate_password')}
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerate('numeric-code')}
                  disabled={isLoading}
                  className="px-2 py-1 text-xs text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
                >
                  {t('btn.generate_code')}
                </button>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  disabled={isLoading || password === ''}
                  className="px-2 py-1 text-xs text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
                  aria-label={t('label.copy_password')}
                >
                  {t('btn.copy_secret')}
                </button>
              </div>
              {pendingReplace !== null && (
                <div role="alert" className="mt-2 bg-yellow-50 border border-yellow-700 rounded p-2">
                  <p className="text-xs text-yellow-800">{t('msg.replace_password_confirm')}</p>
                  <div className="flex justify-end gap-2 mt-2">
                    <button
                      ref={cancelReplaceRef}
                      type="button"
                      onClick={() => setPendingReplace(null)}
                      disabled={isLoading}
                      className="px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 rounded disabled:opacity-50"
                    >
                      {t('btn.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => applyGenerated(pendingReplace)}
                      disabled={isLoading}
                      className="px-2 py-1 text-xs text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
                    >
                      {t('btn.replace')}
                    </button>
                  </div>
                </div>
              )}
              <PasswordStrengthMeter password={password} />
            </div>
            <div>
              <label htmlFor="drawer-confirm-password" className="block text-sm text-gray-600 mb-1">
                {t('label.confirm_password')}
              </label>
              <div className="relative">
                <input
                  id="drawer-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full border border-input rounded px-2 py-1 text-sm pr-8 disabled:opacity-50"
                  placeholder={t('label.confirm_password')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:opacity-50"
                  aria-label={showConfirmPassword ? t('label.hide_password') : t('label.show_password')}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </button>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded disabled:opacity-50"
            >
              {t('btn.cancel')}
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-3 py-1 text-sm text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {isLoading ? t('btn.creating') : t('btn.ok')}
            </button>
          </div>
        </form>
        ) : (
          <div className="space-y-3">
            <div role="alert" className="bg-yellow-50 border border-yellow-700 rounded p-3">
              <p className="text-sm text-yellow-800">{t('msg.title_duplicate')}</p>
              <p className="text-sm text-yellow-800 font-medium mt-1 break-words">{duplicateTitle}</p>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                ref={changeTitleRef}
                type="button"
                onClick={handleChangeTitle}
                disabled={isLoading}
                className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded disabled:opacity-50"
              >
                {t('btn.change_title')}
              </button>
              <button
                type="button"
                onClick={handleCreateAnyway}
                disabled={isLoading}
                className="px-3 py-1 text-sm text-white bg-yellow-700 rounded hover:bg-yellow-800 disabled:opacity-50"
              >
                {isLoading ? t('btn.creating') : t('btn.create_anyway')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CreateDrawerModal;
