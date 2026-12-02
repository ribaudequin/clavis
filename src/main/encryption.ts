import * as crypto from 'crypto';
import { promisify } from 'util';
import { logger } from './logger.js';
import { MAX_PLAINTEXT_BYTES } from '../shared/limits.js';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
// The name stays MAX_DECRYPTED_SIZE because that is what store.ts imports and derives
// the import ceilings from, but the value and the unit now come from shared/limits.ts.
export const MAX_DECRYPTED_SIZE = MAX_PLAINTEXT_BYTES;

// Argon2 memoryCost is expressed in KiB.
// 2^18 KiB = 256 MiB — comfortably above OWASP's ~19 MiB minimum while staying
// well below the ~2 GiB native allocation that crashes the Electron main process
// with SIGTRAP (observed at 2^21 KiB). Legacy drawers were created with 2^16 KiB
// (64 MiB), so the floor remains at 2^16 to keep them unlockable after migration.
export const DEFAULT_TIME_COST = 3;
export const DEFAULT_MEMORY_COST = 2 ** 18;
export const DEFAULT_PARALLELISM = 4;
export const MIN_MEMORY_COST = 2 ** 16;
export const MAX_MEMORY_COST = 2 ** 20;
export const MIN_TIME_COST = 3;
export const MAX_TIME_COST = 10;
export const MIN_PARALLELISM = 1;
export const MAX_PARALLELISM = 8;

// Lazy-load argon2 native module with fallback to Node's scrypt.
// This prevents the hard crash "is not a valid Win32 application" when the
// wrong-architecture argon2.node is bundled (cross-build on Linux → Windows).
type Argon2Module = typeof import('argon2');
let argon2: Argon2Module | null = null;
let argon2LoadError: Error | null = null;

// ARCH-03 — The require lives in one named function, called once at module scope, so the
// optional native dependency is isolated and the failure path (log + scrypt fallback) is
// explicit rather than a bare try/catch at the top of the file.
function tryImportArgon2(): void {
  try {
    argon2 = require('argon2');
  } catch (e) {
    argon2LoadError = e instanceof Error ? e : new Error(String(e));
    logger.warn('argon2 native module not available, falling back to scrypt', {
      error: argon2LoadError.message,
    });
  }
}

tryImportArgon2();

const scryptAsync = promisify(crypto.scrypt) as (
  password: string | Buffer,
  salt: Buffer,
  keylen: number,
  options?: crypto.ScryptOptions
) => Promise<Buffer>;

export function isArgon2Available(): boolean {
  return argon2 !== null;
}

export function getArgon2LoadError(): Error | null {
  return argon2LoadError;
}

export interface KDFParams {
  // SEC-01 — The backend recorded in the drawer's metadata. When present it wins over
  // runtime availability: a drawer written by the scrypt fallback has to keep opening
  // on a machine where argon2 did load, and an argon2id drawer must not silently be
  // decrypted with a different KDF (which can only produce a wrong key).
  algorithm?: 'argon2id' | 'scrypt';
  timeCost?: number;
  memoryCost?: number;
  parallelism?: number;
}

// Thrown when the file asks for a backend this build does not have, instead of falling
// through to the other one. Falling through is what made a scrypt drawer report
// "wrong_password" on an argon2 build: the password was right, the KDF was wrong.
export class KdfBackendUnavailableError extends Error {
  constructor(readonly algorithm: 'argon2id' | 'scrypt') {
    super(`KDF backend "${algorithm}" is not available in this build`);
    this.name = 'KdfBackendUnavailableError';
  }
}

export function resolveKdfBackend(params?: KDFParams): 'argon2id' | 'scrypt' {
  if (params?.algorithm) return params.algorithm;
  return argon2 ? 'argon2id' : 'scrypt';
}

export async function deriveKey(password: string | Buffer, salt: Buffer, params?: KDFParams): Promise<Buffer> {
  const start = Date.now();
  // P0.7 — Convert to Buffer for zeroing; make a copy so original can be zeroed separately
  const passwordBuffer = Buffer.isBuffer(password) ? Buffer.from(password) : Buffer.from(password, 'utf8');
  // Resolve the effective parameters once so argon2 and the scrypt fallback use
  // the exact same cost factors. Otherwise a drawer created with defaults would
  // be encrypted with one cost (scrypt default) but its stored metadata would
  // describe another (argon2 default), making it impossible to unlock later.
  const timeCost = params?.timeCost ?? DEFAULT_TIME_COST;
  const memoryCost = params?.memoryCost ?? DEFAULT_MEMORY_COST;
  const parallelism = params?.parallelism ?? DEFAULT_PARALLELISM;
  const backend = resolveKdfBackend(params);
  try {
    let hash: Buffer;
    if (backend === 'argon2id') {
      if (!argon2) throw new KdfBackendUnavailableError('argon2id');
      hash = await argon2.hash(passwordBuffer, {
        type: argon2.argon2id,
        timeCost,
        memoryCost,
        parallelism,
        salt,
        raw: true,
      });
      if (hash.length !== KEY_LENGTH) {
        hash.fill(0);
        throw new Error(`Argon2 raw output length ${hash.length} != expected ${KEY_LENGTH}`);
      }
    } else {
      // Fallback: Node's scrypt (pure JS/OpenSSL, no native .node required).
      // Maps argon2 memoryCost to scrypt cost for comparable hardness.
      // scrypt N must be power of two; clamp between 2^14 and 2^17
      const logN = Math.min(17, Math.max(14, Math.round(Math.log2(memoryCost / 4))));
      const N = 2 ** logN;
      const r = 8;
      // Node's default maxmem is 32 MiB, but the default memoryCost (2^18) maps to
      // N = 2^16, which needs 128 * N * r = 64 MiB. Without an explicit maxmem the
      // fallback threw ERR_CRYPTO_INVALID_SCRYPT_PARAMS before deriving anything.
      const maxmem = 128 * N * r * 2;
      hash = (await scryptAsync(passwordBuffer, salt, KEY_LENGTH, { N, r, p: parallelism, maxmem })) as Buffer;
    }
    const duration = Date.now() - start;
    logger.debug('Key derived', { duration, backend });
    return hash;
  } finally {
    // P0.7 — Zero password buffer from memory, including when derivation throws.
    passwordBuffer.fill(0);
  }
}

