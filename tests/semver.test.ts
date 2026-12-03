import { describe, it, expect } from 'vitest';
import { isNewerVersion } from '../src/renderer/utils/semver';

// UX-15 — The update badge must appear only when the latest release is strictly newer
// than the installed version, comparing the numeric major.minor.patch core. A leading `v`
// and any pre-release suffix (`-beta`, `-rc.1`, …) are ignored for the comparison.
describe('isNewerVersion', () => {
  it('is true when the latest core is strictly greater', () => {
    expect(isNewerVersion('1.3.7', '1.3.6')).toBe(true);
    expect(isNewerVersion('1.4.0', '1.3.6')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.9.9')).toBe(true);
  });

  it('is false when the versions are equal', () => {
    expect(isNewerVersion('1.3.6', '1.3.6')).toBe(false);
  });

  it('is false for a downgrade', () => {
    expect(isNewerVersion('1.3.5', '1.3.6')).toBe(false);
    expect(isNewerVersion('1.2.0', '1.3.0')).toBe(false);
  });

  it('ignores a pre-release suffix on either side when the core is equal', () => {
    // `1.3.6-beta` is not newer than `1.3.6`, and `1.3.6` is not newer than `1.3.6-beta`:
    // the badge is about the release core, so a `-beta` difference alone never shows it.
    expect(isNewerVersion('1.3.6-beta', '1.3.6')).toBe(false);
    expect(isNewerVersion('1.3.6', '1.3.6-beta')).toBe(false);
    expect(isNewerVersion('1.3.6-rc.1', '1.3.6-beta')).toBe(false);
  });

  it('still detects a newer core when a pre-release suffix is present', () => {
    expect(isNewerVersion('1.3.7-beta', '1.3.6')).toBe(true);
    expect(isNewerVersion('v1.4.0', '1.3.6')).toBe(true);
  });

  it('strips a leading v from both sides', () => {
    expect(isNewerVersion('v1.3.7', 'v1.3.6')).toBe(true);
    expect(isNewerVersion('v1.3.6', '1.3.6')).toBe(false);
  });

  it('compares minor and patch numerically, not as strings', () => {
    // A string compare would order '1.10.0' before '1.9.0' ('1' < '9' at the minor digit);
    // the numeric core must read 10 > 9.
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(true);
    expect(isNewerVersion('1.3.10', '1.3.9')).toBe(true);
  });
});