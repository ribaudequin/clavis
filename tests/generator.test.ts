import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  generateSecret,
  GENERATED_PASSWORD_LENGTH,
  GENERATED_NUMERIC_CODE_LENGTH,
} from '../src/renderer/utils/generator';
import { REQUIRED_PASSWORD_CLASSES, isPasswordCompliant } from '../src/shared/password-policy';

// P2.4 — The generator must produce strong, policy-compliant secrets with
// unbiased randomness. These tests pin the format, the character classes, the
// compliance guarantee, the use of crypto.getRandomValues with rejection
// sampling, and the runtime check against the shared policy.
describe('generateSecret — password', () => {
  it('produces a 20-character password with all four character classes', () => {
    for (let i = 0; i < 50; i += 1) {
      const value = generateSecret('password');
      expect(value).toHaveLength(GENERATED_PASSWORD_LENGTH);
      for (const [name, pattern] of Object.entries(REQUIRED_PASSWORD_CLASSES)) {
        expect({ i, name, present: pattern.test(value) }).toEqual({ i, name, present: true });
      }
    }
  });

  it('always passes the shared password policy', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(isPasswordCompliant(generateSecret('password'))).toBe(true);
    }
  });

  it('produces different values on successive calls', () => {
    const values = new Set(Array.from({ length: 20 }, () => generateSecret('password')));
    expect(values.size).toBeGreaterThan(1);
  });
});

describe('generateSecret — numeric code', () => {
  it('produces exactly 20 digits', () => {
    for (let i = 0; i < 50; i += 1) {
      const value = generateSecret('numeric-code');
      expect(value).toHaveLength(GENERATED_NUMERIC_CODE_LENGTH);
      expect(value).toMatch(/^\d{20}$/);
    }
  });

  it('always passes the shared password policy (passphrase branch)', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(isPasswordCompliant(generateSecret('numeric-code'))).toBe(true);
    }
  });
});

describe('generateSecret — randomness', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws from crypto.getRandomValues, not Math.random', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const mathRandom = vi.spyOn(Math, 'random');

    generateSecret('password');

    expect(spy).toHaveBeenCalled();
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('rejects a value from the biased tail and draws again', () => {
    // For a 10-value digit alphabet the unbiased limit is 2^32 - 6; 0xFFFFFFFF
    // falls in the discarded tail and must be redrawn. The second draw is 7.
    const draws = [0xffffffff, 7];
    let call = 0;
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(((
      array: Uint32Array,
    ) => {
      array[0] = draws[call] ?? 0;
      call += 1;
      return array;
    }) as typeof crypto.getRandomValues);

    const code = generateSecret('numeric-code');

    // First digit: one rejected draw + one accepted draw; then 19 accepted draws.
    expect(spy).toHaveBeenCalledTimes(1 + GENERATED_NUMERIC_CODE_LENGTH);
    expect(code[0]).toBe('7');
    expect(code.slice(1)).toBe('0'.repeat(GENERATED_NUMERIC_CODE_LENGTH - 1));
  });
});

describe('generateSecret — runtime compliance check', () => {
  afterEach(() => {
    vi.doUnmock('../src/shared/password-policy');
    vi.resetModules();
  });

  it('refuses to return a candidate the shared policy rejects', async () => {
    vi.resetModules();
    vi.doMock('../src/shared/password-policy', async (importActual) => {
      const actual = await importActual<Record<string, unknown>>();
      return { ...actual, isPasswordCompliant: () => false };
    });

    const { generateSecret: generate } = await import('../src/renderer/utils/generator');
    expect(() => generate('password')).toThrow();
  });
});
