// P2.4 — Password / numeric-code generator for the create-drawer form.
//
// The generator is a pure utility in the renderer: it never logs, sends or
// stores the value it produces. Randomness comes from crypto.getRandomValues
// with rejection sampling (no Math.random, no modulo bias). Every candidate is
// checked with the shared isPasswordCompliant predicate before it is returned,
// so the form can never be filled with a value the policy would refuse.
import { isPasswordCompliant } from '../../shared/password-policy';

export type GeneratedSecretKind = 'password' | 'numeric-code';

export const GENERATED_PASSWORD_LENGTH = 20;
export const GENERATED_NUMERIC_CODE_LENGTH = 20;

const PASSWORD_GROUPS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digit: '0123456789',
  symbol: '!@#$%^&*()-_=+[]{};:,.?/',
} as const;

const DIGITS = PASSWORD_GROUPS.digit;

// 2^32 — the range of one Uint32 value.
const UINT32_RANGE = 0x1_0000_0000;
const MAX_COMPLIANCE_ATTEMPTS = 10;

/**
 * Uniform random integer in [0, maxExclusive).
 *
 * Rejection sampling: a value in the final partial block (the tail that would
 * make the modulo unfair) is discarded and drawn again. `maxExclusive` must be
 * positive and fit in a Uint32 range.
 */
function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > UINT32_RANGE) {
    throw new RangeError(`randomInt: invalid bound ${maxExclusive}`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0];
    if (value < limit) return value % maxExclusive;
  }
}

function pick(chars: string): string {
  return chars[randomInt(chars.length)];
}

/** 20 characters with at least one upper, lower, digit and symbol. */
function generatePassword(): string {
  const groups = Object.values(PASSWORD_GROUPS);
  const all = groups.join('');
  const chars: string[] = groups.map((group) => pick(group));
  while (chars.length < GENERATED_PASSWORD_LENGTH) {
    chars.push(pick(all));
  }
  // Fisher–Yates shuffle, so the guaranteed characters are not always first.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** 20 digits — accepted by the passphrase branch of the policy (length ≥ 20). */
function generateNumericCode(): string {
  let code = '';
  for (let i = 0; i < GENERATED_NUMERIC_CODE_LENGTH; i += 1) {
    code += pick(DIGITS);
  }
  return code;
}

/**
 * Returns a generated secret of the requested kind that passes the shared
 * password policy. Throws if no compliant value could be produced (practically
 * unreachable, and the caller reports it to the user instead of filling the form).
 */
export function generateSecret(kind: GeneratedSecretKind): string {
  for (let attempt = 0; attempt < MAX_COMPLIANCE_ATTEMPTS; attempt += 1) {
    const candidate = kind === 'numeric-code' ? generateNumericCode() : generatePassword();
    if (isPasswordCompliant(candidate)) return candidate;
  }
  throw new Error('Could not generate a compliant secret');
}
