// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../src/renderer/hooks/useFocusTrap', () => ({ useFocusTrap: () => {} }));
vi.mock('../src/renderer/hooks/useModalKeyboard', () => ({ useModalKeyboard: () => {} }));

import VaultModal from '../src/renderer/components/VaultModal';
import { t } from '../src/i18n';

describe('VaultModal (P2.2)', () => {
  const onExport = vi.fn();
  const onImport = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    onExport.mockClear();
    onImport.mockClear();
    onClose.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('is a labelled, described dialog focused on Close', () => {
    render(<VaultModal busy={null} onExport={onExport} onImport={onImport} onClose={onClose} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('vault-modal-title');
    expect(dialog.getAttribute('aria-describedby')).toBe('vault-modal-desc');
    expect(screen.getByText(t('vault.description'))).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('btn.close') }));
  });

  it('calls the export and import actions from their buttons', () => {
    render(<VaultModal busy={null} onExport={onExport} onImport={onImport} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: t('btn.export_vault') }));
    fireEvent.click(screen.getByRole('button', { name: t('btn.import_vault') }));

    expect(onExport).toHaveBeenCalledOnce();
    expect(onImport).toHaveBeenCalledOnce();
  });

  it('closes from the Close button', () => {
    render(<VaultModal busy={null} onExport={onExport} onImport={onImport} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: t('btn.close') }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('disables every action and ignores Close while busy', () => {
    render(<VaultModal busy="export" onExport={onExport} onImport={onImport} onClose={onClose} />);

    for (const button of screen.getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByRole('button', { name: t('btn.exporting') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('btn.close') }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('moves focus to the dialog itself while busy, so the focus trap still has a target', () => {
    const { rerender } = render(<VaultModal busy={null} onExport={onExport} onImport={onImport} onClose={onClose} />);
    const dialog = screen.getByRole('dialog');

    rerender(<VaultModal busy="import" onExport={onExport} onImport={onImport} onClose={onClose} />);

    expect(document.activeElement).toBe(dialog);
    expect(dialog.getAttribute('tabindex')).toBe('-1');
  });
});
