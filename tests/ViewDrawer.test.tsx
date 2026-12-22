// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act, within } from '@testing-library/react';

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});
afterEach(() => cleanup());

vi.mock('../src/renderer/hooks/useFocusTrap', () => ({ useFocusTrap: () => {} }));
vi.mock('../src/renderer/hooks/useModalKeyboard', () => ({ useModalKeyboard: () => {} }));
// The ceilings are mocked for two reasons, both stated below: 90% and 100% become
// reachable with three-digit strings instead of ten-megabyte ones, and the two are given
// *different* values so a swap between the unit the character counter reports and the
// unit the byte counter reports cannot hide behind them being equal in the real module.
//
// countCodePoints comes from the real module, not from a copy. Reimplementing it here
// (HYG-21 sub-item 4) meant the tests verified the mock's arithmetic and the component
// could regress to a grapheme counter with every assertion still green.
vi.mock('../src/shared/limits', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/limits')>();
  return {
    ...actual,
    MAX_CONTENT_CODE_POINTS: 2_000,
    MAX_PLAINTEXT_BYTES: 1_000,
  };
});
import ViewDrawer, { CONTENT_COUNTER_DEBOUNCE_MS } from '../src/renderer/pages/ViewDrawer';
import { ErrorCode, Result } from '../src/shared/types';
import { MAX_CONTENT_CODE_POINTS, MAX_PLAINTEXT_BYTES } from '../src/shared/limits';
import { translations } from '../src/i18n';
import { toast } from 'react-hot-toast';

