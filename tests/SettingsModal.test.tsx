// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import * as fs from 'fs';
import * as path from 'path';

vi.mock('../src/renderer/hooks/useFocusTrap', () => ({ useFocusTrap: () => {} }));
vi.mock('../src/renderer/hooks/useModalKeyboard', () => ({ useModalKeyboard: () => {} }));
import SettingsModal from '../src/renderer/components/SettingsModal';
import { toast } from 'react-hot-toast';
import { __resetSettingsStoreForTests } from '../src/renderer/utils/settingsStore';
import { setActiveLocale, t } from '../src/i18n';
import { resolveLocale } from '../src/shared/locale';
import { DrawerListItem, ElectronAPI, EncryptedDrawer, Result, ErrorCode } from '../src/shared/types';

const UPDATE_LINK_SELECTOR = 'a[href*="releases/latest"]';
const RELEASES_URL = 'https://github.com/ribaudequin/clavis/releases/latest';
const REPO_URL = 'https://github.com/ribaudequin/clavis';
const LICENSE_URL = 'https://github.com/ribaudequin/clavis/blob/main/LICENSE';
const PATREON_URL = 'https://www.patreon.com/banduastudio';
const CLOSE_BUTTON = /^(close|fechar)$/i;
const CREDITS_TITLE = /créditos|credits/i;
const APP_NAME = 'clavis';
const ETH = '0x466f0c3ee495a3dc851fafa5c4720ab2fdcd4af4';
const SOL = 'Hnw5z47sk1hS6FsnCLfgX8pZhDryQVnZpzWJjSSRV5Nf';
const ORIGINAL_LANGUAGE = window.navigator.language;
/** Every notation of the two fills the brand assets bake, `hex` and `rgb()` alike. */
const WHITE_FILLS = ['#fff', '#ffffff', 'white', 'rgb(255, 255, 255)', 'rgb(255,255,255)'];
const BLACK_FILLS = ['#000', '#000000', 'black', 'rgb(0, 0, 0)', 'rgb(0,0,0)'];

function setLanguage(lang: string): void {
  Object.defineProperty(window.navigator, 'language', { value: lang, configurable: true });
}

function queryUpdateLink(): HTMLAnchorElement | null {
  return document.querySelector<HTMLAnchorElement>(UPDATE_LINK_SELECTOR);
}

/** `REPO_URL` is linked twice — as prose in the About card and as a chip — so the chip is reached
 *  through the row the ETH and SOL chips share. A plain href query would hit the prose link,
 *  which carries no mark at all. */
function queryRepoChip(): HTMLAnchorElement | null {
  const row = document.querySelector('a[href*="etherscan"]')?.parentElement;
  return row?.querySelector<HTMLAnchorElement>(`a[href="${REPO_URL}"]`) ?? null;
}

/** Reads the `d` of the one path in a brand asset on disk. Both GitHub variants ship as a bare
 *  `<svg><path/></svg>`, and the string is taken from the file rather than pasted here so the
 *  assertion compares the rendered glyph against the asset that ships. */
function readIconPathData(file: string): string {
  const match = fs.readFileSync(path.resolve(__dirname, '..', 'icons', 'svg', file), 'utf8').match(/<path[^>]*\sd="([^"]*)"/);
  if (!match) throw new Error(`no <path d> in icons/svg/${file}`);
  return match[1];
}

/** jsdom normalises the baked `#fff`/`#000` to `rgb(…)`, so a fill is compared by value and never
 *  by the notation the asset happens to use. */
function resolveFill(mark: Element | null): string {
  const declared = (mark as SVGElement | null)?.style?.fill ?? '';
  return (declared || mark?.getAttribute('fill') || '').trim().toLowerCase();
}

/** The app name sits in its own <span>, so it matches exactly and never twice. */
function queryNameLine(): HTMLElement | null {
  return screen.queryByText(APP_NAME, { selector: 'span' });
}

/** Matches inside a single <span>, so a parent that repeats the text cannot double-match. */
function querySpan(pattern: RegExp): HTMLElement | null {
  return screen.queryByText(pattern, { selector: 'span' });
}

