import * as fs from 'fs/promises';
import * as path from 'path';
import { z } from 'zod';
import { logger } from './logger.js';
import { atomicWriteFile } from './atomic-write.js';
import { getDataDir } from './store.js';
import { resolveLocale, type ResolvedLocale } from '../shared/locale.js';
import { SettingsPatchSchema, SettingsSchema } from '../shared/schemas.js';
import type { IdleLockSetting, Settings, SettingsLocale, SettingsState } from '../shared/types.js';

// App settings live in `settings.json` in the data directory. Main is the one owner:
// the context menu, the idle-lock timer and the renderer's language all read from
// here, so there is a single answer for the effective locale.
//
// The file is plaintext and holds no secrets: language preference and idle-lock
// timeout only. It is written through atomicWriteFile with mode 0o600 and without the
// drawer backup rotation (no .bak files in the profile root).

export const DEFAULT_SETTINGS: Settings = {
  locale: 'system',
  idleLockMinutes: 5,
};

let cached: Settings | null = null;

// Provider for the operating system locale (`app.getLocale()` in production). Injected
// by index.ts so this module has no electron import and tests can drive it.
let systemLocaleGetter: () => string = () => 'en';

export function setSystemLocaleGetter(getter: () => string): void {
  systemLocaleGetter = getter;
}

export function settingsFilePath(): string {
  return path.join(getDataDir(), 'settings.json');
}

function parseField<T>(schema: z.ZodType<T>, value: unknown, fallback: T, field: string): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  if (value !== undefined) {
    logger.warn('settings.json field invalid; using default', { field });
  }
  return fallback;
}

// Per-field load: one invalid or unknown key in the file never resets the other
// fields. Unknown keys are ignored (a hand-edited or future-version file still loads).
function settingsFromFile(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    logger.warn('settings.json is not an object; using defaults', {});
    return { ...DEFAULT_SETTINGS };
  }
  const record = raw as Record<string, unknown>;
  const didParse = SettingsSchema.safeParse(raw);
  if (!didParse.success) {
    logger.warn('settings.json has invalid fields; falling back per field', {
      issues: didParse.error.issues.length,
    });
  }
  return {
    locale: parseField(SettingsSchema.shape.locale, record.locale, DEFAULT_SETTINGS.locale, 'locale'),
    idleLockMinutes: parseField(
      SettingsSchema.shape.idleLockMinutes,
      record.idleLockMinutes,
      DEFAULT_SETTINGS.idleLockMinutes,
      'idleLockMinutes',
    ),
  };
}

export async function loadSettings(): Promise<Settings> {
  const file = settingsFilePath();
  let raw: unknown;
  try {
    const text = await fs.readFile(file, 'utf8');
    try {
      raw = JSON.parse(text);
    } catch {
      logger.warn('settings.json is not valid JSON; using defaults', {});
      cached = { ...DEFAULT_SETTINGS };
      return cached;
    }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      logger.warn('Could not read settings.json; using defaults', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    cached = { ...DEFAULT_SETTINGS };
    return cached;
  }
  cached = settingsFromFile(raw);
  return cached;
}

function currentSettings(): Settings {
  if (cached === null) cached = { ...DEFAULT_SETTINGS };
  return cached;
}

export function resolvedLocaleFor(settings: Settings): ResolvedLocale {
  if (settings.locale === 'system') return resolveLocale(systemLocaleGetter());
  return settings.locale;
}

export function getSettingsState(): SettingsState {
  const settings = currentSettings();
  return { settings: { ...settings }, resolvedLocale: resolvedLocaleFor(settings) };
}

// Writes are serialised: two quick patches must end with the last one on disk and
// must not race on read-modify-write. Patches are applied to the in-memory value.
let writeChain: Promise<void> = Promise.resolve();

export async function updateSettings(patch: unknown): Promise<SettingsState> {
  const validated = SettingsPatchSchema.parse(patch);
  const run = writeChain.then(async () => {
    const merged: Settings = { ...currentSettings(), ...validated };
    const text = `${JSON.stringify(merged, null, 2)}\n`;
    await atomicWriteFile(settingsFilePath(), text, { mode: 0o600 });
    cached = merged;
    return getSettingsState();
  });
  // The chain itself never rejects, so one failed write does not block the next.
  writeChain = run.then(
    () => {},
    () => {},
  );
  return run;
}

// Tests: forget the in-memory value and wait for pending writes.
export async function __resetSettingsForTests(): Promise<void> {
  await writeChain;
  cached = null;
  systemLocaleGetter = () => 'en';
}

export type { SettingsLocale, IdleLockSetting, Settings, SettingsState };
