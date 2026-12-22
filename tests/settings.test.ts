import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { setDataDir } from '../src/main/store';
import {
  __resetSettingsForTests,
  DEFAULT_SETTINGS,
  getSettingsState,
  loadSettings,
  resolvedLocaleFor,
  setSystemLocaleGetter,
  settingsFilePath,
  updateSettings,
} from '../src/main/settings';

let dir: string;

async function listDir(): Promise<string[]> {
  return fs.readdir(dir);
}

beforeEach(async () => {
  await __resetSettingsForTests();
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'clavis-settings-'));
  setDataDir(dir);
});

afterEach(async () => {
  await __resetSettingsForTests();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('settings file', () => {
  it('returns defaults when the file is absent and does not create it', async () => {
    const loaded = await loadSettings();
    expect(loaded).toEqual(DEFAULT_SETTINGS);
    expect(await listDir()).toEqual([]);
    expect(getSettingsState()).toEqual({
      settings: DEFAULT_SETTINGS,
      resolvedLocale: 'en',
    });
  });

  it('writes the file with mode 0o600, no .bak files and no temp files', async () => {
    const state = await updateSettings({ idleLockMinutes: 15 });
    expect(state.settings).toEqual({ locale: 'system', idleLockMinutes: 15 });
    const entries = await listDir();
    expect(entries).toEqual(['settings.json']);
    const stat = await fs.stat(settingsFilePath());
    if (process.platform !== 'win32') {
      expect(stat.mode & 0o777).toBe(0o600);
    }
    const onDisk = JSON.parse(await fs.readFile(settingsFilePath(), 'utf8'));
    expect(onDisk).toEqual({ locale: 'system', idleLockMinutes: 15 });
  });

  it('merges a partial patch into the saved settings', async () => {
    await updateSettings({ locale: 'pt-PT' });
    const state = await updateSettings({ idleLockMinutes: 1 });
    expect(state.settings).toEqual({ locale: 'pt-PT', idleLockMinutes: 1 });
    const reloaded = await (async () => {
      await __resetSettingsForTests();
      return loadSettings();
    })();
    expect(reloaded).toEqual({ locale: 'pt-PT', idleLockMinutes: 1 });
  });

  it('serialises two quick patches: both survive, last value wins', async () => {
    await Promise.all([
      updateSettings({ locale: 'pt-PT' }),
      updateSettings({ idleLockMinutes: 'never' }),
    ]);
    const onDisk = JSON.parse(await fs.readFile(settingsFilePath(), 'utf8'));
    expect(onDisk).toEqual({ locale: 'pt-PT', idleLockMinutes: 'never' });
  });

  it('rejects an invalid patch and leaves the file and the state unchanged', async () => {
    await updateSettings({ locale: 'pt-PT' });
    await expect(updateSettings({ locale: 'fr-FR' })).rejects.toThrow();
    await expect(updateSettings({ unknownKey: true })).rejects.toThrow();
    await expect(updateSettings({ idleLockMinutes: 2 })).rejects.toThrow();
    expect(getSettingsState().settings).toEqual({ locale: 'pt-PT', idleLockMinutes: 5 });
    const onDisk = JSON.parse(await fs.readFile(settingsFilePath(), 'utf8'));
    expect(onDisk).toEqual({ locale: 'pt-PT', idleLockMinutes: 5 });
  });

  it('falls back to defaults on corrupt JSON and leaves the file untouched', async () => {
    const corrupt = '{not json';
    await fs.writeFile(settingsFilePath(), corrupt, 'utf8');
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await fs.readFile(settingsFilePath(), 'utf8')).toBe(corrupt);
  });

  it('loads per field: one invalid or unknown key does not reset the other fields', async () => {
    await fs.writeFile(
      settingsFilePath(),
      JSON.stringify({ locale: 'pt-PT', idleLockMinutes: 7, unknownKey: 'x' }),
      'utf8',
    );
    const loaded = await loadSettings();
    expect(loaded).toEqual({ locale: 'pt-PT', idleLockMinutes: 5 });
  });

  it('falls back to defaults when the file is not an object', async () => {
    await fs.writeFile(settingsFilePath(), '[1,2,3]', 'utf8');
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('reports a failed write as a rejection and keeps the previous state', async () => {
    await updateSettings({ locale: 'en' });
    // Replace the file with a directory so the rename cannot succeed.
    await fs.rm(settingsFilePath());
    await fs.mkdir(settingsFilePath());
    await expect(updateSettings({ locale: 'pt-PT' })).rejects.toThrow();
    expect(getSettingsState().settings.locale).toBe('en');
    // The failed write leaves no temp file behind.
    expect((await listDir()).filter((name) => name.startsWith('.tmp-'))).toEqual([]);
  });
});

describe('resolved locale (one owner for "system")', () => {
  it('resolves system through the injected OS locale', () => {
    setSystemLocaleGetter(() => 'pt-BR');
    expect(getSettingsState().resolvedLocale).toBe('pt-PT');
  });

  it('an explicit locale ignores the OS locale', () => {
    setSystemLocaleGetter(() => 'pt-PT');
    expect(resolvedLocaleFor({ locale: 'en', idleLockMinutes: 5 })).toBe('en');
  });

  it('an unknown OS locale resolves to English', () => {
    setSystemLocaleGetter(() => 'fr-FR');
    expect(resolvedLocaleFor({ locale: 'system', idleLockMinutes: 5 })).toBe('en');
  });
});
