import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import React from 'react';
import { toast } from 'react-hot-toast';
import { ToastProvider } from '../src/renderer/components/ToastProvider';

// react-hot-toast reads window.matchMedia when it renders a toast; jsdom does not
// implement it, so a minimal stub is installed for this file.
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
  toast.dismiss();
});

describe('ToastProvider', () => {
  it('renders with children and mounts Toaster', () => {
    render(
      <ToastProvider>
        <div data-testid="child">hello</div>
      </ToastProvider>
    );
    expect(screen.getByTestId('child').textContent).toBe('hello');
  });

  it('exports ToastProvider as function', async () => {
    const mod = await import('../src/renderer/components/ToastProvider');
    expect(typeof mod.ToastProvider).toBe('function');
  });
});

// UX-09 — The status emoji are decorative: inside the polite live region they would be
// announced alongside the message, so each is wrapped in an aria-hidden span and only the
// message text reaches assistive tech.
describe('ToastProvider icons', () => {
  it('wraps every status emoji in an aria-hidden span', async () => {
    render(
      <ToastProvider>
        <div />
      </ToastProvider>
    );

    toast.success('Saved');
    toast.error('Failed');
    toast.loading('Working');

    for (const emoji of ['✅', '❌', '⏳']) {
      const icon = await screen.findByText(emoji);
      expect(icon.tagName).toBe('SPAN');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
  });
});