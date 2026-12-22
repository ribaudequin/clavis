// Settings modal (2026-12-22) — the gear in the header opens one dialog that holds
// language, idle lock, vault backup and About & credits. The language test relaunches
// on the same profile to prove the choice persists; it uses its own temporary profile
// (launchIsolated({ profileDir })) so it never touches another test's state.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launchIsolated, removeDir, UI } from './launch';
import type { IsolatedApp } from './launch';

let ctx: IsolatedApp | null = null;
let ownedProfile: string | null = null;

test.afterEach(async () => {
  await ctx?.close();
  ctx = null;
  if (ownedProfile) {
    removeDir(ownedProfile);
    ownedProfile = null;
  }
});

test('the gear opens Settings with the backup and about sections, and Close closes it', async () => {
  ctx = await launchIsolated();

  await ctx.window.getByRole('button', { name: UI.settings }).click();
  const dialog = ctx.window.getByRole('dialog', { name: UI.settings });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByRole('button', { name: UI.exportVault })).toBeVisible();
  await expect(dialog.getByRole('button', { name: UI.importVault })).toBeVisible();
  await expect(dialog.getByRole('button', { name: UI.checkUpdates })).toBeVisible();
  await expect(dialog.locator('#settings-language')).toBeVisible();

  await dialog.getByRole('button', { name: /^(close|fechar)$/i }).last().click();
  await expect(ctx.window.getByRole('dialog')).toHaveCount(0);
});

test('switching the language applies at once and persists after a relaunch', async () => {
  ownedProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'clavis-e2e-settings-'));
  ctx = await launchIsolated({ profileDir: ownedProfile });

  await ctx.window.getByRole('button', { name: UI.settings }).click();
  const dialog = ctx.window.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 15000 });

  await dialog.locator('#settings-language').selectOption('pt-PT');

  // The header behind the dialog switches at once: New Drawer becomes Nova Gaveta.
  await expect(ctx.window.getByRole('button', { name: /^nova gaveta$/i })).toBeVisible({ timeout: 10000 });
  await expect(ctx.window.getByRole('button', { name: /^definições$/i })).toBeVisible();

  await ctx.close();
  ctx = null;

  ctx = await launchIsolated({ profileDir: ownedProfile });
  await expect(ctx.window.getByRole('button', { name: /^nova gaveta$/i })).toBeVisible({ timeout: 15000 });
  await expect(ctx.window.getByRole('button', { name: /^definições$/i })).toBeVisible();
});
