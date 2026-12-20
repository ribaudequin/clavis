import React, { useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useModalKeyboard } from '../hooks/useModalKeyboard';
import { t } from '../../i18n';

interface VaultModalProps {
  busy: 'export' | 'import' | null;
  onExport: () => void;
  onImport: () => void;
  onClose: () => void;
}

// P2.2 — Whole-vault backup. Follows the DESIGN.md modal contract: role="dialog",
// aria-modal, aria-labelledby, aria-describedby for the body copy, useFocusTrap,
// useModalKeyboard for ESC, focus on the safe action (Close) on open, and ESC goes
// to the same Close path. While an export or import is in flight the buttons are
// disabled and ESC is ignored, so the user cannot dismiss a pending dialog action.
function VaultModal({ busy, onExport, onImport, onClose }: VaultModalProps): React.JSX.Element {
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  function handleClose(): void {
    if (busy !== null) return;
    onClose();
  }

  useFocusTrap(modalRef, { isActive: true });
  useModalKeyboard(modalRef, { onEscape: handleClose });

  // On open, focus goes to the safe action (Close). While busy every button is
  // disabled, so focus moves to the dialog container itself to keep it inside.
  useEffect(() => {
    if (busy !== null) {
      modalRef.current?.focus();
      return;
    }
    closeRef.current?.focus();
    window.focus();
  }, [busy]);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-modal-title"
      aria-describedby="vault-modal-desc"
    >
      <div className="bg-white rounded-lg p-6 w-80">
        <h2 id="vault-modal-title" className="text-lg font-semibold mb-3">
          {t('label.vault')}
        </h2>
        <p id="vault-modal-desc" className="text-sm text-gray-600 mb-4">
          {t('vault.description')}
        </p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onExport}
            disabled={busy !== null}
            className="px-3 py-1 text-sm text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
          >
            {busy === 'export' ? t('btn.exporting') : t('btn.export_vault')}
          </button>
          <button
            type="button"
            onClick={onImport}
            disabled={busy !== null}
            className="px-3 py-1 text-sm text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
          >
            {busy === 'import' ? t('btn.importing') : t('btn.import_vault')}
          </button>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button
            ref={closeRef}
            type="button"
            onClick={handleClose}
            disabled={busy !== null}
            className="px-3 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded disabled:opacity-50"
          >
            {t('btn.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default VaultModal;
