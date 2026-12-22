import * as path from 'path';
import * as fs from 'fs/promises';
import crypto from 'crypto';

// HYG-22 — Atomic file write: temp file + fsync + rename + directory fsync.
//
// This is the write primitive extracted from store.ts so that settings.json uses the
// same path as a drawer, without the drawer's three-generation backup rotation: a
// settings file must not leave `.bak` files in the profile root.
export interface AtomicWriteOptions {
  /** File mode for the new inode. Defaults to 0o600. */
  mode?: number;
  /**
   * Runs after the temp file is written and fsynced, before the rename. The store
   * uses it for its drawer backup rotation: the backup must link the live file
   * before the rename replaces it, and only after the new bytes are durable.
   */
  beforeRename?: () => Promise<void>;
}

export async function atomicWriteFile(
  filePath: string,
  data: string,
  options: AtomicWriteOptions = {},
): Promise<void> {
  const dir = path.dirname(filePath);
  const mode = options.mode ?? 0o600;
  // Not Date.now(): two writes inside one millisecond resolved to the same temp path,
  // so their writes interleaved and one renamed a half-written file over the good one.
  const tmp = path.join(dir, `.tmp-${crypto.randomUUID()}-${path.basename(filePath)}`);
  await fs.writeFile(tmp, data, { encoding: 'utf8', mode });
  const fd = await fs.open(tmp, 'r+');
  try {
    await fd.sync();
  } finally {
    await fd.close();
  }
  if (options.beforeRename) {
    // A failure here (rotation is best-effort and swallows its own errors) must not
    // leave the temp file behind if it still throws.
    try {
      await options.beforeRename();
    } catch (e) {
      await fs.unlink(tmp).catch(() => {});
      throw e;
    }
  }
  try {
    await fs.rename(tmp, filePath);
  } catch (e) {
    // A refused write must not leave a full copy of the data sitting in the directory.
    await fs.unlink(tmp).catch(() => {});
    throw e;
  }
  // The rename edits the directory, not the temp file; the barrier that makes the new
  // entry durable is the directory's own fsync. Windows cannot open or fsync a
  // directory, so that refusal is swallowed (the rename's journal entry is the best
  // guarantee obtainable there).
  const dfd = await fs.open(dir, 'r').catch(() => null);
  if (dfd) {
    try {
      await dfd.sync();
    } catch {
      /* platform cannot fsync a directory */
    } finally {
      await dfd.close();
    }
  }
}
