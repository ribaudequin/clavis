import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from '../../shared/channels';
import type { DownloadResult, ElectronAPI, SettingsPatch, SettingsState } from '../../shared/types';

const api: ElectronAPI = {
  listDrawers: () => ipcRenderer.invoke(CHANNELS.LIST_DRAWERS),
  createDrawer: (title: string, password: string) => ipcRenderer.invoke(CHANNELS.CREATE_DRAWER, title, password),
  unlockDrawer: (id: string, password: string) => ipcRenderer.invoke(CHANNELS.UNLOCK_DRAWER, id, password),
  getUnlockDelay: (id: string) => ipcRenderer.invoke(CHANNELS.GET_UNLOCK_DELAY, id),
  saveDrawer: (id: string, password: string, title: string, content: string) => ipcRenderer.invoke(CHANNELS.SAVE_DRAWER, id, password, title, content),
  changeDrawerPassword: (id: string, currentPassword: string, newPassword: string) => ipcRenderer.invoke(CHANNELS.CHANGE_DRAWER_PASSWORD, id, currentPassword, newPassword),
  deleteDrawer: (id: string) => ipcRenderer.invoke(CHANNELS.DELETE_DRAWER, id),
  exportDrawer: (id: string) => ipcRenderer.invoke(CHANNELS.EXPORT_DRAWER, id),
  // HYG-24 — The one push the app has: the renderer has to learn that the export
  // download ended before it may revoke the blob URL. The listener is registered in
  // the preload (the only context that can touch ipcRenderer) and the unsubscribe
  // function is handed back so the renderer can drop it on unmount — a listener that
  // outlives its component is a leak that survives the window it belonged to.
  onExportDownloadDone: (listener: (result: DownloadResult) => void) => {
    const handler = (_event: unknown, result: DownloadResult): void => listener(result);
    ipcRenderer.on(CHANNELS.EXPORT_DOWNLOAD_DONE, handler);
    return () => {
      ipcRenderer.removeListener(CHANNELS.EXPORT_DOWNLOAD_DONE, handler);
    };
  },
  onLockRequest: (listener: () => void) => {
    const handler = (): void => listener();
    ipcRenderer.on(CHANNELS.LOCK_REQUEST, handler);
    return () => {
      ipcRenderer.removeListener(CHANNELS.LOCK_REQUEST, handler);
    };
  },
  importDrawer: (token: string) => ipcRenderer.invoke(CHANNELS.IMPORT_DRAWER, token),
  exportVault: () => ipcRenderer.invoke(CHANNELS.EXPORT_VAULT),
  openVaultFile: () => ipcRenderer.invoke(CHANNELS.OPEN_VAULT_FILE_DIALOG),
  importVault: (token: string) => ipcRenderer.invoke(CHANNELS.IMPORT_VAULT, token),
  reportActivity: () => ipcRenderer.invoke(CHANNELS.ACTIVITY_TICK),
  copySecret: (text: string) => ipcRenderer.invoke(CHANNELS.COPY_SECRET, text),
  openFile: () => ipcRenderer.invoke(CHANNELS.OPEN_FILE_DIALOG),
  restartApp: () => ipcRenderer.invoke(CHANNELS.RESTART_APP),
  getAppVersion: () => ipcRenderer.invoke(CHANNELS.GET_APP_VERSION),
  checkUpdate: () => ipcRenderer.invoke(CHANNELS.CHECK_UPDATE),
  getSettings: () => ipcRenderer.invoke(CHANNELS.GET_SETTINGS),
  setSettings: (patch: SettingsPatch) => ipcRenderer.invoke(CHANNELS.SET_SETTINGS, patch),
  onSettingsChanged: (listener: (state: SettingsState) => void) => {
    const handler = (_event: unknown, state: SettingsState): void => listener(state);
    ipcRenderer.on(CHANNELS.SETTINGS_CHANGED, handler);
    return () => {
      ipcRenderer.removeListener(CHANNELS.SETTINGS_CHANGED, handler);
    };
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
