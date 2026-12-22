// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('react-hot-toast');
import { toast } from 'react-hot-toast';
import HomeScreen from '../src/renderer/pages/HomeScreen';
import { DrawerListItem, DownloadResult, EncryptedDrawer, Result } from '../src/shared/types';
import { t } from '../src/i18n';

let mockDrawers: DrawerListItem[];

function buildStub(): Window['electronAPI'] {
  return {
    listDrawers: async (): Promise<Result<DrawerListItem[]>> => ({ ok: true, data: mockDrawers }),
    createDrawer: async (): Promise<Result<EncryptedDrawer>> => ({
      ok: true,
      data: {
        id: 'x',
        title: '',
        iconData: '',
        createdAt: 0,
        updatedAt: 0,
        encryptedData: '',
        salt: '',
        iv: '',
        authTag: '',
        keyDerivation: { algorithm: 'argon2id', iterations: 3, memory: 65536, parallelism: 1 },
      },
    }),
    unlockDrawer: async () => ({ ok: true, data: null }),
    getUnlockDelay: async (): Promise<Result<number>> => ({ ok: true, data: 0 }),
    saveDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    changeDrawerPassword: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    deleteDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    exportDrawer: async (): Promise<Result<{ token: string; content: string }>> => ({ ok: true, data: { token: 'drawer-token', content: '' } }),
    importDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    openFile: async () => ({ ok: true, data: null }),
    restartApp: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    getAppVersion: async (): Promise<Result<string>> => ({ ok: true, data: '0.0.0-test' }),
    checkUpdate: async (): Promise<Result<{ tag_name?: string } | null>> => ({ ok: true, data: null }),
    copySecret: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    exportVault: async (): Promise<Result<{ token: string; content: string }>> => ({ ok: true, data: { token: 'vault-token', content: '{}' } }),
    openVaultFile: async (): Promise<Result<{ token: string; fileName: string } | null>> => ({ ok: true, data: null }),
    importVault: async (): Promise<Result<{ imported: number; skipped: number }>> => ({ ok: true, data: { imported: 0, skipped: 0 } }),
    onExportDownloadDone: () => () => {},
    onLockRequest: () => () => {},
    reportActivity: async () => ({ ok: true, data: undefined }),
    getSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: 'en' } }),
    setSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: 'en' } }),
    onSettingsChanged: () => () => {},
  };
}

let downloadListener: ((result: DownloadResult) => void) | null = null;
let clickedDownloads: string[] = [];
let revokedUrls: string[] = [];