/** The panel carries two controls with the same Close label — the header `X` and the footer
 *  button — and they are told apart the way the code tells them apart: `closeRef` is on the
 *  header one, which is the only one of the two with an `aria-label`. The copy buttons carry
 *  one too, but not this label. */
function queryHeaderClose(): HTMLButtonElement {
  const labelled = screen
    .getAllByRole<HTMLButtonElement>('button', { name: CLOSE_BUTTON })
    .filter((button) => button.hasAttribute('aria-label'));
  if (labelled.length !== 1) {
    throw new Error(`expected 1 aria-labelled Close button, found ${labelled.length}`);
  }
  return labelled[0];
}

async function findUpdateLink(): Promise<HTMLAnchorElement> {
  return await waitFor(() => {
    const link = queryUpdateLink();
    if (!link) throw new Error('update link not rendered');
    return link;
  });
}

function buildStub(): Window['electronAPI'] {
  return {
    listDrawers: async (): Promise<Result<DrawerListItem[]>> => ({ ok: true, data: [] }),
    createDrawer: async (): Promise<Result<EncryptedDrawer>> => ({ ok: true, data: { id: 'x', title: '', iconData: '', createdAt: 0, updatedAt: 0, encryptedData: '', salt: '', iv: '', authTag: '', keyDerivation: { algorithm: 'argon2id', iterations: 3, memory: 65536, parallelism: 1 } } }),
    unlockDrawer: async (): Promise<Result<{ title: string; content: string; iconData: string } | null>> => ({ ok: true, data: null }),
    getUnlockDelay: async (): Promise<Result<number>> => ({ ok: true, data: 0 }),
    saveDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    changeDrawerPassword: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    deleteDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    exportDrawer: async (): Promise<Result<{ token: string; content: string }>> => ({ ok: true, data: { token: 'test-token', content: '' } }),
    importDrawer: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    openFile: async (): Promise<Result<{ token: string; fileName: string } | null>> => ({ ok: true, data: null }),
    restartApp: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    getAppVersion: async (): Promise<Result<string>> => ({ ok: true, data: '0.0.0-test' }),
    checkUpdate: async (): Promise<Result<{ tag_name?: string } | null>> => ({ ok: true, data: null }),
    copySecret: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    exportVault: async (): Promise<Result<{ token: string; content: string }>> => ({ ok: true, data: { token: 'test-token', content: '' } }),
    openVaultFile: async (): Promise<Result<{ token: string; fileName: string } | null>> => ({ ok: true, data: null }),
    importVault: async (): Promise<Result<{ imported: number; skipped: number }>> => ({ ok: true, data: { imported: 0, skipped: 0 } }),
    // HYG-24 — The export download's outcome. No test here exports anything, so the
    // listener is a no-op that hands back the unsubscribe the renderer calls on unmount.
    onExportDownloadDone: () => () => {},
    onLockRequest: () => () => {},
    reportActivity: async () => ({ ok: true, data: undefined }),
    getSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: resolveLocale(window.navigator.language || 'en') } }),
    setSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: resolveLocale(window.navigator.language || 'en') } }),
    onSettingsChanged: () => () => {},
  };
}

let checkUpdate: Mock<ElectronAPI['checkUpdate']>;
let getAppVersion: Mock<ElectronAPI['getAppVersion']>;

function installStub(tag: string | null, current: string): void {
  checkUpdate = vi.fn(async (): Promise<Result<{ tag_name?: string } | null>> =>
    tag === null ? { ok: true, data: null } : { ok: true, data: { tag_name: tag } }
  );
  getAppVersion = vi.fn(async (): Promise<Result<string>> => ({ ok: true, data: current }));
  window.electronAPI = { ...buildStub(), checkUpdate, getAppVersion };
}

function installCustomStub(check: ElectronAPI['checkUpdate'], version: ElectronAPI['getAppVersion']): void {
  checkUpdate = vi.fn(check);
  getAppVersion = vi.fn(version);
  window.electronAPI = { ...buildStub(), checkUpdate, getAppVersion };
}