vi.mock('react-hot-toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const BACK_BUTTON = /←\s*(back|voltar)/i;
const SAVE_AND_LEAVE = /save and leave|guardar e sair/i;
const DISCARD_AND_LEAVE = /discard and leave|descartar e sair/i;
const CANCEL = /^(cancel|cancelar)$/i;
const SAVE_DRAWER = /save drawer|guardar e voltar/i;
const UNSAVED_TITLE = /unsaved changes|alterações por guardar/i;

const okSave = async (): Promise<Result<void>> => ({ ok: true, data: undefined });
const okDelete = async (): Promise<Result<void>> => ({ ok: true, data: undefined });
const okCopy = async (): Promise<Result<void>> => ({ ok: true, data: undefined });

function renderDrawer(overrides: Partial<React.ComponentProps<typeof ViewDrawer>> = {}) {
  const props = {
    drawerId: '1',
    password: 'pw',
    initialTitle: 'My Drawer',
    initialContent: 'Hello',
    onSave: vi.fn(okSave),
    onChangePassword: vi.fn(async (): Promise<Result<void>> => ({ ok: true, data: undefined })),
    onPasswordChanged: vi.fn(),
    onDelete: vi.fn(okDelete),
    onLocked: vi.fn(),
    onVerifyPassword: vi.fn(async (): Promise<Result<boolean>> => ({ ok: true, data: true })),
    onCopy: vi.fn(okCopy),
    onBack: vi.fn(),
    ...overrides,
  } as React.ComponentProps<typeof ViewDrawer>;
  const view = render(<ViewDrawer {...props} />);
  return { ...view, props };
}

describe('ViewDrawer', () => {
  it('renders title and content inputs', () => {
    renderDrawer();
    expect(screen.getByDisplayValue('My Drawer')).toBeTruthy();
    expect(screen.getByDisplayValue('Hello')).toBeTruthy();
  });

  it('calls onBack when back clicked', () => {
    const onBack = vi.fn();
    renderDrawer({ onBack });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    expect(onBack).toHaveBeenCalled();
  });

  it('calls onSave with updated data', async () => {
    const onSave = vi.fn(okSave);
    renderDrawer({ initialTitle: 'T', initialContent: 'C', onSave });
    fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Updated' } });
    fireEvent.change(screen.getByDisplayValue('C'), { target: { value: 'Updated content' } });
    await fireEvent.click(screen.getByRole('button', { name: SAVE_DRAWER }));
    expect(onSave).toHaveBeenCalledWith('1', 'pw', 'Updated', 'Updated content');
  });

  it('shows delete button', () => {
    renderDrawer({ initialTitle: 'Del', initialContent: '' });
    expect(screen.getByRole('button', { name: /delete drawer|eliminar gaveta/i })).toBeTruthy();
  });

  it('copies the current content through onCopy and confirms with a toast', async () => {
    const onCopy = vi.fn(okCopy);
    renderDrawer({ initialContent: 'Secret content', onCopy });
    fireEvent.click(screen.getByRole('button', { name: /copiar conteúdo|copy content/i }));
    await waitFor(() => expect(onCopy).toHaveBeenCalledWith('Secret content'));
    expect(toast.success).toHaveBeenCalledWith(translations['en']['msg.content_copied']);
  });

  it('reports a refused copy instead of claiming success', async () => {
    const onCopy = vi.fn(async (): Promise<Result<void>> => ({
      ok: false,
      error: { code: ErrorCode.WRITE_FAILED, message: 'Failed to copy secret' },
    }));
    renderDrawer({ initialContent: 'Secret content', onCopy });
    fireEvent.click(screen.getByRole('button', { name: /copiar conteúdo|copy content/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('reports a thrown copy call as a failed copy', async () => {
    const onCopy = vi.fn(async (): Promise<Result<void>> => {
      throw new Error('bridge closed');
    });
    renderDrawer({ initialContent: 'Secret content', onCopy });
    fireEvent.click(screen.getByRole('button', { name: /copiar conteúdo|copy content/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(translations['en']['msg.copy_failed']));
  });

  it('disables the copy button while saving', async () => {
    const onSave = vi.fn(() => new Promise<Result<void>>(() => {}));
    renderDrawer({ initialTitle: 'T', initialContent: 'C', onSave });
    fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: SAVE_DRAWER }));
    const copyButton = screen.getByRole('button', { name: /copiar conteúdo|copy content/i }) as HTMLButtonElement;
    expect(copyButton.disabled).toBe(true);
  });

  it('opens the change-password dialog and uses the new password for later saves', async () => {
    const onChangePassword = vi.fn(async (): Promise<Result<void>> => ({ ok: true, data: undefined }));
    const onPasswordChanged = vi.fn();
    const onSave = vi.fn(okSave);
    renderDrawer({ onChangePassword, onPasswordChanged, onSave, initialTitle: 'T', initialContent: 'C' });

    fireEvent.click(screen.getByRole('button', { name: /alterar palavra-passe|change password/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/palavra-passe atual|current password/i), { target: { value: 'Old!Password123' } });
    fireEvent.change(screen.getByLabelText(/^nova palavra-passe$|^new password$/i), { target: { value: 'New!Password456' } });
    fireEvent.change(screen.getByLabelText(/confirmar palavra-passe|confirm password/i), { target: { value: 'New!Password456' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^alterar palavra-passe$|^change password$/i }));

    await waitFor(() => expect(onPasswordChanged).toHaveBeenCalledWith('New!Password456'));
    expect(onChangePassword).toHaveBeenCalledWith('1', 'Old!Password123', 'New!Password456');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Updated' } });
    await fireEvent.click(screen.getByRole('button', { name: SAVE_DRAWER }));
    expect(onSave).toHaveBeenCalledWith('1', 'New!Password456', 'Updated', 'C');
  });

  it('disables the change-password action while saving', async () => {
    const onSave = vi.fn(() => new Promise<Result<void>>(() => {}));
    renderDrawer({ initialTitle: 'T', initialContent: 'C', onSave });
    fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: SAVE_DRAWER }));
    const changeButton = screen.getByRole('button', { name: /alterar palavra-passe|change password/i }) as HTMLButtonElement;
    expect(changeButton.disabled).toBe(true);
  });

  it('leaves straight away on back when the content is clean', () => {
    const { props } = renderDrawer();
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks before leaving when the title was edited', () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    expect(props.onBack).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('heading', { name: UNSAVED_TITLE })).toBeTruthy();
  });

  it('asks before leaving when only the content was edited', () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('Hello'), { target: { value: 'Edited content' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    expect(props.onBack).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('discards the edits and leaves when "discard and leave" is chosen', () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: DISCARD_AND_LEAVE }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('saves the edits and leaves when "save and leave" is chosen', async () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited' } });
    fireEvent.change(screen.getByDisplayValue('Hello'), { target: { value: 'Edited content' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: SAVE_AND_LEAVE }));

    await waitFor(() => expect(props.onBack).toHaveBeenCalledTimes(1));
    expect(props.onSave).toHaveBeenCalledWith('1', 'pw', 'Edited', 'Edited content');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the dialog without leaving or saving when cancelled', () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CANCEL }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onBack).not.toHaveBeenCalled();
    expect(props.onSave).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Edited')).toBeTruthy();
  });

  it('leaves straight away once the edit is reverted to the original value', () => {
    const { props } = renderDrawer();
    fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited' } });
    fireEvent.change(screen.getByDisplayValue('Edited'), { target: { value: 'My Drawer' } });
    fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calls handleSave when Ctrl+S is pressed on the main area', () => {
    const onSave = vi.fn(okSave);
    renderDrawer({ initialTitle: 'T', initialContent: 'C', onSave });
    fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Updated' } });
    // Ctrl+S (metaKey covers Command on macOS)
    fireEvent.keyDown(screen.getByRole('main'), { ctrlKey: true, metaKey: true, key: 's' });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('1', 'pw', 'Updated', 'C');
  });

  // SAV-01 in the UI: the counter compares against the code-point cap while the save is
  // refused by the byte cap, so the number the drawer is judged on has to be the number
  // the byte cap measures. Everything below asserts the rendered copy verbatim, so the
  // locale is pinned rather than inherited (t() short-circuits to English under CI).
  describe('capacity counter', () => {
    const ORIGINAL_LANGUAGE = window.navigator.language;
    // 'O' + 'l' + U+00E1 (2 bytes) + ' ' + U+1F600 (4 bytes, 1 code point, 2 UTF-16
    // units) + ' ' + 'a' + U+0303 (2 bytes, 2 code points, 1 grapheme) = 8 code points
    // and 13 bytes. Escapes, not literals: an invisible combining mark typed straight
    // into the source is a character nobody reviewing the diff can see.
    const MIXED = 'Ol\u00e1 \u{1F600} a\u0303';
    const MIXED_CODE_POINTS = 8;
    const MIXED_BYTES = 13;

    // Independent of the component's formatNumber(), on purpose: asserting the source's
    // own formatter against itself proves nothing. beforeEach pins en-US, and the locale
    // follows the system language and nothing else (HYG-23), so 'en' is what the
    // component formats with.
    const en = (n: number): string => new Intl.NumberFormat('en').format(n);
    const pt = (n: number): string => new Intl.NumberFormat('pt-PT').format(n);

    // The at-limit line is interpolated out of the dictionary rather than typed out, on
    // purpose. It used to be hardcoded here as "Limit: {b} / {max} bytes."; 0.6.0-beta
    // reworded it to "Save blocked — BYTE limit: ...", two tests failed, and they were
    // skipped instead of fixed — which left the negative guards below matching nothing
    // at all (they anchored on "^Limit:", a prefix that no longer exists, so they passed
    // even with the line rendering on every keystroke). Reading the template keeps every
    // assertion below honest through a reword: the only way they pass is if the line is
    // actually shown, or actually absent.
    const atLimitText = (locale: 'en' | 'pt-PT', b: number, max: number): string =>
      translations[locale]['label.at_limit']
        .replace('{b}', locale === 'pt-PT' ? pt(b) : en(b))
        .replace('{max}', locale === 'pt-PT' ? pt(max) : en(max));

    function setLanguage(lang: string): void {
      Object.defineProperty(window.navigator, 'language', { value: lang, configurable: true });
    }

    // The bar is the only element carrying one of these three classes.
    function capacityBar(container: HTMLElement): HTMLElement {
      const bar = container.querySelector<HTMLElement>('.bg-green-500, .bg-amber-500, .bg-red-600');
      if (!bar) throw new Error('capacity bar not found');
      return bar;
    }

    beforeEach(() => {
      setLanguage('en-US');
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      setLanguage(ORIGINAL_LANGUAGE);
    });

    // A mistyped mock lands on the test, not the source, and produces a green run that
    // proves nothing: if this factory ever stops applying, every other test below still
    // passes while asserting nothing about the component.
    it('runs against the mocked ceilings the thresholds are computed from', () => {
      expect({ codePoints: MAX_CONTENT_CODE_POINTS, bytes: MAX_PLAINTEXT_BYTES }).toEqual({
        codePoints: 2_000,
        bytes: 1_000,
      });
    });

    // The mock above spreads the real module, so this asserts the component is
    // counting with the shipped function rather than a copy that drifted from it.
    it('counts with the real countCodePoints, not a local reimplementation', async () => {
      const actual = await vi.importActual<typeof import('../src/shared/limits')>('../src/shared/limits');
      const iterator = vi.spyOn(String.prototype, Symbol.iterator);
      try {
        expect(actual.countCodePoints('a\u{1F600}b')).toBe(3);
        expect(iterator).not.toHaveBeenCalled();
      } finally {
        iterator.mockRestore();
      }
    });

    it('shows the character and byte counts for text whose two units disagree', () => {
      renderDrawer({ initialContent: MIXED });
      expect(screen.getByText(new RegExp(`^${MIXED_CODE_POINTS} characters$`))).toBeTruthy();
      expect(screen.getByText(new RegExp(`^${MIXED_BYTES} / ${en(MAX_PLAINTEXT_BYTES)} `))).toBeTruthy();
    });

    it('counts code points, not grapheme clusters', () => {
      // Both inputs are 2 code points and 1 grapheme, so counting grapheme clusters —
      // which is what this component used to do — lands on a different number than the
      // code-point count the save schema enforces.
      const cases: { input: string; codePoints: number; graphemes: number }[] = [
        { input: 'a\u0303', codePoints: 2, graphemes: 1 },
        { input: '\u{1F1E7}\u{1F1F9}', codePoints: 2, graphemes: 1 },
      ];
      for (const { input, codePoints, graphemes } of cases) {
        cleanup();
        renderDrawer({ initialContent: input });
        const counter = screen.getByText(/^\d+ characters$/);
        const shown = Number((counter.textContent ?? '').split(' ')[0]);
        expect({ input, shown, codePoints, differsFromGraphemes: shown !== graphemes }).toEqual({
          input,
          shown: codePoints,
          codePoints,
          differsFromGraphemes: true,
        });
      }
    });

    // The code-point ceiling can never refuse a save: every code point costs 1-4 UTF-8
    // bytes, so passing the byte cap implies passing it. Only the byte counter is a limit.
    it('gives the ceiling to the byte counter only, and shows characters as a bare count', () => {
      renderDrawer({ initialContent: 'x'.repeat(10) });
      expect(screen.getByText(/^10 characters$/)).toBeTruthy();
      expect(screen.getByText(new RegExp(`^10 / ${en(MAX_PLAINTEXT_BYTES)} bytes$`))).toBeTruthy();
      expect(screen.queryByText(new RegExp(`${en(MAX_CONTENT_CODE_POINTS)}`))).toBeNull();
    });

    // The old layout put both counters against a ceiling, so a note in accented
    // Portuguese read "half full" beside a full red bar. The character count must never
    // carry the risk colouring that the byte count does.
    it('escalates the byte count but never the character count', () => {
      const { unmount } = renderDrawer({ initialContent: 'x'.repeat(10) });
      expect(screen.getByText(/^10 characters$/).className).not.toContain('text-amber-700');
      expect(screen.getByText(/bytes$/).className).not.toContain('text-amber-700');

      for (const n of [900, MAX_PLAINTEXT_BYTES]) {
        unmount();
        renderDrawer({ initialContent: 'x'.repeat(n) });
        expect(screen.getByText(new RegExp(`^${en(n)} characters$`)).className).not.toContain('text-amber-700');
        expect(screen.getByText(new RegExp(`^${en(n)} / ${en(MAX_PLAINTEXT_BYTES)} bytes$`)).className).toContain('text-amber-700');
      }
    });

    it('shows the byte percentage next to the bar, rounded', () => {
      const { container, unmount } = renderDrawer({ initialContent: 'x'.repeat(445) });
      expect(screen.getByText('45%')).toBeTruthy();
      expect(capacityBar(container).style.width).toBe('45%');
      unmount();
      renderDrawer({ initialContent: 'x'.repeat(5) });
      expect(screen.getByText('1%')).toBeTruthy();

      // Rounding pinned from both sides. At exactly 44.5% round() and ceil() agree, so a
      // single boundary case cannot tell them apart: 44.1% separates round from ceil and
      // 44.9% separates round from floor.
      for (const [bytes, expected] of [[441, '44%'], [449, '45%']] as const) {
        cleanup();
        const view = renderDrawer({ initialContent: 'x'.repeat(bytes) });
        expect({ bytes, label: screen.getByText(expected).textContent, width: capacityBar(view.container).style.width })
          .toEqual({ bytes, label: expected, width: expected });
      }
      renderDrawer({ initialContent: 'x'.repeat(MAX_PLAINTEXT_BYTES) });
      expect(screen.getByText('100%')).toBeTruthy();
    });

    it('exposes the capacity bar as a labelled progressbar with no inline height/radius', () => {
      // UX-13 — The fill is a real progressbar with an accessible name and value, and the
      // static height/borderRadius moved to classes: only the dynamic width stays inline.
      const { container } = renderDrawer({ initialContent: 'x'.repeat(445) });
      const bar = capacityBar(container);
      expect(bar.getAttribute('role')).toBe('progressbar');
      expect(bar.getAttribute('aria-valuenow')).toBe('45');
      expect(bar.getAttribute('aria-valuemin')).toBe('0');
      expect(bar.getAttribute('aria-valuemax')).toBe('100');
      expect(bar.getAttribute('aria-label')).toBe(translations['en']['label.capacity']);
      expect(bar.className).toContain('h-full');
      expect(bar.className).toContain('rounded-full');
      expect(bar.style.height).toBe('');
      expect(bar.style.borderRadius).toBe('');
      expect(bar.style.width).toBe('45%');
    });

    it('keeps the bar green below 90% of the byte ceiling and stays silent about the limit', () => {
      const { container } = renderDrawer({ initialContent: 'x'.repeat(890) });
      expect(capacityBar(container).className).toContain('bg-green-500');
      expect(capacityBar(container).style.width).toBe('89%');
      expect(screen.queryByText(atLimitText('en', 890, MAX_PLAINTEXT_BYTES))).toBeNull();
      expect(screen.getByText(new RegExp(`^${en(890)} / ${en(MAX_PLAINTEXT_BYTES)} bytes$`)).className).not.toContain('text-amber-700');
    });

    it('turns the bar and the counters amber at 90% of the byte ceiling', () => {
      const { container } = renderDrawer({ initialContent: 'x'.repeat(900) });
      expect(capacityBar(container).className).toContain('bg-amber-500');
      expect(capacityBar(container).style.width).toBe('90%');
      expect(screen.getByText(new RegExp(`^${en(900)} / ${en(MAX_PLAINTEXT_BYTES)} bytes$`)).className).toContain('text-amber-700');
      expect(screen.queryByText(atLimitText('en', 900, MAX_PLAINTEXT_BYTES))).toBeNull();
    });

    it('turns the bar red at the byte ceiling and reveals the limit line', () => {
      const { container } = renderDrawer({ initialContent: 'x'.repeat(MAX_PLAINTEXT_BYTES) });
      expect(capacityBar(container).className).toContain('bg-red-600');
      expect(capacityBar(container).style.width).toBe('100%');
      const limitLine = screen.getByText(atLimitText('en', MAX_PLAINTEXT_BYTES, MAX_PLAINTEXT_BYTES));
      expect(limitLine.className).toContain('text-red-600');
    });

    // The locale decides the digit grouping, and it is NOT a detail: pt-PT writes
    // 4-digit numbers bare ("2000") and groups from 5 digits up ("10 000 000"), while en
    // groups at 4 ("2,000"). Read textContent raw on purpose — getByText's normaliser
    // collapses \s+, and \s matches U+00A0, so a normaliser-blind assertion would pass
    // on a plain space and pin nothing about the separator.
    it('groups the digits for the active locale rather than printing them bare', () => {
      // The LIVE count has to cross the grouping boundary too, not just the ceiling: at
      // 1, 2, 8 or 10 characters formatNumber(n) and String(n) are the same string, so a
      // mutation swapping one for the other stays green. 2000 crosses it in en.
      renderDrawer({ initialContent: 'x'.repeat(2000) });
      expect(screen.getByText(/characters$/).textContent).toBe(`${en(2000)} characters`);

      cleanup();
      renderDrawer({ initialContent: 'x' });
      expect(screen.getByText(/characters?$/).textContent).toBe('1 character');

      cleanup();
      setLanguage('pt-PT');
      renderDrawer({ initialContent: 'x'.repeat(2000) });
      expect(screen.getByText(/caracteres$/).textContent).toBe('2000 caracteres');

      cleanup();
      renderDrawer({ initialContent: 'x' });
      expect(screen.getByText(/caracteres?$/).textContent).toBe('1 caractere');

      cleanup();
      setLanguage('en-US');
      renderDrawer({ initialContent: 'x' });
      expect(screen.getByText(/characters?$/).textContent).toBe('1 character');
    });

    // The value the user actually reads at the real ceiling, formatted by the platform for
    // each locale. Measured on this box's ICU: pt-PT uses U+00A0, en uses a comma.
    it('formats the real 10 MB ceiling with the locale separator, verified per locale', () => {
      expect({
        'pt-PT': new Intl.NumberFormat('pt-PT').format(10_000_000),
        en: new Intl.NumberFormat('en').format(10_000_000),
      }).toEqual({ 'pt-PT': '10\u00a0000\u00a0000', en: '10,000,000' });
    });

    it('interpolates the byte ceiling into the limit line, in both locales', () => {
      const { unmount } = renderDrawer({ initialContent: 'x'.repeat(MAX_PLAINTEXT_BYTES) });
      expect(screen.getByText(atLimitText('en', MAX_PLAINTEXT_BYTES, MAX_PLAINTEXT_BYTES))).toBeTruthy();
      unmount();
      setLanguage('pt-PT');
      renderDrawer({ initialContent: 'x'.repeat(MAX_PLAINTEXT_BYTES) });
      // The pt-PT template is a different sentence, not a translation of the prefix:
      // "Guardar bloqueado — limite de BYTES: ...". Reading both out of the dictionary is
      // what keeps this a two-locale assertion rather than a guess about pt-PT wording.
      expect(screen.getByText(atLimitText('pt-PT', MAX_PLAINTEXT_BYTES, MAX_PLAINTEXT_BYTES))).toBeTruthy();
    });

    it('takes the ceiling out of the dictionaries so it cannot drift from the constant', () => {
      for (const locale of ['pt-PT', 'en'] as const) {
        const atLimit = translations[locale]['label.at_limit'];
        // No digits at all: the template cannot name a number it does not interpolate.
        expect({ locale, hasDigits: /\d/.test(atLimit), usesMax: atLimit.includes('{max}') }).toEqual({
          locale,
          hasDigits: false,
          usesMax: true,
        });
        // The character count carries no ceiling at all, so it must not even have the
        // placeholder: a stray {max} here is how the misleading "half full" came back.
        // UX-11 split the count into a singular and a plural key; neither may carry {max}.
        expect({
          locale,
          usesMax:
            translations[locale]['label.characters_one'].includes('{max}') ||
            translations[locale]['label.characters_other'].includes('{max}'),
          bytesUsesMax: translations[locale]['label.bytes'].includes('{max}'),
        }).toEqual({ locale, usesMax: false, bytesUsesMax: true });
        expect({ locale, percent: translations[locale]['label.percent'] })
          .toEqual({ locale, percent: '{pct}%' });
        // The old key called this a token, which it never was: an LLM token is roughly
        // four characters, and the count was being compared against a ceiling that can
        // never refuse a save.
        expect({ locale, stale: Object.keys(translations[locale]).includes('label.tokens') }).toEqual({
          locale,
          stale: false,
        });
      }
      expect({
        enOne: translations['en']['label.characters_one'],
        enOther: translations['en']['label.characters_other'],
        ptOne: translations['pt-PT']['label.characters_one'],
        ptOther: translations['pt-PT']['label.characters_other'],
      }).toEqual({
        enOne: '{cp} character',
        enOther: '{cp} characters',
        ptOne: '{cp} caractere',
        ptOther: '{cp} caracteres',
      });
    });

    it('does not recount the content when an unrelated field changes', () => {
      const encode = vi.spyOn(TextEncoder.prototype, 'encode');
      renderDrawer({ initialTitle: 'T', initialContent: 'abc' });
      const afterMount = encode.mock.calls.length;
      fireEvent.change(screen.getByDisplayValue('T'), { target: { value: 'Renamed' } });
      expect({ afterMount, afterUnrelatedEdit: encode.mock.calls.length }).toEqual({
        afterMount,
        afterUnrelatedEdit: afterMount,
      });
      // Guards the comparison above from passing vacuously: the content is encoded once
      // on mount and not again.
      expect(afterMount).toBe(1);
    });

    it('keeps the initial counters exact on mount and updates only after the debounce', () => {
      vi.useFakeTimers();
      renderDrawer({ initialContent: 'Hello' });
      expect(screen.getByText(/^5 characters$/)).toBeTruthy();
      expect(screen.getByText(new RegExp(`^5 / ${en(MAX_PLAINTEXT_BYTES)} bytes$`))).toBeTruthy();
      expect(screen.getByText('1%')).toBeTruthy();

      fireEvent.change(screen.getByDisplayValue('Hello'), { target: { value: 'x'.repeat(500) } });
      expect(screen.getByText(/^5 characters$/)).toBeTruthy();
      expect(screen.getByText(new RegExp(`^5 / ${en(MAX_PLAINTEXT_BYTES)} bytes$`))).toBeTruthy();
      expect(screen.getByText('1%')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(CONTENT_COUNTER_DEBOUNCE_MS - 1);
      });
      expect(screen.getByText(/^5 characters$/)).toBeTruthy();
      expect(screen.getByText(new RegExp(`^5 / ${en(MAX_PLAINTEXT_BYTES)} bytes$`))).toBeTruthy();
      expect(screen.getByText('1%')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText(/^500 characters$/)).toBeTruthy();
      expect(screen.getByText(new RegExp(`^500 / ${en(MAX_PLAINTEXT_BYTES)} bytes$`))).toBeTruthy();
      expect(screen.getByText('50%')).toBeTruthy();
    });

    it('collapses rapid changes into one computation of the last value', () => {
      vi.useFakeTimers();
      const encode = vi.spyOn(TextEncoder.prototype, 'encode');
      renderDrawer({ initialContent: 'Hello' });
      const textarea = screen.getByDisplayValue('Hello');
      fireEvent.change(textarea, { target: { value: 'a' } });
      fireEvent.change(textarea, { target: { value: 'ab' } });
      fireEvent.change(textarea, { target: { value: 'abc' } });
      expect(screen.getByText(/^5 characters$/)).toBeTruthy();
      expect(screen.queryByText(/^1 character$/)).toBeNull();
      expect(screen.queryByText(/^2 characters$/)).toBeNull();

      act(() => {
        vi.advanceTimersByTime(CONTENT_COUNTER_DEBOUNCE_MS);
      });

      expect(screen.getByText(/^3 characters$/)).toBeTruthy();
      expect(screen.queryByText(/^1 character$/)).toBeNull();
      expect(screen.queryByText(/^2 characters$/)).toBeNull();
      expect(encode).toHaveBeenCalledTimes(2);
    });

    it('clears the pending debounce on unmount without updating state', () => {
      vi.useFakeTimers();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { unmount } = renderDrawer({ initialContent: 'Hello' });
      fireEvent.change(screen.getByDisplayValue('Hello'), { target: { value: 'x'.repeat(500) } });
      unmount();
      expect(() =>
        act(() => {
          vi.advanceTimersByTime(CONTENT_COUNTER_DEBOUNCE_MS);
        }),
      ).not.toThrow();
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('keeps the two real ceilings equal in value while named as different units', async () => {
      // Tripwire: the ceilings are equal by design, and the rendered UI shows whichever
      // one reaches it. A deliberate raise has to update this line, not drift past it.
      const actual = await vi.importActual<typeof import('../src/shared/limits')>('../src/shared/limits');
      expect({
        codePoints: actual.MAX_CONTENT_CODE_POINTS,
        bytes: actual.MAX_PLAINTEXT_BYTES,
        equal: actual.MAX_CONTENT_CODE_POINTS === actual.MAX_PLAINTEXT_BYTES,
      }).toEqual({ codePoints: 10_000_000, bytes: 10_000_000, equal: true });
    });
  });

  describe('idle lock (P1.1)', () => {
    let lockListener: (() => void) | null;

    function stubBridge(): void {
      lockListener = null;
      (window as unknown as { electronAPI: unknown }).electronAPI = {
        onLockRequest: (listener: () => void) => {
          lockListener = listener;
          return () => {
            lockListener = null;
          };
        },
        reportActivity: async (): Promise<Result<void>> => ({ ok: true, data: undefined }),
    getSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: 'en' } }),
    setSettings: async (): Promise<Result<import('../src/shared/types').SettingsState>> => ({ ok: true, data: { settings: { locale: 'system', idleLockMinutes: 5 }, resolvedLocale: 'en' } }),
    onSettingsChanged: () => () => {},
      };
    }

    function fireLock(): void {
      act(() => lockListener?.());
    }

    beforeEach(() => stubBridge());
    afterEach(() => {
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
    });

    it('closes a clean drawer on a lock signal', () => {
      const onLocked = vi.fn();
      renderDrawer({ onLocked });

      fireLock();

      expect(onLocked).toHaveBeenCalledOnce();
    });

    it('hides a dirty drawer and resumes only with the correct password', async () => {
      const onLocked = vi.fn();
      const onVerifyPassword = vi.fn(async (_id: string, candidate: string): Promise<Result<boolean>> => ({
        ok: true,
        data: candidate === 'pw',
      }));
      renderDrawer({ onLocked, onVerifyPassword });
      fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited secret' } });

      fireLock();

      expect(onLocked).not.toHaveBeenCalled();
      expect(screen.queryByDisplayValue('Edited secret')).toBeNull();
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByText(translations['en']['label.drawer_locked'])).toBeTruthy();

      // Wrong password: error shown, drawer stays hidden.
      fireEvent.change(screen.getByLabelText(translations['en']['label.password']), { target: { value: 'wrong' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: translations['en']['btn.unlock'] }));
      });
      expect(screen.queryByDisplayValue('Edited secret')).toBeNull();
      expect(screen.getByRole('alert')).toBeTruthy();

      // Correct password: the unsaved edit is still there.
      fireEvent.change(screen.getByLabelText(translations['en']['label.password']), { target: { value: 'pw' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: translations['en']['btn.unlock'] }));
      });
      expect(screen.getByDisplayValue('Edited secret')).toBeTruthy();
      expect(onVerifyPassword).toHaveBeenCalledWith('1', 'wrong');
      expect(onVerifyPassword).toHaveBeenCalledWith('1', 'pw');
    });

    it('defers the lock while a confirmation modal is open', () => {
      renderDrawer();
      fireEvent.change(screen.getByDisplayValue('My Drawer'), { target: { value: 'Edited secret' } });
      fireEvent.click(screen.getByRole('button', { name: BACK_BUTTON }));

      fireLock();
      expect(screen.queryByDisplayValue('Edited secret')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: CANCEL }));
      expect(screen.queryByDisplayValue('Edited secret')).toBeNull();
      expect(screen.getByText(translations['en']['label.drawer_locked'])).toBeTruthy();
    });
  });
});