beforeEach(() => {
  mockDrawers = [];
  downloadListener = null;
  clickedDownloads = [];
  revokedUrls = [];
  window.electronAPI = {
    ...buildStub(),
    onExportDownloadDone: (listener: (result: DownloadResult) => void) => {
      downloadListener = listener;
      return () => {
        downloadListener = null;
      };
    },
  };
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:vault' });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: (url: string) => revokedUrls.push(url) });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clickedDownloads.push(this.getAttribute('download') ?? '');
  });
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('HomeScreen — vault backup (P2.2)', () => {
  it('opens the backup dialog from the header button', async () => {
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(await screen.findByRole('button', { name: t('btn.export_vault') })).toBeTruthy();
    expect(await screen.findByRole('button', { name: t('btn.import_vault') })).toBeTruthy();
  });

  it('exports the vault as token.clavis-vault and reports the download outcome', async () => {
    const exportVault = vi.fn(async (): Promise<Result<{ token: string; content: string }>> => ({
      ok: true,
      data: { token: 'vault-token', content: '{"format":"clavis-vault"}' },
    }));
    window.electronAPI = { ...window.electronAPI, exportVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.export_vault') }));

    await waitFor(() => expect(clickedDownloads).toEqual(['vault-token.clavis-vault']));
    expect(exportVault).toHaveBeenCalledOnce();

    downloadListener?.({ fileName: 'vault-token.clavis-vault', token: 'vault-token', outcome: 'completed' });
    expect(revokedUrls).toEqual(['blob:vault']);
    expect(toast.success).toHaveBeenCalledWith(t('msg.vault_exported'));
  });

  it('imports a vault, shows imported and skipped counts, and reloads the list', async () => {
    const listDrawers = vi.fn(async (): Promise<Result<DrawerListItem[]>> => ({ ok: true, data: mockDrawers }));
    const openVaultFile = vi.fn(async (): Promise<Result<{ token: string; fileName: string } | null>> => ({
      ok: true,
      data: { token: 'import-token', fileName: 'backup.clavis-vault' },
    }));
    const importVault = vi.fn(async (): Promise<Result<{ imported: number; skipped: number }>> => ({
      ok: true,
      data: { imported: 2, skipped: 1 },
    }));
    window.electronAPI = { ...window.electronAPI, listDrawers, openVaultFile, importVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');
    expect(listDrawers).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.import_vault') }));

    await waitFor(() => expect(importVault).toHaveBeenCalledWith('import-token'));
    expect(toast.success).toHaveBeenCalledWith(t('msg.vault_imported', { imported: '2', skipped: '1' }));
    await waitFor(() => expect(listDrawers).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does nothing when the user cancels the vault file dialog', async () => {
    const importVault = vi.fn(async (): Promise<Result<{ imported: number; skipped: number }>> => ({
      ok: true,
      data: { imported: 0, skipped: 0 },
    }));
    window.electronAPI = { ...window.electronAPI, importVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.import_vault') }));

    await waitFor(() => expect(importVault).not.toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('reports an import failure with the translated error', async () => {
    const openVaultFile = vi.fn(async (): Promise<Result<{ token: string; fileName: string } | null>> => ({
      ok: true,
      data: { token: 'import-token', fileName: 'bad.clavis-vault' },
    }));
    const importVault = vi.fn(async (): Promise<Result<{ imported: number; skipped: number }>> => ({
      ok: false,
      error: { code: 'VAULT_INVALID' as never, message: 'Vault file is not a valid Clavis vault' },
    }));
    window.electronAPI = { ...window.electronAPI, openVaultFile, importVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.import_vault') }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t('error.vault_invalid')));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('reports a partial import with the count written so far and reloads the list', async () => {
    const listDrawers = vi.fn(async (): Promise<Result<DrawerListItem[]>> => ({ ok: true, data: mockDrawers }));
    const openVaultFile = vi.fn(async (): Promise<Result<{ token: string; fileName: string } | null>> => ({
      ok: true,
      data: { token: 'import-token', fileName: 'backup.clavis-vault' },
    }));
    const importVault = vi.fn(async (): Promise<Result<{ imported: number; skipped: number }>> => ({
      ok: false,
      error: { code: 'WRITE_FAILED' as never, message: 'Failed to write vault drawers', details: { imported: 3 } },
    }));
    window.electronAPI = { ...window.electronAPI, listDrawers, openVaultFile, importVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.import_vault') }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t('msg.vault_import_partial', { imported: '3' })));
    await waitFor(() => expect(listDrawers).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('names the drawer that blocks a vault export', async () => {
    const exportVault = vi.fn(async (): Promise<Result<{ token: string; content: string }>> => ({
      ok: false,
      error: { code: 'VAULT_BAD_DRAWER' as never, message: 'Drawer "Banco" could not be included in the vault', details: { title: 'Banco' } },
    }));
    window.electronAPI = { ...window.electronAPI, exportVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    fireEvent.click(await screen.findByRole('button', { name: t('btn.export_vault') }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t('error.vault_bad_drawer', { title: 'Banco' })));
    expect(clickedDownloads).toEqual([]);
  });

  it('starts only one vault export when Export is clicked twice before the IPC call resolves', async () => {
    let resolveExport: (value: Result<{ token: string; content: string }>) => void = () => {};
    const exportVault = vi.fn(
      () =>
        new Promise<Result<{ token: string; content: string }>>((resolve) => {
          resolveExport = resolve;
        })
    );
    window.electronAPI = { ...window.electronAPI, exportVault };
    render(<HomeScreen />);
    await screen.findByText('No drawers created.');

    fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
    const exportButton = await screen.findByRole('button', { name: t('btn.export_vault') });
    fireEvent.click(exportButton);
    fireEvent.click(exportButton);

    expect(exportVault).toHaveBeenCalledOnce();
    resolveExport({ ok: true, data: { token: 'vault-token', content: '{}' } });
    await waitFor(() => expect(clickedDownloads).toEqual(['vault-token.clavis-vault']));
  });

  it('reports an export that never finishes after the fallback delay', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<HomeScreen />);
      await screen.findByText('No drawers created.');

      fireEvent.click(screen.getByRole('button', { name: t('label.settings') }));
      fireEvent.click(await screen.findByRole('button', { name: t('btn.export_vault') }));
      await waitFor(() => expect(clickedDownloads).toEqual(['vault-token.clavis-vault']));

      vi.advanceTimersByTime(30_000);

      expect(toast.error).toHaveBeenCalledWith(t('msg.vault_export_failed'));
      expect(revokedUrls).toEqual(['blob:vault']);
    } finally {
      vi.useRealTimers();
    }
  });
});
