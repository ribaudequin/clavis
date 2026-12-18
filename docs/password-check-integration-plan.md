# Integration plan — offline common-password check (Clavis)

## Status

**Implemented (2026-12-18) with option C — our own bundled list** (SecLists
`Pwdb_top-100000.txt`, 100,000 lines, MIT). Option A
(`fxa-common-password-list`, ~8.8 MB, MPL-2.0) and option B
(`common-password-checker`, ~143 KB, MIT, with a `postinstall` script) were
dropped. See "Implementation (option C)" below.

## Context

Clavis encrypts each "drawer" with AES-256-GCM, with the key derived from the
user's password via Argon2id (3 iterations, 256 MB memory, parallelism 4).
A dictionary attack test against ~70 weak/common passwords failed to crack a
real entry, confirming the Argon2id configuration is solid.

The password creation policy already implemented (`src/shared/password-policy.ts`):

- **Short path:** at least 12 characters, with at least 1 uppercase letter,
  1 lowercase letter, 1 digit, and 1 symbol.
- **Passphrase path:** at least 20 characters of any mix.

The two paths are alternatives; there is no separate "phrase mode" and no
space detection in the rule.

## Problem to solve

The rules above guarantee length/complexity, but don't prevent predictable
passwords that still satisfy the requirements — e.g. `Password1!` in the short
path, or `password password password` in the passphrase path. This kind of
password falls easily to a dictionary/mutation attack, regardless of how
strong Argon2id is.

## Goal

Add a **100% offline** check (no network calls) that rejects
passwords/phrases found in common/leaked password lists, while keeping the
existing length/complexity rules.

The option of using the public Have I Been Pwned API (k-anonymity model)
was dropped because it isn't offline — see "Alternatives considered" below.

## Options considered

| Option | Source | Size | Coverage | Licence | Result |
|---|---|---|---|---|---|
| A | npm `fxa-common-password-list` | ~8.8 MB | top ~1M | MPL-2.0 | dropped (licence, age) |
| B | npm `common-password-checker` | ~143 KB | small | MIT | dropped (`postinstall` script, old) |
| C | own list from SecLists (`Pwdb_top-100000.txt`) | ~870 KB source | top 100k | MIT | **chosen** |

## Implementation (option C)

- **List:** `src/shared/common-passwords.ts` — generated from SecLists
  `Passwords/Common-Credentials/Pwdb_top-100000.txt` (100,000 lines, 95,667
  unique after lowercasing), bundled in the app, loaded lazily into a `Set` on
  the first check. No network, no npm dependency.
- **Licence:** SecLists is MIT; its notice is in `THIRD-PARTY-NOTICES.md`.
- **API** in `src/shared/password-policy.ts`:
  - `validateVaultPassword(password)` → `{ valid, reason? }`, synchronous.
    Reasons: `'too_short'` (length/class), `'common'`, `'repeated'`.
  - `isPasswordCompliant(password)` stays the boolean gate, now a wrapper.
  - `isCommonPassword(password)` — case-insensitive exact match.
  - `hasRepeatedCommonWord(password)` — phrase of one common word repeated
    (`password password password`).
  - `scorePasswordStrength` caps a common/repeated password at 2 so the meter
    still agrees with the gate (`compliant ⇔ score ≥ 3`).
- **Enforcement:** `CreateDrawerSchema` and `createDrawer` still go through
  `isPasswordCompliant`; `CreateDrawerModal` calls the same shared module
  before submitting.
- **Bundle:** the list stays inline in the lazy `CreateDrawerModal` chunk (~799 kB
  minified / ~406 kB gzip), loaded only when the modal opens. `vite.config.mts`
  sets `chunkSizeWarningLimit: 900` with a comment; a separate asset was rejected
  because it would need async loading and risks `file://`/CSP fetch issues.
- **Feedback:** new `ErrorCode.PASSWORD_TOO_COMMON` with `msg.password_too_common`
  / `error.password_too_common` in both locales (en, pt-PT). The IPC handler
  maps `common`/`repeated` to that code and keeps `PASSWORD_TOO_SHORT` for
  length/class failures. The check blocks the submit.

## Test cases

| Input | Expected |
|---|---|
| `Al#kS3!kSj0xX` (14 chars, 4 classes, in list) | rejected (`common`) |
| `PASSWORD1` | rejected (`common`, case-insensitive) |
| `qwertyuiop1234567890` (20 chars, in list) | rejected (`common`) |
| `Xk9#mQ2vL8pZ` | accepted |
| `abc` | rejected (`too_short`) |
| `password password password` | rejected (`repeated`) |
| `correct horse battery staple` | accepted |
| `zebracrossing zebracrossing zebracrossing` | accepted (word not in list) |

Note: `Password123!` from the earlier draft is **not** in the Pwdb 100,000
list, so it is not a valid rejection fixture for this list.

## Known limitations

- Covers the top 100,000 list entries only; a mutated or rarer common password
  can pass.
- Lists contain real leaked passwords and rarely contain spaces, hence the
  repeated-word heuristic.
- The list is static until regenerated from a newer SecLists release.

## Alternatives considered and dropped

- **Option A (`fxa-common-password-list`):** ~8.8 MB and MPL-2.0 (the project
  is MIT); package not updated since 2022.
- **Option B (`common-password-checker`):** small MIT list, but a `postinstall`
  script runs code at install time and the list is limited.
- **Have I Been Pwned API (k-anonymity):** technically solid and
  privacy-preserving (only sends 5 characters of the SHA-1 hash), but
  depends on network access — doesn't meet the 100%-offline requirement.