/** Drains the microtask queue and one macrotask turn. The version arrives through
 *  Promise.allSettled, which costs an extra tick over a bare await, so a single
 *  Promise.resolve() is no longer enough to know the state has landed. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  });
}

/** Awaits a span instead of assuming how many ticks it took to arrive. */
async function findSpan(pattern: RegExp): Promise<HTMLElement> {
  return await waitFor(() => {
    const found = querySpan(pattern);
    if (!found) throw new Error(`span not rendered for ${pattern}`);
    return found;
  });
}

beforeEach(() => {
  installStub(null, '0.4.3-beta');
});
afterEach(() => {
  cleanup();
  setLanguage(ORIGINAL_LANGUAGE);
  setActiveLocale(null);
  __resetSettingsStoreForTests();
  vi.restoreAllMocks();
});

function renderModal(onClose: () => void = () => {}): ReturnType<typeof render> {
  // Fresh store per render: the modal loads settings once, like a fresh launch.
  __resetSettingsStoreForTests();
  return render(<SettingsModal busy={null} onExport={() => {}} onImport={() => {}} onClose={onClose} />);
}

const CHECK_UPDATES = /check for updates/i;



describe('SettingsModal — update check on click only', () => {
  function clickCheck(): void {
    fireEvent.click(screen.getByRole('button', { name: CHECK_UPDATES }));
  }

  it('does not contact the network when the modal opens; only the button does', async () => {
    installStub('v0.4.4-beta', '0.4.3-beta');
    renderModal();
    await settle();
    expect(checkUpdate).not.toHaveBeenCalled();
    expect(getAppVersion).toHaveBeenCalledTimes(1);

    clickCheck();
    const link = await findUpdateLink();
    expect(checkUpdate).toHaveBeenCalledTimes(1);
    expect(link.textContent).toMatch(/v0\.4\.4-beta/);
  });

  it('shows the "new version available" link when the latest release is newer', async () => {
    installStub('v0.4.4-beta', '0.4.3-beta');
    renderModal();
    await settle();
    clickCheck();

    const link = await findUpdateLink();
    expect(link.textContent).toMatch(/v0\.4\.4-beta/);
    expect(link.getAttribute('href')).toBe(RELEASES_URL);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('says "up to date" and shows no link when the latest release matches', async () => {
    installStub('v0.4.3-beta', '0.4.3-beta');
    renderModal();
    await settle();
    clickCheck();
    await settle();

    expect(screen.getByRole('status').textContent).toMatch(/latest version/i);
    expect(queryUpdateLink()).toBeNull();
  });

  it('treats a null answer as up to date', async () => {
    installStub(null, '0.4.3-beta');
    renderModal();
    await settle();
    clickCheck();
    await settle();

    expect(screen.getByRole('status').textContent).toMatch(/latest version/i);
    expect(queryUpdateLink()).toBeNull();
  });

  it('compares versions after stripping the leading v from both sides', async () => {
    installStub('v0.4.4-beta', 'v0.4.3-beta');
    renderModal();
    await settle();
    clickCheck();

    const link = await findUpdateLink();
    expect(link.textContent).toMatch(/v0\.4\.4-beta/);
  });

  it('does not flag a downgrade or an equal version', async () => {
    installStub('v0.4.2-beta', 'v0.4.3-beta');
    renderModal();
    await settle();
    clickCheck();
    await settle();

    expect(queryUpdateLink()).toBeNull();
  });

  it('swallows a rejected check without crashing or leaking an unhandled rejection', async () => {
    installCustomStub(
      async (): Promise<Result<{ tag_name?: string } | null>> => {
        throw new Error('update endpoint unreachable');
      },
      async (): Promise<Result<string>> => ({ ok: true, data: '0.4.3-beta' })
    );
    const unhandled: unknown[] = [];
    const recordUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', recordUnhandled);
    try {
      renderModal();
      await settle();
      clickCheck();
      await settle();

      expect(screen.getByRole('status').textContent).toMatch(/could not check for a new version/i);
      expect(queryUpdateLink()).toBeNull();
      expect(getAppVersion).toHaveBeenCalledTimes(2);
      expect(await findSpan(/Version 0\.4\.3-beta/)).toBeTruthy();
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', recordUnhandled);
    }
  });

  it('says the check failed when GitHub cannot be reached', async () => {
    installCustomStub(
      async () => ({ ok: false, error: { code: ErrorCode.UPDATE_CHECK_FAILED, message: 'offline' } }),
      async () => ({ ok: true, data: '0.4.3-beta' })
    );
    renderModal();
    await settle();
    clickCheck();
    await settle();

    expect(screen.getByText(/could not check for a new version/i)).toBeTruthy();
    expect(queryUpdateLink()).toBeNull();
    expect(querySpan(/0\.4\.3-beta/)).toBeTruthy();
  });

  it('renders the dialog with its title and close buttons', async () => {
    installStub(null, '0.4.3-beta');
    renderModal();

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('settings-title');
    expect(dialog.getAttribute('aria-describedby')).toBe('settings-desc');
    expect(screen.getByRole('heading', { level: 2, name: /settings|definições/i })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: CLOSE_BUTTON })).toHaveLength(2);
  });

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn();
    renderModal(onClose);
    fireEvent.click(screen.getAllByRole('button', { name: CLOSE_BUTTON })[1]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('translates the update link label per locale and keeps the version in both', async () => {
    installStub('v0.4.4-beta', '0.4.3-beta');

    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /verificar atualizações/i }));
    const ptText = (await findUpdateLink()).textContent ?? '';
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: CHECK_UPDATES }));
    const enText = (await findUpdateLink()).textContent ?? '';

    expect(ptText).toContain('v0.4.4-beta');
    expect(enText).toContain('v0.4.4-beta');
    expect(ptText).not.toBe(enText);
  });
});

