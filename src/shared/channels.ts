export const CHANNELS = {
  LIST_DRAWERS: 'list-drawers',
  CREATE_DRAWER: 'create-drawer',
  UNLOCK_DRAWER: 'unlock-drawer',
  GET_UNLOCK_DELAY: 'get-unlock-delay',
  SAVE_DRAWER: 'save-drawer',
  CHANGE_DRAWER_PASSWORD: 'change-drawer-password',
  DELETE_DRAWER: 'delete-drawer',
  EXPORT_DRAWER: 'export-drawer',
  // Push channels: the renderer has to know when the export download ended (so it
  // may revoke the blob URL) and when the main process locks the open drawer
  // (idle timeout, screen lock, suspend, minimise/hide).
  EXPORT_DOWNLOAD_DONE: 'export-download-done',
  LOCK_REQUEST: 'lock-request',
  OPEN_FILE_DIALOG: 'open-file-dialog',
  IMPORT_DRAWER: 'import-drawer',
  // P1.1 — Activity tick sent by the renderer so the main process can own the
  // idle-lock timer (renderer timers are throttled when the window is hidden).
  ACTIVITY_TICK: 'activity-tick',
  // P2.2 — Whole-vault backup export/import (.clavis-vault). Vault exports reuse
  // the download outcome push (EXPORT_DOWNLOAD_DONE), matched by token.
  EXPORT_VAULT: 'export-vault',
  OPEN_VAULT_FILE_DIALOG: 'open-vault-file-dialog',
  IMPORT_VAULT: 'import-vault',
  COPY_SECRET: 'copy-secret',
  RESTART_APP: 'restart-app',
  GET_APP_VERSION: 'get-app-version',
  CHECK_UPDATE: 'check-update',
  // Settings: language preference and idle-lock timeout. SETTINGS_CHANGED is a push
  // from main with the new { settings, resolvedLocale }, sent after a successful set.
  GET_SETTINGS: 'get-settings',
  SET_SETTINGS: 'set-settings',
  SETTINGS_CHANGED: 'settings-changed',
} as const;

export type Channel = (typeof CHANNELS)[keyof typeof CHANNELS];