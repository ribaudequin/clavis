// P1.1 — Idle lock and minimize on the packaged app.
//
// The idle timeout is shortened through CLAVIS_IDLE_LOCK_MS (read by
// src/main/idle-lock.ts at startup): waiting the real 5 minutes in CI is not
// practical, and the main-process clock itself is pinned by tests/idle-lock.test.ts.
// These tests prove the behaviour end to end on the real binary: the main-process
// timer sends the lock signal, the renderer reacts, and minimizing does not close a
// clean drawer immediately (it only restarts the idle clock).
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { launchIsolated, UI, E2E_PASSWORD } from './launch';
import type { IsolatedApp } from './launch';

const IDLE_LOCK_MS = 1_500;

let ctx: IsolatedApp | null = null;
test.afterEach(async () => {
  await ctx?.close();
  ctx = null;
});

async function open(): Promise<IsolatedApp> {
  ctx = await launchIsolated({ env: { CLAVIS_IDLE_LOCK_MS: String(IDLE_LOCK_MS) } });
  return ctx;
}

async function createDrawer(window: Page, title: string): Promise<void> {
  await window.getByRole('button', { name: UI.newDrawer }).first().click();
  await window.locator('#drawer-title').fill(title);
  await window.locator('#drawer-password').fill(E2E_PASSWORD);
  await window.locator('#drawer-confirm-password').fill(E2E_PASSWORD);
  await window.locator('form button[type="submit"]').click();
  await expect(window.getByRole('list').getByText(title)).toBeVisible({ timeout: 15000 });
}

async function unlockDrawer(window: Page, title: string): Promise<void> {
  await window.getByRole('list').getByText(title).click();
  const dialog = window.getByRole('dialog');
  await expect(dialog.locator('#password-input')).toBeVisible({ timeout: 15000 });
  await dialog.locator('#password-input').fill(E2E_PASSWORD);
  await dialog.getByRole('button', { name: UI.open }).click();
  await expect(window.locator('#drawer-content-textarea')).toBeVisible({ timeout: 15000 });
}

async function minimizeWindow(app: IsolatedApp['app']): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.minimize();
  });
}

test('idle timeout closes a clean drawer', async () => {
  const { window } = await open();
  await createDrawer(window, 'Clean Idle');
  await unlockDrawer(window, 'Clean Idle');
  await expect(window.locator('#drawer-content-textarea')).toBeVisible({ timeout: 5000 });

  // No activity: the main-process clock expires and the clean drawer closes back
  // to the list.
  await expect(window.getByRole('list').getByText('Clean Idle')).toBeVisible({ timeout: 15000 });
  await expect(window.locator('#drawer-content-textarea')).toHaveCount(0);
});

test('idle timeout locks a drawer with unsaved edits and needs the password to resume', async () => {
  const { window } = await open();
  await createDrawer(window, 'Dirty Idle');
  await unlockDrawer(window, 'Dirty Idle');
  await window.locator('#drawer-content-textarea').fill('Unsaved idle edit');

  // The lock screen replaces the editor: neither the title nor the edit is shown.
  await expect(window.getByRole('heading', { name: UI.lockedTitle })).toBeVisible({ timeout: 15000 });
  await expect(window.locator('#drawer-content-textarea')).toHaveCount(0);
  await expect(window.getByText('Unsaved idle edit')).toHaveCount(0);

  // Wrong password leaves it locked.
  await window.locator('#drawer-lock-password').fill('Wrong-Passphrase-123!');
  await window.getByRole('button', { name: UI.unlock }).click();
  await expect(window.getByRole('alert')).toBeVisible({ timeout: 15000 });
  await expect(window.locator('#drawer-content-textarea')).toHaveCount(0);

  // The right password resumes with the unsaved edit still there.
  await window.locator('#drawer-lock-password').fill(E2E_PASSWORD);
  await window.getByRole('button', { name: UI.unlock }).click();
  await expect(window.locator('#drawer-content-textarea')).toHaveValue('Unsaved idle edit', { timeout: 15000 });
});

test('minimize does not close a clean drawer; a window left minimized locks on idle', async () => {
  const { app, window } = await open();
  await createDrawer(window, 'Clean Minimize');
  await unlockDrawer(window, 'Clean Minimize');

  await minimizeWindow(app);
  // Minimize restarts the idle clock instead of locking at once: the drawer stays open.
  await expect(window.locator('#drawer-content-textarea')).toBeVisible();

  // Left minimized past the idle timeout, the drawer closes to the list.
  await expect(window.getByRole('list').getByText('Clean Minimize')).toBeVisible({ timeout: 15000 });
  await expect(window.locator('#drawer-content-textarea')).toHaveCount(0);
});

test('minimize does not close a dirty drawer at once; left minimized it locks on idle', async () => {
  const { app, window } = await open();
  await createDrawer(window, 'Dirty Minimize');
  await unlockDrawer(window, 'Dirty Minimize');
  await window.locator('#drawer-content-textarea').fill('Unsaved minimize edit');

  await minimizeWindow(app);
  // Not locked at once: minimize only restarts the clock.
  await expect(window.locator('#drawer-content-textarea')).toBeVisible();

  // Left minimized past the timeout, the dirty drawer locks and hides the edit.
  await expect(window.getByRole('heading', { name: UI.lockedTitle })).toBeVisible({ timeout: 15000 });
  await expect(window.getByText('Unsaved minimize edit')).toHaveCount(0);

  await window.locator('#drawer-lock-password').fill(E2E_PASSWORD);
  await window.getByRole('button', { name: UI.unlock }).click();
  await expect(window.locator('#drawer-content-textarea')).toHaveValue('Unsaved minimize edit', { timeout: 15000 });
});