describe('SettingsModal — General section', () => {
  function stubWithSettings(onSet?: (patch: unknown) => Promise<Result<{ settings: { locale: 'system' | 'en' | 'pt-PT'; idleLockMinutes: 1 | 5 | 15 | 'never' }; resolvedLocale: 'en' | 'pt-PT' }>>): void {
    const state = { settings: { locale: 'system' as const, idleLockMinutes: 5 as const }, resolvedLocale: 'en' as const };
    window.electronAPI = {
      ...buildStub(),
      getSettings: async () => ({ ok: true as const, data: state }),
      setSettings: onSet ?? (async () => ({ ok: true as const, data: state })),
    };
  }

  it('labels the Language and idle-lock selects and shows the saved values', async () => {
    installStub(null, '0.4.3-beta');
    renderModal();
    await settle();

    const language = screen.getByLabelText(/language|idioma/i) as HTMLSelectElement;
    const idle = screen.getByLabelText(/lock after inactivity|bloquear após inatividade/i) as HTMLSelectElement;
    expect(language.value).toBe('system');
    expect(idle.value).toBe('5');
    expect(Array.from(language.options).map((o) => o.value)).toEqual(['system', 'en', 'pt-PT']);
    expect(Array.from(idle.options).map((o) => o.value)).toEqual(['1', '5', '15', 'never']);
  });

  it('sends the chosen language and applies the resolved locale from main', async () => {
    const setSettings = vi.fn(async () => ({
      ok: true as const,
      data: { settings: { locale: 'pt-PT' as const, idleLockMinutes: 5 as const }, resolvedLocale: 'pt-PT' as const },
    }));
    stubWithSettings(setSettings);
    renderModal();
    await settle();

    fireEvent.change(screen.getByLabelText(/language|idioma/i), { target: { value: 'pt-PT' } });
    await settle();

    expect(setSettings).toHaveBeenCalledWith({ locale: 'pt-PT' });
    await waitFor(() => {
      expect(screen.getByLabelText(/idioma/i)).toBeTruthy();
      expect(document.documentElement.lang === 'pt-PT' || document.documentElement.lang === '').toBe(true);
    });
  });

  it('sends the chosen idle timeout', async () => {
    const setSettings = vi.fn(async () => ({
      ok: true as const,
      data: { settings: { locale: 'system' as const, idleLockMinutes: 'never' as const }, resolvedLocale: 'en' as const },
    }));
    stubWithSettings(setSettings);
    renderModal();
    await settle();

    fireEvent.change(screen.getByLabelText(/lock after inactivity/i), { target: { value: 'never' } });
    await settle();

    expect(setSettings).toHaveBeenCalledWith({ idleLockMinutes: 'never' });
  });

  it('keeps the old value and shows an error toast when saving fails', async () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation((() => '') as never);
    stubWithSettings(async () => ({
      ok: false as const,
      error: { code: ErrorCode.WRITE_FAILED, message: 'Failed to save settings' },
    }));
    renderModal();
    await settle();

    const language = screen.getByLabelText(/language/i) as HTMLSelectElement;
    fireEvent.change(language, { target: { value: 'pt-PT' } });
    await settle();

    expect(language.value).toBe('system');
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('SettingsModal — vault busy guard (moved from VaultModal)', () => {
  function renderBusy(busy: 'export' | 'import' | null, onClose = vi.fn(), onExport = vi.fn(), onImport = vi.fn()): void {
    render(<SettingsModal busy={busy} onExport={onExport} onImport={onImport} onClose={onClose} />);
  }

  it('calls the export and import actions from their buttons', async () => {
    const onExport = vi.fn();
    const onImport = vi.fn();
    renderBusy(null, vi.fn(), onExport, onImport);
    await settle();

    fireEvent.click(screen.getByRole('button', { name: t('btn.export_vault') }));
    fireEvent.click(screen.getByRole('button', { name: t('btn.import_vault') }));

    expect(onExport).toHaveBeenCalledOnce();
    expect(onImport).toHaveBeenCalledOnce();
  });

  it('disables the vault actions, selects and Close, and ignores Close and backdrop clicks while busy', async () => {
    const onClose = vi.fn();
    const onExport = vi.fn();
    const onImport = vi.fn();
    renderBusy('export', onClose, onExport, onImport);
    await settle();

    expect((screen.getByRole('button', { name: t('btn.exporting') }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: t('btn.import_vault') }) as HTMLButtonElement).disabled).toBe(true);
    for (const button of screen.getAllByRole('button', { name: t('btn.close') })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByLabelText(/language/i) as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText(/lock after inactivity/i) as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: t('btn.close') })[0]);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    expect(onExport).not.toHaveBeenCalled();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('moves focus to the dialog itself while busy, so the focus trap still has a target', async () => {
    const { rerender } = render(<SettingsModal busy={null} onExport={() => {}} onImport={() => {}} onClose={() => {}} />);
    await settle();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('tabindex')).toBe('-1');

    rerender(<SettingsModal busy="import" onExport={() => {}} onImport={() => {}} onClose={() => {}} />);

    expect(document.activeElement).toBe(dialog);
  });
});

describe('SettingsModal — focus', () => {
  it('focuses the close button when the dialog mounts', async () => {
    renderModal();
    await settle();
    expect(document.activeElement).toBe(queryHeaderClose());
  });

  it('returns focus to the opener when the dialog unmounts', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    try {
      const { unmount } = renderModal();
      await settle();
      expect(document.activeElement).not.toBe(opener);
      unmount();
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });
});

describe('SettingsModal — required About content', () => {
  it('shows the app name exactly as it ships, identically in both locales', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const ptName = (await findSpan(/^clavis$/)).textContent ?? '';
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const enName = queryNameLine()?.textContent ?? '';

    // Data, not prose: the name is never translated, and it is lowercase as the
    // README and ABOUT.md §3.1 ship it.
    expect(ptName).toBe(APP_NAME);
    expect(enName).toBe(APP_NAME);
  });

  it('shows the version reported at runtime, never a literal from the markup', async () => {
    installStub('v0.4.4-beta', '9.9.9-not-in-the-markup');

    renderModal();
    await settle();

    const shown = (await findSpan(/Version (\S+)/)).textContent ?? '';
    expect(shown).toContain('9.9.9-not-in-the-markup');
  });

  it('strips a leading v from the runtime version', async () => {
    installStub('v0.4.4-beta', 'v1.2.3');

    renderModal();
    await settle();

    const shown = (await findSpan(/Version (\S+)/)).textContent ?? '';
    expect(shown).toContain('1.2.3');
    expect(shown).not.toContain('vv');
  });

  it('omits the version, but keeps the name, when the version cannot be read', async () => {
    installCustomStub(
      async (): Promise<Result<{ tag_name?: string } | null>> => ({ ok: true, data: null }),
      async (): Promise<Result<string>> => {
        throw new Error('version unavailable');
      }
    );

    renderModal();
    await settle();

    expect(queryNameLine()).toBeTruthy();
    expect(querySpan(/Version/)).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('translates the version label while keeping the version number identical', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const ptVersion = (await findSpan(/Versão (\S+)/)).textContent ?? '';
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const enVersion = (await findSpan(/Version (\S+)/)).textContent ?? '';

    expect(ptVersion).toContain('0.4.3-beta');
    expect(enVersion).toContain('0.4.3-beta');
    expect(ptVersion).not.toBe(enVersion);
  });

  it('links the MIT licence to the repository licence file', async () => {
    renderModal();
    await settle();

    const licence = screen.getByRole('link', { name: 'MIT' });
    expect(licence.getAttribute('href')).toBe(LICENSE_URL);
    expect(licence.getAttribute('target')).toBe('_blank');
    expect(licence.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('translates the licence label per locale and never translates the licence itself', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    expect(screen.getByText(/Licença/)).toBeTruthy();
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    expect(screen.getByText(/Licence/)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'MIT' })).toHaveLength(1);
  });

  it('shows the studio identity line, translated, beside the Pixel Arc mark', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const ptStudio = querySpan(/Uma app Bandua Studio/);
    expect(ptStudio).toBeTruthy();
    expect(ptStudio?.closest('li')?.querySelector('svg')).toBeTruthy();
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const enStudio = querySpan(/A Bandua Studio app/);
    expect(enStudio).toBeTruthy();
    expect(enStudio?.closest('li')?.querySelector('svg')).toBeTruthy();
  });

  it('names the author and the studio on the identity line', async () => {
    setLanguage('en-US');
    renderModal();
    await settle();

    const studio = querySpan(/A Bandua Studio app/)?.textContent ?? '';
    expect(studio).toContain('Bandua Studio');
    expect(studio).toContain('Marcelo Salvador');
  });
  it('gives Patreon the same prominence as Ko-fi: one CTA button each, the same width', async () => {
    renderModal();
    await settle();

    const kofi = screen.getByRole('link', { name: 'Ko-fi' });
    const patreon = screen.getByRole('link', { name: 'Patreon' });

    // Same row: both CTAs share a parent, and that parent is the flex row that puts
    // them side by side. Checking parentage alone is not enough — a `block` parent
    // still holds both links, it just stacks them.
    const row = patreon.parentElement;
    expect(row).toBe(kofi.parentElement);
    expect(row?.getAttribute('class')).toContain('flex');

    // Identical styling, so neither channel outranks the other, and both grow to half
    // the row — the two buttons used to differ by 66px with a void between them.
    expect(patreon.getAttribute('class')).toBe(kofi.getAttribute('class'));
    expect(patreon.getAttribute('class')).toContain('flex-1');
    expect(patreon.getAttribute('class')).toContain('justify-center');

    // Both labels are platform names, so both are data and stay identical in every
    // locale — ABOUT.md §3.3. The pitch itself is the paragraph above these buttons.
    expect(kofi.textContent?.trim()).toBe('Ko-fi');
    expect(patreon.textContent?.trim()).toBe('Patreon');
  });

  it('keeps the support ask to one short line above the buttons', async () => {
    // The ask sits directly above two buttons inside a 351px content box. At text-sm a
    // 14px line holds roughly 45 characters before it wraps, and the three-line paragraph
    // this replaced pushed the card past the fold for a modal nobody scrolls to read.
    // jsdom has no layout, so length is the proxy — it is what keeps the wrap from coming back.
    const ask = (): string =>
      document.querySelector('[role="dialog"] section:nth-of-type(3) p.text-sm')?.textContent?.trim() ?? '';

    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const pt = ask();
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const en = ask();

    expect(pt.length).toBeGreaterThan(0);
    expect(en.length).toBeGreaterThan(0);
    expect(pt.length).toBeLessThanOrEqual(50);
    expect(en.length).toBeLessThanOrEqual(50);
    // One sentence: no full stop before the end.
    expect(pt.replace(/\.$/, '')).not.toMatch(/[.!?]\s+\S/);
    expect(en.replace(/\.$/, '')).not.toMatch(/[.!?]\s+\S/);
  });

  it('keeps the CTA labels identical in both locales, because they are platform names', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const ctaLabels = (): string[] =>
      Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="ko-fi.com"], a[href*="patreon.com"]'))
        .map((a) => a.textContent?.trim() ?? '');
    const pt = ctaLabels();
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const en = ctaLabels();

    expect(pt).toEqual(['Ko-fi', 'Patreon']);
    expect(en).toEqual(pt);
  });

  it('spreads the chip row across the full width so both rows share the same two edges', async () => {
    renderModal();
    await settle();

    const chips = Array.from(document.querySelectorAll('a[href*="etherscan"], a[href*="solscan"]'));
    const row = chips[0].parentElement;
    // justify-between, not a left-aligned list: the row has to reach the right edge
    // like the CTA row above it. flex-wrap stays as the guard against a fourth chip.
    expect(row?.getAttribute('class')).toContain('justify-between');
    expect(row?.getAttribute('class')).toContain('flex-wrap');
  });

  it('keeps the support channels out of the chip row, leaving GitHub and the two explorers', async () => {
    renderModal();
    await settle();

    // One link per channel — the CTA is the only Patreon and the only Ko-fi link, so
    // neither appears twice in two different roles.
    expect(screen.getAllByRole('link', { name: 'Patreon' })).toHaveLength(1);
    const kofiHrefs = Array.from(document.querySelectorAll('a')).filter(
      (a) => a.getAttribute('href') === 'https://ko-fi.com/A0383T5'
    );
    expect(kofiHrefs).toHaveLength(1);

    const chips = Array.from(document.querySelectorAll('a[href*="etherscan"], a[href*="solscan"]'))
      .map((a) => a.getAttribute('href'));
    expect(chips).toEqual([
      `https://etherscan.io/address/${ETH}`,
      `https://solscan.io/account/${SOL}`,
    ]);
    expect(screen.getAllByRole('link', { name: 'GitHub' })).toHaveLength(2);
  });

  it('links the studio profiles named in ABOUT.md §4.1, beside the identity line', async () => {
    renderModal();
    await settle();

    // The X label is the handle, not "X": the icon already is the letter, so repeating it
    // said nothing, while the handle says which account this is.
    const x = screen.getByRole('link', { name: '@banduastudio' });
    const linkedin = screen.getByRole('link', { name: 'LinkedIn' });
    expect(x.getAttribute('href')).toBe('https://x.com/banduastudio');
    expect(linkedin.getAttribute('href')).toBe('https://www.linkedin.com/in/bandua-marcelo-salvador');
    for (const link of [x, linkedin]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }

    // They belong with the studio identity, not in the chip row: these are the studio's
    // profiles, while that row is the project's repository and the two explorers.
    const studio = querySpan(/Bandua Studio/);
    const credits = studio?.closest('ul');
    expect(credits?.contains(x)).toBe(true);
    expect(credits?.contains(linkedin)).toBe(true);
    // The handle comes from BRAND.md §9; a bare "X" must not creep back in as the label.
    expect(x.textContent?.trim()).toBe('@banduastudio');
    expect(screen.queryByRole('link', { name: 'X' })).toBeNull();
    const chips = document.querySelector('a[href*="etherscan"]')?.parentElement;
    expect(chips?.contains(x)).toBe(false);
  });

  it('keeps the studio profile names identical in both locales, because they are names', async () => {
    setLanguage('pt-PT');
    const { unmount } = renderModal();
    await settle();
    const pt = screen.getByRole('link', { name: 'LinkedIn' }).textContent?.trim();
    unmount();

    setLanguage('en-US');
    renderModal();
    await settle();
    const en = screen.getByRole('link', { name: 'LinkedIn' }).textContent?.trim();

    expect(pt).toBe('LinkedIn');
    expect(en).toBe(pt);
  });

  it('links Patreon to the canonical studio page', async () => {
    renderModal();
    await settle();

    const patreon = screen.getByRole('link', { name: 'Patreon' });
    expect(patreon.getAttribute('href')).toBe(PATREON_URL);
    expect(patreon.getAttribute('target')).toBe('_blank');
    expect(patreon.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps both support channels reachable alongside the repository and explorers', async () => {
    renderModal();
    await settle();

    const hrefs = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://ko-fi.com/A0383T5');
    expect(hrefs).toContain(PATREON_URL);
    expect(hrefs).toContain(REPO_URL);
    expect(hrefs).toContain(`https://etherscan.io/address/${ETH}`);
    expect(hrefs).toContain(`https://solscan.io/account/${SOL}`);
  });

  it('renders the mark at no less than the 32px brand minimum', async () => {
    renderModal();
    await settle();

    const mark = querySpan(/A Bandua Studio app/)?.closest('li')?.querySelector('svg');
    expect(mark).toBeTruthy();
    // BRAND.md §4.4 — below 32px the 8px grid stops resolving. w-8 is 32px.
    expect(mark?.getAttribute('class')).toContain('w-8');
    expect(mark?.getAttribute('class')).toContain('h-8');
  });
});

