import React from 'react';
import { t } from '../../i18n';
import { scorePasswordStrength } from '../../shared/password-policy';

interface PasswordStrengthMeterProps {
  password: string;
}

// SEC-08 — The meter and the gate read the SAME shared module, so the meter cannot
// contradict the gate: the score is 0 for an empty password and 1 or 2 for exactly
// the two states the app refuses, which makes "compliant ⇔ score ≥ 3" an invariant
// of one function instead of a coincidence between two. The score used to be derived
// in a component, from its own rules, and it disagreed with the gate in both
// directions — a 27-character lowercase passphrase read as "fair" while a 12-character
// mixed password read as "excellent".
//
// The COLOUR mapping stays in the renderer. The --strength-* values are CSS custom
// properties, and DESIGN.md rule 5 keeps a colour that only a `style` prop can carry
// in a token rather than in a Tailwind utility.
const STRENGTH_COLORS: Readonly<Record<number, string | undefined>> = {
  0: 'var(--border-default)',
  1: 'var(--strength-weak)',
  2: 'var(--strength-fair)',
  3: 'var(--strength-good)',
  4: 'var(--strength-strong)',
  5: 'var(--strength-excellent)',
};

// UX-02 — The meter's labels are catalogue keys, not strings. They were hardcoded
// Portuguese in a component whose every other string goes through t(), and the
// English catalogue never had them, so the meter was the one place in the app that
// could not be translated at all.
const STRENGTH_LABEL_KEYS: Readonly<Record<number, string | undefined>> = {
  1: 'label.strength_too_short',
  2: 'label.strength_too_simple',
  3: 'label.strength_good',
  4: 'label.strength_strong',
  5: 'label.strength_excellent',
};

function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps): React.JSX.Element | null {
  const score = scorePasswordStrength(password);
  if (score === 0) return null;
  const color = STRENGTH_COLORS[score] ?? 'var(--border-default)';
  const labelKey = STRENGTH_LABEL_KEYS[score];
  const label = labelKey === undefined ? '' : t(labelKey);

  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1 mb-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex-1 rounded"
            style={{
              height: '6px',
              backgroundColor: i < Math.min(score, 5) ? color : 'var(--border-default)',
            }}
          />
        ))}
      </div>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
  );
}

export default PasswordStrengthMeter;
