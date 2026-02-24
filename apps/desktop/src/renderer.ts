/**
 * Renderer entry point
 *
 * This is the loading screen shown while the Next.js server starts.
 * Once the server is ready, main.ts navigates the window to the server URL.
 */

const app = document.getElementById('app');

// Listen for server exit events from main process
if (window.electronAPI?.onServerExit) {
  window.electronAPI.onServerExit((code) => {
    if (app) {
      app.innerHTML = `
        <h1 style="font-size: 24px; font-weight: 600;">MythxEngine</h1>
        <p style="color: #f87171;">Server exited with code ${code}</p>
        <p style="color: #a1a1aa; font-size: 14px;">Please restart the application.</p>
      `;
    }
  });
}

export {};

// Type augmentation for the electronAPI exposed by preload
declare global {
  interface Window {
    electronAPI?: {
      platform: string;
      isElectron: boolean;
      ping: () => Promise<string>;
      getServerUrl: () => Promise<string>;
      openDirectory: () => Promise<unknown>;
      openFile: (options?: unknown) => Promise<unknown>;
      openExternalLink: (url: string) => Promise<{ success: boolean; error?: string }>;
      getVersion: () => Promise<string>;
      isPackaged: () => Promise<boolean>;
      quit: () => Promise<void>;
      getApiKey: () => Promise<string>;
      setApiKey: (key: string) => Promise<void>;
      getLangGraphUrl: () => Promise<string>;
      setLangGraphUrl: (url: string) => Promise<void>;
      needsSetup: () => Promise<boolean>;
      completeSetup: () => Promise<void>;
      onServerExit: (callback: (code: number | null) => void) => () => void;
    };
  }
}