describe('SettingsModal — GitHub mark per surface', () => {
  it('draws both surfaces with the single-path brand marks, not with the old blue badge', async () => {
    installStub('v0.4.4-beta', '0.4.3-beta');
    renderModal();
    await settle();
    const chipMark = queryRepoChip()?.querySelector('path') ?? null;
    fireEvent.click(screen.getByRole('button', { name: CHECK_UPDATES }));
    const updateMark = (await findUpdateLink()).querySelector('path');

    expect(chipMark).toBeTruthy();
    expect(chipMark?.getAttribute('d')).toBe(readIconPathData('github-dark.svg'));
    expect(updateMark?.getAttribute('d')).toBe(readIconPathData('github-light.svg'));

    // What this can and cannot catch, stated so nobody reads more into it: the two assets are the
    // same outline and differ only in the baked fill, so `d` pins *which glyph* sits on each
    // surface — it catches a return to the blue `github.svg` badge, 2.76:1 on the chip — and pins
    // nothing about colour. Swapping dark for light is caught by the fill assertion below.
  });

  it('paints the chip mark black and the update-button mark white, the pairing that clears 3:1', async () => {
    installStub('v0.4.4-beta', '0.4.3-beta');
    renderModal();
    await settle();
    const chipMark = queryRepoChip()?.querySelector('path') ?? null;
    fireEvent.click(screen.getByRole('button', { name: CHECK_UPDATES }));
    const updateMark = (await findUpdateLink()).querySelector('path');
    const chipFill = resolveFill(chipMark);
    const updateFill = resolveFill(updateMark);

    // Black on the chip's light surface is 21.00:1 and white on the button's `green-600` is
    // 3.30:1. The two assets share one outline, so the fill is the only thing that says which
    // surface got which — a swapped pair is invisible to a path assertion.
    expect(BLACK_FILLS).toContain(chipFill);
    expect(WHITE_FILLS).toContain(updateFill);
    expect(chipFill).not.toBe(updateFill);

    // Membership in a set, not merely "not the other colour": an asset that dropped its baked fill
    // would pass a negative check while inheriting whatever an ancestor paints, which is exactly
    // the trap the baked `#000` in github-dark.svg closes.
    expect(chipFill).not.toBe('');
    expect(updateFill).not.toBe('');
  });
});

