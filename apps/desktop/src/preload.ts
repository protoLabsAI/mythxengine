/**
 * Electron preload script
 *
 * Exposes minimal native API to the renderer.
 * All game logic goes through HTTP to the Next.js server.
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,

  ping: (): Promise<string> => ipcRenderer.invoke('ping'),
  getServerUrl: (): Promise<string> => ipcRenderer.invoke('server:getUrl'),

  // Native dialogs
  openDirectory: (): Promise<Electron.OpenDialogReturnValue> =>
    ipcRenderer.invoke('dialog:openDirectory'),
  openFile: (options?: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> =>
    ipcRenderer.invoke('dialog:openFile', options),

  // Shell
  openExternalLink: (url: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('shell:openExternal', url),

  // App info
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),
  isPackaged: (): Promise<boolean> => ipcRenderer.invoke('app:isPackaged'),
  quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),

  // Config persistence
  getApiKey: (): Promise<string> => ipcRenderer.invoke('config:getApiKey'),
  setApiKey: (key: string): Promise<void> => ipcRenderer.invoke('config:setApiKey', key),
  getLangGraphUrl: (): Promise<string> => ipcRenderer.invoke('config:getLangGraphUrl'),
  setLangGraphUrl: (url: string): Promise<void> => ipcRenderer.invoke('config:setLangGraphUrl', url),
  needsSetup: (): Promise<boolean> => ipcRenderer.invoke('config:needsSetup'),
  completeSetup: (): Promise<void> => ipcRenderer.invoke('config:completeSetup'),

  // Server lifecycle events
  onServerExit: (callback: (code: number | null) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, code: number | null) => callback(code);
    ipcRenderer.on('server:exit', handler);
    return () => ipcRenderer.removeListener('server:exit', handler);
  },
});