export function generateSalt(): Buffer {
  return crypto.randomBytes(16);
}

export class ContentTooLargeError extends Error {
  constructor() {
    super('Content exceeds max size');
    this.name = 'ContentTooLargeError';
  }
}

// P0.12 — The same cap as ContentTooLargeError, measured on the other side of the
// cipher: an oversized *ciphertext* used to be decoded in full before anything
// compared it against the ceiling, so refusing it cost the allocation it refused.
// Callers must be able to tell this apart from a bad password: a drawer whose stored
// ciphertext is too large is damage to the file, not a guess at the key.
export class CiphertextTooLargeError extends Error {
  constructor() {
    super(`Ciphertext exceeds max size (${MAX_DECRYPTED_SIZE} bytes)`);
    this.name = 'CiphertextTooLargeError';
  }
}

export async function encrypt(plainText: string, password: string | Buffer, params?: KDFParams): Promise<{
  encryptedData: string;
  salt: string;
  iv: string;
  authTag: string;
  algorithm: 'argon2id' | 'scrypt';
}> {
  // SAV-03 — Mirror of the cap decrypt applies, on the write side: producing a
  // ciphertext the drawer could never be read back is the data-loss bug, so refuse
  // here instead. Measured in UTF-8 bytes, not characters — Zod's .max() counts code
  // points, so text that passes validation can still be up to four times this in
  // bytes ('ã'.repeat(10_000_000) is 10 million code points and 20 MB). Checked
  // before the key derivation so a refusal costs nothing.
  if (Buffer.byteLength(plainText, 'utf8') > MAX_DECRYPTED_SIZE) {
    throw new ContentTooLargeError();
  }

  const salt = generateSalt();
  const key = await deriveKey(password, salt, params);
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  try {
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    logger.debug('Content encrypted', { size: encrypted.length });
    // P0.7 — Zero derived key from memory after use
    key.fill(0);
    return {
      encryptedData: encrypted.toString('hex'),
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      // Report the backend that actually derived the key, not the one availability
      // suggests: saving a legacy scrypt drawer on an argon2 build must not rewrite its
      // metadata as argon2id.
      algorithm: resolveKdfBackend(params),
    };
  } finally {
    key.fill(0);
  }
}

export async function decrypt(
  encryptedDataHex: string,
  saltHex: string,
  ivHex: string,
  authTagHex: string,
  password: string | Buffer,
  kdfParams?: KDFParams
): Promise<string> {
  const salt = Buffer.from(saltHex, 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  // P0.12 — Allocation-free size guard *before* the decode: Buffer.from would have
  // allocated the whole ciphertext first, so a 500 MB hex payload became a 250 MB
  // buffer for a check that then refused it. Hex decodes to floor(len / 2) bytes at
  // most — Node's decoder stops at the first invalid pair — so the comparison needs
  // no allocation and is an exact upper bound.
  if (Math.floor(encryptedDataHex.length / 2) > MAX_DECRYPTED_SIZE) {
    logger.error('Ciphertext exceeds maximum size', {
      size: Math.floor(encryptedDataHex.length / 2),
    });
    throw new CiphertextTooLargeError();
  }
  const encryptedData = Buffer.from(encryptedDataHex, 'hex');

  const key = await deriveKey(password, salt, kdfParams);

  try {
    // Both calls can throw on malformed metadata, so they belong inside the same
    // zeroing path as final(): otherwise a bad IV leaks the derived key in memory.
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
    // The plaintext cannot outgrow the ciphertext it came from: AES-GCM is a stream mode
    // and the tag is returned separately, so `decrypted.length === encryptedData.length`,
    // and the allocation-free guard above has already refused anything over the cap. The
    // output check that used to live here was unreachable once that guard existed —
    // measured, the guard answers first for every input that could have reached it.
    logger.debug('Content decrypted', { size: decrypted.length });
    // P0.7 — Zero derived key from memory after use
    key.fill(0);
    return decrypted.toString('utf8');
  } catch (e) {
    key.fill(0);
    logger.error('Decryption failed', { error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}
