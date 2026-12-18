// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { Result } from '../src/shared/types';

vi.mock('../src/renderer/hooks/useFocusTrap', () => ({ useFocusTrap: () => {} }));
vi.mock('../src/renderer/hooks/useModalKeyboard', () => ({ useModalKeyboard: () => {} }));
vi.mock('react-hot-toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ChangePasswordModal from '../src/renderer/components/ChangePasswordModal';
import { toast } from 'react-hot-toast';

const ORIGINAL_LANGUAGE = window.navigator.language;

function renderModal(overrides: Partial<React.ComponentProps<typeof ChangePasswordModal>> = {}) {
  const props: React.ComponentProps<typeof ChangePasswordModal> = {
    drawerId: 'id-1',
    onChangePassword: vi.fn(async (): Promise<Result<void>> => ({ ok: true, data: undefined })),
    onChanged: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  const view = render(<ChangePasswordModal {...props} />);
  return { ...view, props };
}

function fill(current: string, next: string, confirm = next): void {
  fireEvent.change(screen.getByLabelText(/current password|palavra-passe atual/i), { target: { value: current } });
  fireEvent.change(screen.getByLabelText(/^new password$|^nova palavra-passe$/i), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(/confirm password|confirmar palavra-passe/i), { target: { value: confirm } });
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.defineProperty(window.navigator, 'language', { value: 'en-US', configurable: true });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window.navigator, 'language', { value: ORIGINAL_LANGUAGE, configurable: true });
});

describe('ChangePasswordModal', () => {
  it('renders a labelled dialog with the current, new and confirm fields', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: /change password/i });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByLabelText(/current password/i)).toBeTruthy();
    expect(screen.getByLabelText(/^new password$/i)).toBeTruthy();
    expect(screen.getByLabelText(/confirm password/i)).toBeTruthy();
  });

  it('blocks a mismatched confirmation', () => {
    const { props } = renderModal();
    fill('Old!Password123', 'New!Password456', 'Different!456');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    expect(props.onChangePassword).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/do not match|não coincidem/i));
  });

  it('blocks the same password and weak passwords before calling the bridge', () => {
    const { props } = renderModal();
    fill('Old!Password123', 'Old!Password123');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    fill('Old!Password123', 'short');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    fill('Old!Password123', 'password password password');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    expect(props.onChangePassword).not.toHaveBeenCalled();
  });

  it('calls the bridge, reports success, and hands back the new password', async () => {
    const { props } = renderModal();
    fill('Old!Password123', 'New!Password456');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    expect(props.onChangePassword).toHaveBeenCalledWith('id-1', 'Old!Password123', 'New!Password456');
    expect(props.onChanged).toHaveBeenCalledWith('New!Password456');
    expect(toast.success).toHaveBeenCalled();
  });

  it('shows a translated refusal and stays open', async () => {
    const onChangePassword = vi.fn(async (): Promise<Result<void>> => ({
      ok: false,
      error: { code: 'WRONG_PASSWORD' as never, message: 'Current password is incorrect' },
    }));
    const { props } = renderModal({ onChangePassword });
    fill('Old!Password123', 'New!Password456');
    fireEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(props.onClose).not.toHaveBeenCalled();
    expect(props.onChanged).not.toHaveBeenCalled();
  });

  it('shows the strength meter while typing a new password', () => {
    renderModal();
    fireEvent.change(screen.getByLabelText(/^new password$/i), { target: { value: 'New!Password456' } });
    expect(screen.getByText(/good|boa/i)).toBeTruthy();
  });
});
