import { z } from 'zod';
import { MAX_CONTENT_CODE_POINTS } from '../shared/limits.js';
import { isPasswordCompliant, describePasswordPolicy } from '../shared/password-policy.js';

// ARCH-04 — EncryptedDrawerSchema (and its isBoundedIconData helper) moved to
// shared/schemas.ts, the single source of truth for the drawer shape. The operation
// schemas below stay here: they belong to the IPC channels that use them.

// The policy is a refine, not a .min()/.regex chain: a violation has to arrive at the
// IPC layer as a Zod issue on `password` that can be classified by path, and a chain of
// built-in checks would raise four or five issues with four or five unrelated codes
// (`too_small`, `invalid_string`) and no single one meaning "password policy".
export const CreateDrawerSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255, 'Title too long'),
  password: z
    .string()
    .max(128, 'Password too long')
    .refine(isPasswordCompliant, { message: describePasswordPolicy() }),
});

export const UnlockDrawerSchema = z.object({
  id: z.string().uuid('Invalid drawer ID'),
  password: z.string().min(1, 'Password is required').max(128, 'Password too long'),
});

// Sanity bounds only — the strong policy is a create-time rule, and both of these
// schemas are read as "what may arrive" rather than "what a new password must be".
// A save can only re-use the password that already opens the drawer (the change
// path has its own schema and re-encrypts), and drawers created before the
// 12-character rule still open with 8-character passwords. Enforcing the policy here
// would strand exactly those users: they could unlock a drawer and then not save it,
// which is SEC-02 reopening. Unlock has the same reason from the other side — a legacy
// password has to get as far as the store to be tried.
export const SaveDrawerSchema = z.object({
  id: z.string().uuid('Invalid drawer ID'),
  password: z.string().min(1, 'Password is required').max(128, 'Password too long'),
  title: z.string().min(1, 'Title is required').max(255, 'Title too long'),
  // The cap is in code points, not bytes — Zod's .max() folds surrogate pairs, so this
  // admits up to 4x MAX_PLAINTEXT_BYTES of UTF-8 text. The byte cap lives in
  // encrypt() (SAV-01). Main-process log text only: the renderer translates on
  // ErrorCode, not on this string.
  content: z.string().max(MAX_CONTENT_CODE_POINTS, `Content too large (max ${MAX_CONTENT_CODE_POINTS.toLocaleString('en-US')} code points)`),
});

export const SAME_PASSWORD_MESSAGE = 'New password must be different from the current password';

export const ChangeDrawerPasswordSchema = z
  .object({
    id: z.string().uuid('Invalid drawer ID'),
    currentPassword: z.string().min(1, 'Current password is required').max(128, 'Password too long'),
    newPassword: z
      .string()
      .max(128, 'Password too long')
      .refine(isPasswordCompliant, { message: describePasswordPolicy() }),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword === data.currentPassword) {
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: SAME_PASSWORD_MESSAGE });
    }
  });

export const DeleteDrawerSchema = z.object({
  id: z.string().uuid('Invalid drawer ID'),
});

// UX-08 — The delay query needs the drawer id and nothing else. It repeats
// DeleteDrawerSchema's shape on purpose: that schema belongs to the delete path,
// and a schema named after the operation that uses it is worth more here than a
// shared constant would be.
export const DrawerIdSchema = z.object({
  id: z.string().uuid('Invalid drawer ID'),
});

export const ExportDrawerSchema = z.object({
  id: z.string().uuid('Invalid drawer ID'),
});

export const ImportDrawerSchema = z.object({
  token: z.string().uuid('Invalid import token'),
});

// P2.2 — The vault import uses the same one-shot dialog token as a drawer import.
export const ImportVaultSchema = z.object({
  token: z.string().uuid('Invalid import token'),
});

// P1.2 — Text handed to the clipboard. Same code-point ceiling as drawer content:
// the only text the app copies is drawer content, and an empty string must not
// overwrite the user's clipboard.
export const CopySecretSchema = z.object({
  text: z.string().min(1, 'Text is required').max(MAX_CONTENT_CODE_POINTS, 'Text too large'),
});

export type CreateDrawerInput = z.infer<typeof CreateDrawerSchema>;
export type UnlockDrawerInput = z.infer<typeof UnlockDrawerSchema>;
export type SaveDrawerInput = z.infer<typeof SaveDrawerSchema>;
export type ChangeDrawerPasswordInput = z.infer<typeof ChangeDrawerPasswordSchema>;
export type DeleteDrawerInput = z.infer<typeof DeleteDrawerSchema>;
export type ExportDrawerInput = z.infer<typeof ExportDrawerSchema>;
export type ImportDrawerInput = z.infer<typeof ImportDrawerSchema>;
export type ImportVaultInput = z.infer<typeof ImportVaultSchema>;
export type CopySecretInput = z.infer<typeof CopySecretSchema>;