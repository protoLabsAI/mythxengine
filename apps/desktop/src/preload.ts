/**
 * Electron preload script
 *
 * Exposes minimal native API to the renderer.
 * All game logic goes through HTTP to the in-process Express server.
 */

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
  isElectron: true,

  ping: (): Promise<string> => ipcRenderer.invoke("ping"),
  getServerUrl: (): Promise<string> => ipcRenderer.invoke("server:getUrl"),

  // Native dialogs
  openDirectory: (): Promise<Electron.OpenDialogReturnValue> =>
    ipcRenderer.invoke("dialog:openDirectory"),
  openFile: (options?: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> =>
    ipcRenderer.invoke("dialog:openFile", options),

  // Shell
  openExternalLink: (url: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke("shell:openExternal", url),

  // App info
  getVersion: (): Promise<string> => ipcRenderer.invoke("app:getVersion"),
  isPackaged: (): Promise<boolean> => ipcRenderer.invoke("app:isPackaged"),
  quit: (): Promise<void> => ipcRenderer.invoke("app:quit"),

  // Config persistence
  getApiKey: (): Promise<string> => ipcRenderer.invoke("config:getApiKey"),
  setApiKey: (key: string): Promise<void> => ipcRenderer.invoke("config:setApiKey", key),
  needsSetup: (): Promise<boolean> => ipcRenderer.invoke("config:needsSetup"),
  completeSetup: (): Promise<void> => ipcRenderer.invoke("config:completeSetup"),
});
