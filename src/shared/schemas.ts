import { z } from 'zod';

// ARCH-04 — The drawer shape has exactly one definition. It used to be written by hand
// in shared/types.ts and again as a Zod schema in main/validation.ts, with a third
// derived alias (EncryptedDrawerMetadata) on top; the hand-written interface and the
// schema could drift apart with nothing to catch it. The schema is the source of truth
// and the TypeScript type is derived from it (see shared/types.ts).

// SEC-05 — Every hex field Clavis writes has a fixed width, and decrypt() builds a
// Buffer from whatever it is given: a 2-byte IV reaches createDecipheriv and throws,
// which used to be indistinguishable from a wrong password. Salt, IV and tag are all
// 16 bytes (32 hex characters); the ciphertext is any even-length hex, including the
// empty string an empty drawer encrypts to. Hex is accepted in either case.
const SIXTEEN_BYTE_HEX_RE = /^(?:[0-9a-f]{2}){16}$/i;
const EVEN_LENGTH_HEX_RE = /^(?:[0-9a-f]{2})*$/i;

const ICON_DATA_MAX_ENTRIES = 64;
const ICON_DATA_ENTRY_MAX_LENGTH = 64;

// SEC-07 — HomeScreen's renderIcon() parses iconData and maps every element to a DOM
// node, so an unbounded array is a renderer freeze. The real value is nine "rgb(...)"
// entries; the caps leave room for older or larger palettes without admitting millions.
function isBoundedIconData(value: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return false;
  }
  return (
    Array.isArray(parsed) &&
    parsed.length <= ICON_DATA_MAX_ENTRIES &&
    parsed.every(
      (entry) => typeof entry === 'string' && entry.length <= ICON_DATA_ENTRY_MAX_LENGTH
    )
  );
}

export const EncryptedDrawerSchema = z.object({
  id: z.string().uuid('Invalid drawer id'),
  title: z.string().min(1).max(255),
  iconData: z
    .string()
    .max(4096)
    .refine(isBoundedIconData, 'iconData must be a JSON array of bounded strings'),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  encryptedData: z.string().regex(EVEN_LENGTH_HEX_RE, 'Ciphertext must be even-length hex'),
  salt: z.string().regex(SIXTEEN_BYTE_HEX_RE, 'Salt must be 32 hex characters'),
  iv: z.string().regex(SIXTEEN_BYTE_HEX_RE, 'IV must be 32 hex characters'),
  authTag: z.string().regex(SIXTEEN_BYTE_HEX_RE, 'Auth tag must be 32 hex characters'),
  keyDerivation: z.object({
    // Legacy drawers predate this field. storedKdfParams() treats a missing value as
    // "whatever backend this build supports", which is the only behaviour they had.
    algorithm: z.enum(['argon2id', 'scrypt']).optional(),
    iterations: z.number().int().positive(),
    memory: z.number().int().positive(),
    parallelism: z.number().int().positive(),
  }),
});

// ARCH-04 — The one TypeScript shape for a drawer, derived from the schema so the two
// cannot disagree. Re-exported from shared/types.ts for callers that import types there.
export type EncryptedDrawer = z.infer<typeof EncryptedDrawerSchema>;

// P2.2 — The whole-vault backup envelope (.clavis-vault). Each entry is a raw
// EncryptedDrawer; the store validates every entry with EncryptedDrawerSchema and
// the size/KDF/ciphertext bounds before writing anything. `drawers` is typed as
// unknown[] here so the store can reject a bad entry as a whole-vault failure
// instead of a partial parse.
export const VAULT_FORMAT = 'clavis-vault';
export const VAULT_VERSION = 1;
// Strict so a typo or unexpected field in a hand-edited or foreign file is refused
// instead of silently ignored.
export const VaultFileSchema = z
  .object({
    format: z.literal(VAULT_FORMAT),
    version: z.literal(VAULT_VERSION),
    exportedAt: z.number().int().nonnegative(),
    drawers: z.array(z.unknown()),
  })
  .strict();

// Settings file + IPC schemas. Main-process only: the renderer imports the Settings
// type from shared/types (type-only), never this module, so Zod stays out of the
// renderer bundle.
//
// The file is loaded per field (see main/settings.ts), so this schema is the field
// catalogue, not a whole-file gate. The IPC patch IS strict: an unknown key or a bad
// value is refused with VALIDATION_ERROR instead of being silently dropped.
export const SettingsSchema = z.object({
  locale: z.enum(['system', 'en', 'pt-PT']),
  idleLockMinutes: z.union([z.literal(1), z.literal(5), z.literal(15), z.literal('never')]),
});

export const SettingsPatchSchema = SettingsSchema.partial().strict();