/**
 * Electron main process
 *
 * Spawns the Next.js server as a child process and loads it in a BrowserWindow.
 * Only native features (dialogs, shell) use IPC — all game logic runs via HTTP.
 */

// Suppress EPIPE errors when launched from Finder (no terminal)
process.stdout?.on('error', (err) => {
  if ((err as NodeJS.ErrnoException).code === 'EPIPE') return;
  throw err;
});
process.stderr?.on('error', (err) => {
  if ((err as NodeJS.ErrnoException).code === 'EPIPE') return;
  throw err;
});
process.on('uncaughtException', (err) => {
  if ((err as NodeJS.ErrnoException).code === 'EPIPE') return;
  try {
    process.stderr.write(`Uncaught exception: ${err.stack || err.message}\n`);
  } catch {
    // stderr is broken too
  }
  process.exit(1);
});

import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import http from 'http';
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';

const isDev = !app.isPackaged;
const SERVER_PORT = 3000;
const SERVER_URL = `http://localhost:${SERVER_PORT}`;

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;

/**
 * Wait for the Next.js server to respond on the given URL.
 */
function waitForServer(url: string, timeout = 30000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - start > timeout) {
        reject(new Error(`Server did not start within ${timeout}ms`));
        return;
      }
      http
        .get(url, (res) => {
          if (res.statusCode && res.statusCode < 500) {
            resolve();
          } else {
            setTimeout(check, 500);
          }
        })
        .on('error', () => {
          setTimeout(check, 500);
        });
    };
    check();
  });
}

/**
 * Spawn the Next.js server process.
 */
function startServer(): ChildProcess {
  const serverDir = isDev
    ? path.resolve(__dirname, '../../web')
    : path.join(process.resourcesPath, 'server');

  const serverEntry = isDev ? 'server.ts' : 'server.js';
  const command = isDev ? 'npx' : 'node';
  const args = isDev ? ['tsx', serverEntry] : [serverEntry];

  console.log(`[main] Starting server in ${serverDir}`);

  const child = spawn(command, args, {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      NODE_ENV: isDev ? 'development' : 'production',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (data: Buffer) => {
    console.log(`[server] ${data.toString().trim()}`);
  });

  child.stderr?.on('data', (data: Buffer) => {
    console.error(`[server:err] ${data.toString().trim()}`);
  });

  child.on('exit', (code) => {
    console.log(`[main] Server exited with code ${code}`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('server:exit', code);
    }
  });

  return child;
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'MythxEngine',
    backgroundColor: '#0a0a0c',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  return win;
}

// IPC handlers — native features only
function registerIPC() {
  ipcMain.handle('ping', () => 'pong');

  ipcMain.handle('server:getUrl', () => SERVER_URL);

  ipcMain.handle('dialog:openDirectory', async () => {
    return dialog.showOpenDialog({ properties: ['openDirectory'] });
  });

  ipcMain.handle('dialog:openFile', async (_event, options) => {
    return dialog.showOpenDialog(options || { properties: ['openFile'] });
  });

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('app:getVersion', () => app.getVersion());
  ipcMain.handle('app:isPackaged', () => app.isPackaged);
  ipcMain.handle('app:quit', () => app.quit());
}

app.whenReady().then(async () => {
  registerIPC();

  // Show loading window via Vite-served index.html
  mainWindow = createWindow();

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    // During dev, Vite serves the loading page
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Start the Next.js server
  serverProcess = startServer();

  try {
    await waitForServer(SERVER_URL);
    console.log('[main] Server ready, navigating to app');
    mainWindow.loadURL(SERVER_URL);
  } catch (error) {
    console.error('[main] Server failed to start:', error);
  }
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createWindow();
    mainWindow.loadURL(SERVER_URL);
  }
});
