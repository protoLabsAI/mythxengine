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
import fs from 'fs';
import net from 'net';
import { spawn, ChildProcess } from 'child_process';
import http from 'http';
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';

const isDev = !app.isPackaged;

// --- Config persistence (userData directory) ---

interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized?: boolean;
}

interface AppConfig {
  anthropicApiKey?: string;
  langGraphUrl?: string;
  windowBounds?: WindowBounds;
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'config.json');
}

function readConfig(): AppConfig {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf-8');
    return JSON.parse(raw) as AppConfig;
  } catch {
    return {};
  }
}

function writeConfig(config: AppConfig): void {
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2));
}

function needsSetup(): boolean {
  // Skip setup if env vars are already set (dev workflow)
  if (process.env.ANTHROPIC_API_KEY) return false;
  const config = readConfig();
  return !config.anthropicApiKey;
}

function getSavedBounds(): WindowBounds {
  const config = readConfig();
  return config.windowBounds || { x: 0, y: 0, width: 1280, height: 800 };
}

function saveBounds(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const config = readConfig();
  const bounds = win.getBounds();
  config.windowBounds = {
    ...bounds,
    maximized: win.isMaximized(),
  };
  writeConfig(config);
}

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
interface ServerConfig {
  anthropicApiKey: string;
  langGraphUrl: string;
}

function startServer(port: number, config: ServerConfig): ChildProcess {
  const serverDir = isDev
    ? path.resolve(__dirname, '../../web')
    : path.join(process.resourcesPath, 'server');

  const serverEntry = isDev ? 'server.ts' : 'server-entry.js';
  const command = isDev ? 'npx' : 'node';
  const args = isDev ? ['tsx', serverEntry] : [serverEntry];

  console.log(`[main] Starting server in ${serverDir} on port ${port}`);

  const child = spawn(command, args, {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: isDev ? 'development' : 'production',
      ANTHROPIC_API_KEY: config.anthropicApiKey,
      LANGGRAPH_DEPLOYMENT_URL: config.langGraphUrl,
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
  const saved = getSavedBounds();

  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    ...(saved.x !== 0 || saved.y !== 0 ? { x: saved.x, y: saved.y } : {}),
    minWidth: 1024,
    minHeight: 768,
    title: 'MythxEngine',
    backgroundColor: '#0a0a0c',
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 16, y: 16 } }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (saved.maximized) {
    win.maximize();
  }

  win.once('ready-to-show', () => {
    win.show();
  });

  // Persist bounds on resize/move (debounced)
  let boundsTimer: ReturnType<typeof setTimeout> | null = null;
  const debounceSaveBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => saveBounds(win), 500);
  };
  win.on('resize', debounceSaveBounds);
  win.on('move', debounceSaveBounds);
  win.on('close', () => saveBounds(win));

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

  // Config persistence
  ipcMain.handle('config:getApiKey', () => {
    return process.env.ANTHROPIC_API_KEY || readConfig().anthropicApiKey || '';
  });
  ipcMain.handle('config:setApiKey', (_event, key: string) => {
    const config = readConfig();
    config.anthropicApiKey = key;
    writeConfig(config);
  });
  ipcMain.handle('config:getLangGraphUrl', () => {
    return process.env.LANGGRAPH_DEPLOYMENT_URL || readConfig().langGraphUrl || '';
  });
  ipcMain.handle('config:setLangGraphUrl', (_event, url: string) => {
    const config = readConfig();
    config.langGraphUrl = url;
    writeConfig(config);
  });
  ipcMain.handle('config:needsSetup', () => needsSetup());
  ipcMain.handle('config:completeSetup', () => {
    // Signal that setup is done — launch the app
    launchApp();
  });
}

function killServer() {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
}

/**
 * Launch the game server and navigate the main window to it.
 * Called after setup is complete (or skipped if config exists).
 */
async function launchApp() {
  if (serverProcess) return; // Already launched

  // Find a free port for the server
  serverPort = await findFreePort();
  serverUrl = `http://localhost:${serverPort}`;
  console.log(`[main] Allocated port ${serverPort}`);

  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
  }

  // Show loading screen while server starts
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Merge persisted config with env vars for the server process
  const config = readConfig();

  // Start the Next.js server
  serverProcess = startServer(serverPort, {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || config.anthropicApiKey || '',
    langGraphUrl: process.env.LANGGRAPH_DEPLOYMENT_URL || config.langGraphUrl || '',
  });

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
}

function createSetupWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 520,
    height: 480,
    resizable: false,
    title: 'MythxEngine — Setup',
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

app.whenReady().then(async () => {
  registerIPC();

  if (needsSetup()) {
    // Show setup window first — launchApp() called via IPC after setup
    mainWindow = createSetupWindow();
    mainWindow.loadFile(path.join(__dirname, '../dist/setup.html'));
  } else {
    mainWindow = createWindow();
    await launchApp();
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
