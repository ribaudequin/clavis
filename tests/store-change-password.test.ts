import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import {
  setDataDir,
  createDrawer,
  saveDrawer,
  unlockDrawer,
  changeDrawerPassword,
  getDrawerFilePath,
} from '../src/main/store';
import { DEFAULT_MEMORY_COST } from '../src/main/encryption';

const OLD = 'Old!Password123';
const NEW = 'New!Password456';

let tempDir: string;

beforeEach(async () => {
  tempDir = path.join(os.tmpdir(), `clavis-change-pw-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await fs.mkdir(tempDir, { recursive: true });
  setDataDir(tempDir);
});

afterEach(async () => {
  setDataDir(path.join(os.homedir(), '.local', 'share', 'Clavis'));
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('changeDrawerPassword', () => {
  it('re-encrypts the content under the new password, rejects the old one, and rotates backups', async () => {
    const drawer = await createDrawer('Banco', OLD);
    await saveDrawer(drawer.id, OLD, 'Banco', 'segredo');
    const filePath = getDrawerFilePath(drawer.id);
    const beforeRaw = await fs.readFile(filePath, 'utf8');

    const result = await changeDrawerPassword(drawer.id, OLD, NEW);
    expect(result).toEqual({ ok: true });

    expect(await unlockDrawer(drawer.id, OLD)).toEqual({ ok: false, reason: 'wrong_password' });
    const reopened = await unlockDrawer(drawer.id, NEW);
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) throw new Error('expected ok');
    expect(reopened.data.title).toBe('Banco');
    expect(reopened.data.content).toBe('segredo');

    // The previous live file survives as .bak and still opens with the old password.
    const bak = await fs.readFile(`${filePath}.bak`, 'utf8');
    expect(bak).toBe(beforeRaw);
    const bakData = JSON.parse(bak);
    const { decrypt } = await import('../src/main/encryption');
    const { Buffer: NodeBuffer } = await import('buffer');
    const plain = await decrypt(
      bakData.encryptedData,
      bakData.salt,
      bakData.iv,
      bakData.authTag,
      NodeBuffer.from(OLD, 'utf8'),
      { timeCost: bakData.keyDerivation.iterations, memoryCost: bakData.keyDerivation.memory, parallelism: bakData.keyDerivation.parallelism, algorithm: bakData.keyDerivation.algorithm },
    );
    expect(plain).toBe('segredo');

    // KDF metadata is refreshed for the new password, like createDrawer.
    const updated = JSON.parse(await fs.readFile(filePath, 'utf8'));
    expect(updated.keyDerivation.iterations).toBe(3);
    expect(updated.keyDerivation.memory).toBe(DEFAULT_MEMORY_COST);
    expect(updated.keyDerivation.parallelism).toBe(4);
    expect(['argon2id', 'scrypt']).toContain(updated.keyDerivation.algorithm);
  });

  it('returns wrong_password and leaves the file byte-identical', async () => {
    const drawer = await createDrawer('Banco', OLD);
    const filePath = getDrawerFilePath(drawer.id);
    const before = await fs.readFile(filePath, 'utf8');
    const statBefore = await fs.stat(filePath);

    const result = await changeDrawerPassword(drawer.id, 'Wrong!Password123', NEW);
    expect(result).toEqual({ ok: false, reason: 'wrong_password' });
    expect(await fs.readFile(filePath, 'utf8')).toBe(before);
    expect((await fs.stat(filePath)).mtimeMs).toBe(statBefore.mtimeMs);
    expect(await unlockDrawer(drawer.id, OLD)).toMatchObject({ ok: true });
  });

  it('refuses the same password, weak passwords and common repeated phrases', async () => {
    const drawer = await createDrawer('Banco', OLD);
    expect(await changeDrawerPassword(drawer.id, OLD, OLD)).toEqual({ ok: false, reason: 'same_password' });
    expect(await changeDrawerPassword(drawer.id, OLD, 'short')).toEqual({ ok: false, reason: 'weak_password' });
    expect(await changeDrawerPassword(drawer.id, OLD, 'password password password')).toEqual({ ok: false, reason: 'weak_password' });
    expect(await unlockDrawer(drawer.id, OLD)).toMatchObject({ ok: true });
  });

  it('rejects an invalid id', async () => {
    expect(await changeDrawerPassword('not-a-uuid', OLD, NEW)).toEqual({ ok: false, reason: 'invalid_id' });
  });
});
