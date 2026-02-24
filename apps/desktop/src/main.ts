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
import net from 'net';
import { spawn, ChildProcess } from 'child_process';
import http from 'http';
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';

const isDev = !app.isPackaged;

let serverPort = 0;
let serverUrl = '';
let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;

/**
 * Find a free port by binding to port 0 and reading the assigned port.
 */
function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Failed to get port')));
      }
    });
    server.on('error', reject);
  });
}

/**
 * Wait for the Next.js server to respond on the given URL.
 */
function waitForServer(url: string, timeout = 60000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - start > timeout) {
        reject(new Error(`Server did not start within ${timeout / 1000}s`));
        return;
      }
      http
        .get(url, (res) => {
          res.resume(); // Drain response to free socket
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
function startServer(port: number): ChildProcess {
  const serverDir = isDev
    ? path.resolve(__dirname, '../../web')
    : path.join(process.resourcesPath, 'server');

  const serverEntry = isDev ? 'server.ts' : 'server.js';
  const command = isDev ? 'npx' : 'node';
  const args = isDev ? ['tsx', serverEntry] : [serverEntry];

  console.log(`[main] Starting server in ${serverDir} on port ${port}`);

  const child = spawn(command, args, {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: isDev ? 'development' : 'production',
      // Pass through API keys for LLM providers
      ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
      LANGGRAPH_DEPLOYMENT_URL: process.env.LANGGRAPH_DEPLOYMENT_URL || '',
      LANGFUSE_PUBLIC_KEY: process.env.LANGFUSE_PUBLIC_KEY || '',
      LANGFUSE_SECRET_KEY: process.env.LANGFUSE_SECRET_KEY || '',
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

  ipcMain.handle('server:getUrl', () => serverUrl);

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

function killServer() {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
}

app.whenReady().then(async () => {
  registerIPC();

  // Find a free port for the server
  serverPort = await findFreePort();
  serverUrl = `http://localhost:${serverPort}`;
  console.log(`[main] Allocated port ${serverPort}`);

  // Show loading window
  mainWindow = createWindow();

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Start the Next.js server
  serverProcess = startServer(serverPort);

  try {
    await waitForServer(serverUrl);
    console.log('[main] Server ready, navigating to app');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(serverUrl);
    }
  } catch (error) {
    console.error('[main] Server failed to start:', error);
    killServer();
    dialog.showErrorBox(
      'MythxEngine - Server Error',
      `The game server failed to start.\n\n${error instanceof Error ? error.message : String(error)}\n\nPlease restart the application.`,
    );
  }
});

app.on('window-all-closed', () => {
  killServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  killServer();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createWindow();
    if (serverUrl) {
      mainWindow.loadURL(serverUrl);
    }
  }
});
