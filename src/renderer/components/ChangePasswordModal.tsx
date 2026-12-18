import React, { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useModalKeyboard } from '../hooks/useModalKeyboard';
import { EyeOpenIcon, EyeClosedIcon } from './EyeIcons';
import { t, tError } from '../../i18n';
import { toast } from 'react-hot-toast';
import { Result } from '../../shared/types';
import { isPasswordCompliant, scorePasswordStrength, validateVaultPassword } from '../../shared/password-policy';

interface ChangePasswordModalProps {
  drawerId: string;
  onChangePassword: (id: string, currentPassword: string, newPassword: string) => Promise<Result<void>>;
  onChanged: (newPassword: string) => void;
  onClose: () => void;
}

const STRENGTH_COLORS: Readonly<Record<number, string | undefined>> = {
  0: 'var(--border-default)',
  1: 'var(--strength-weak)',
  2: 'var(--strength-fair)',
  3: 'var(--strength-good)',
  4: 'var(--strength-strong)',
  5: 'var(--strength-excellent)',
};

const STRENGTH_LABEL_KEYS: Readonly<Record<number, string | undefined>> = {
  1: 'label.strength_too_short',
  2: 'label.strength_too_simple',
  3: 'label.strength_good',
  4: 'label.strength_strong',
  5: 'label.strength_excellent',
};

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  const score = scorePasswordStrength(pw);
  const color = STRENGTH_COLORS[score] ?? 'var(--border-default)';
  if (score === 0) return { score, label: '', color };
  const labelKey = STRENGTH_LABEL_KEYS[score];
  return { score, label: labelKey === undefined ? '' : t(labelKey), color };
}

function ChangePasswordModal({ drawerId, onChangePassword, onChanged, onClose }: ChangePasswordModalProps): React.JSX.Element {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const attemptedRef = useRef(false);
  // A dismissed modal discards an in-flight result: the request cannot be aborted
  // (the rate limiter can delay it for up to 30 s), so the answer is ignored instead.
  const activeRef = useRef(true);

  useFocusTrap(modalRef, { isActive: true });

  useEffect(() => () => { activeRef.current = false; }, []);

  function handleCancel(): void {
    activeRef.current = false;
    onClose();
  }

  useModalKeyboard(modalRef, { onEscape: handleCancel });

  useEffect(() => {
    currentRef.current?.focus();
    window.focus();
  }, []);

  // DESIGN.md modal contract: while a request is in flight the inputs are disabled,
  // so focus moves to Cancel (the escape route) and returns to the first field when
  // the attempt ends — in effects, because the inputs cannot take focus while disabled.
  useEffect(() => {
    if (!isLoading) return;
    cancelRef.current?.focus();
  }, [isLoading]);

  useEffect(() => {
    if (isLoading || !attemptedRef.current) return;
    currentRef.current?.focus();
  }, [isLoading]);

  async function handleSubmit(e?: React.FormEvent): Promise<void> {
    if (e) e.preventDefault();
    if (isLoading) return;
    if (currentPassword === '') {
      toast.error(t('msg.current_password_required'));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('msg.password_mismatch'));
      return;
    }
    if (newPassword === currentPassword) {
      toast.error(t('error.password_unchanged'));
      return;
    }
    if (!isPasswordCompliant(newPassword)) {
      const reason = validateVaultPassword(newPassword).reason;
      const isCommon = reason === 'common' || reason === 'repeated';
      toast.error(t(isCommon ? 'msg.password_too_common' : 'msg.password_too_short'));
      return;
    }
    attemptedRef.current = true;
    setIsLoading(true);
    try {
      const result = await onChangePassword(drawerId, currentPassword, newPassword);
      if (!activeRef.current) return;
      if (!result.ok) {
        toast.error(tError(result.error));
        return;
      }
      toast.success(t('msg.password_changed'));
      onChanged(newPassword);
      activeRef.current = false;
      onClose();
    } catch {
      if (activeRef.current) toast.error(t('msg.error_change_password'));
    } finally {
      if (activeRef.current) setIsLoading(false);
    }
  }

  const strength = getPasswordStrength(newPassword);

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
    >
      <div className="bg-white rounded-lg p-6 w-80">
        <h2 id="change-password-title" className="text-lg font-semibold mb-4">
          {t('label.change_password')}
        </h2>
        <form onSubmit={handleSubmit}>
          <div className="space-y-3">
            <div>
              <label htmlFor="current-password" className="block text-sm text-gray-600 mb-1">
                {t('label.current_password')}
              </label>
              <div className="relative">
                <input
                  id="current-password"
                  ref={currentRef}
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full border border-input rounded px-2 py-1 text-sm pr-8 disabled:opacity-50"
                  placeholder={t('label.current_password')}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(!showCurrent)}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:opacity-50"
                  aria-label={showCurrent ? t('label.hide_password') : t('label.show_password')}
                  aria-pressed={showCurrent}
                >
                  {showCurrent ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="new-password" className="block text-sm text-gray-600 mb-1">
                {t('label.new_password')}
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full border border-input rounded px-2 py-1 text-sm pr-8 disabled:opacity-50"
                  placeholder={t('label.new_password')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:opacity-50"
                  aria-label={showNew ? t('label.hide_password') : t('label.show_password')}
                  aria-pressed={showNew}
                >
                  {showNew ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </button>
              </div>
              {strength.score > 0 && (
                <div className="mt-2" aria-live="polite">
                  <div className="flex gap-1 mb-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded"
                        style={{
                          height: '6px',
                          backgroundColor: i < Math.min(strength.score, 5) ? strength.color : 'var(--border-default)',
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">{strength.label}</p>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="block text-sm text-gray-600 mb-1">
                {t('label.confirm_password')}
              </label>
              <div className="relative">
                <input
                  id="confirm-new-password"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  className="w-full border border-input rounded px-2 py-1 text-sm pr-8 disabled:opacity-50"
                  placeholder={t('label.confirm_password')}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:opacity-50"
                  aria-label={showConfirm ? t('label.hide_password') : t('label.show_password')}
                  aria-pressed={showConfirm}
                >
                  {showConfirm ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </button>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button
              type="button"
              ref={cancelRef}
              onClick={handleCancel}
              className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded"
            >
              {t('btn.cancel')}
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-3 py-1 text-sm text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
            >
              {isLoading ? t('btn.changing_password') : t('btn.change_password')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ChangePasswordModal;
