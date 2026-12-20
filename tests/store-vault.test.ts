import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs/promises';
import {
  createDrawer,
  exportVaultRaw,
  importVaultRaw,
  listDrawers,
  unlockDrawer,
  saveDrawer,
  setDataDir,
  getDrawerFilePath,
  MAX_VAULT_DRAWERS,
} from '../src/main/store';
import { VAULT_FORMAT, VAULT_VERSION } from '../src/shared/schemas';

// P2.2 — Whole-vault export/import (.clavis-vault). Every drawer keeps its own
// password; the store validates the whole envelope before writing anything, skips
// existing ids, and never derives a path from anything but a validated UUID.
describe('vault export/import (store)', () => {
  let dirA: string;
  let dirB: string;

  beforeEach(async () => {
    dirA = await fs.mkdtemp(path.join(os.tmpdir(), 'clavis-vault-a-'));
    dirB = await fs.mkdtemp(path.join(os.tmpdir(), 'clavis-vault-b-'));
    setDataDir(dirA);
  });

  afterEach(async () => {
    await fs.rm(dirA, { recursive: true, force: true });
    await fs.rm(dirB, { recursive: true, force: true });
  });

  it('round-trips drawers with their own passwords into another profile', async () => {
    const a = await createDrawer('Banco', 'StrongVault1!x');
    await saveDrawer(a.id, 'StrongVault1!x', 'Banco', 'conta principal');
    const b = await createDrawer('Notas', 'OutroPass#2026');

    const exported = await exportVaultRaw();
    expect(exported.ok).toBe(true);
    if (!exported.ok) throw new Error('expected export ok');

    const envelope = JSON.parse(exported.data);
    expect(envelope.format).toBe(VAULT_FORMAT);
    expect(envelope.version).toBe(VAULT_VERSION);
    expect(typeof envelope.exportedAt).toBe('number');
    expect(envelope.drawers).toHaveLength(2);

    setDataDir(dirB);
    const imported = await importVaultRaw(exported.data);
    expect(imported).toEqual({ ok: true, imported: 2, skipped: 0 });

    const unlockedA = await unlockDrawer(a.id, 'StrongVault1!x');
    expect(unlockedA.ok && unlockedA.data?.content).toBe('conta principal');
    const unlockedB = await unlockDrawer(b.id, 'OutroPass#2026');
    expect(unlockedB.ok && unlockedB.data?.title).toBe('Notas');
  });

  it('exports an empty vault and imports it as zero drawers', async () => {
    const exported = await exportVaultRaw();
    expect(exported.ok).toBe(true);
    if (!exported.ok) throw new Error('expected export ok');
    expect(JSON.parse(exported.data).drawers).toEqual([]);

    setDataDir(dirB);
    expect(await importVaultRaw(exported.data)).toEqual({ ok: true, imported: 0, skipped: 0 });
  });

  it('rejects corrupt JSON without writing anything', async () => {
    setDataDir(dirB);
    expect(await importVaultRaw('not json')).toEqual({ ok: false, reason: 'invalid_format', imported: 0 });
    expect(await importVaultRaw(JSON.stringify({ format: 'other', version: 1, exportedAt: 0, drawers: [] }))).toEqual({
      ok: false,
      reason: 'invalid_format',
      imported: 0,
    });
    const listed = await listDrawers();
    expect(listed.ok && listed.drawers).toEqual([]);
  });

  it('fails the whole import when one entry is invalid, before writing anything', async () => {
    const a = await createDrawer('Bom', 'StrongVault1!x');
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = JSON.parse(exported.data);
    envelope.drawers.push({ id: a.id, title: 'quase' });

    setDataDir(dirB);
    expect(await importVaultRaw(JSON.stringify(envelope))).toEqual({
      ok: false,
      reason: 'invalid_format',
      imported: 0,
    });
    const listed = await listDrawers();
    expect(listed.ok && listed.drawers).toEqual([]);
  });

  it('rejects a non-UUID id (path traversal attempt) as invalid', async () => {
    const a = await createDrawer('X', 'StrongVault1!x');
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = JSON.parse(exported.data);
    envelope.drawers[0].id = '../../evil';

    setDataDir(dirB);
    expect(await importVaultRaw(JSON.stringify(envelope))).toEqual({
      ok: false,
      reason: 'invalid_format',
      imported: 0,
    });
    await expect(fs.access(path.join(dirB, '..', 'evil.clavis'))).rejects.toThrow();
    expect(a.id).toBeTruthy();
  });

  it('skips duplicate ids inside the same vault instead of overwriting', async () => {
    const a = await createDrawer('Um', 'StrongVault1!x');
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = JSON.parse(exported.data);
    envelope.drawers.push({ ...envelope.drawers[0], title: 'Duplicado' });

    setDataDir(dirB);
    expect(await importVaultRaw(JSON.stringify(envelope))).toEqual({ ok: true, imported: 1, skipped: 1 });
    const raw = await fs.readFile(getDrawerFilePath(a.id), 'utf8');
    expect(JSON.parse(raw).title).toBe('Um');
  });

  it('skips drawers that already exist and never overwrites them', async () => {
    const a = await createDrawer('Original', 'StrongVault1!x');
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = JSON.parse(exported.data);
    envelope.drawers[0].title = 'Substituido';

    // Import back into dirA, where the same id already exists.
    expect(await importVaultRaw(JSON.stringify(envelope))).toEqual({ ok: true, imported: 0, skipped: 1 });
    const raw = await fs.readFile(getDrawerFilePath(a.id), 'utf8');
    expect(JSON.parse(raw).title).toBe('Original');
  });

  it('rejects an envelope with an unexpected field', async () => {
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = { ...JSON.parse(exported.data), extra: true };

    setDataDir(dirB);
    expect(await importVaultRaw(JSON.stringify(envelope))).toEqual({
      ok: false,
      reason: 'invalid_format',
      imported: 0,
    });
  });

  it('names the drawer that blocks a vault export', async () => {
    const ok = await createDrawer('Banco', 'StrongVault1!x');
    const bad = await createDrawer('Estragada', 'StrongVault1!x');
    // Passes the schema (positive integer) but falls below the KDF lower bound,
    // so listDrawers still lists it and exportVaultRaw is the layer that refuses.
    const record = JSON.parse(await fs.readFile(getDrawerFilePath(bad.id), 'utf8'));
    record.keyDerivation.iterations = 1;
    await fs.writeFile(getDrawerFilePath(bad.id), JSON.stringify(record, null, 2), 'utf8');

    const exported = await exportVaultRaw();
    expect(exported).toEqual({ ok: false, reason: 'bad_drawer', title: 'Estragada' });
    expect(ok.id).toBeTruthy();
  });

  it('rejects a vault above the drawer count limit', async () => {
    setDataDir(dirB);
    const content = JSON.stringify({
      format: VAULT_FORMAT,
      version: VAULT_VERSION,
      exportedAt: 0,
      drawers: Array.from({ length: MAX_VAULT_DRAWERS + 1 }, () => null),
    });
    expect(await importVaultRaw(content)).toEqual({ ok: false, reason: 'limit_exceeded', imported: 0 });
  });

  it('keeps a concurrent save on an existing drawer when the vault also carries that id', async () => {
    const a = await createDrawer('Original', 'StrongVault1!x');
    const exported = await exportVaultRaw();
    if (!exported.ok) throw new Error('expected export ok');
    const envelope = JSON.parse(exported.data);
    envelope.drawers[0].title = 'Do cofre';
    envelope.drawers[0].updatedAt += 1000;

    const [importResult, saveResult] = await Promise.all([
      importVaultRaw(JSON.stringify(envelope)),
      saveDrawer(a.id, 'StrongVault1!x', 'Guardado', 'conteudo novo'),
    ]);
    expect(saveResult).toEqual({ ok: true });
    expect(importResult).toEqual({ ok: true, imported: 0, skipped: 1 });
    const unlocked = await unlockDrawer(a.id, 'StrongVault1!x');
    expect(unlocked.ok && unlocked.data?.content).toBe('conteudo novo');
  });
});
