/**
 * Electron main process
 *
 * Starts an Express server in-process (no child process) and loads the
 * Vite SPA in a BrowserWindow. All game logic runs via HTTP + WebSocket.
 * Only native features (dialogs, shell) use IPC.
 */

// Suppress EPIPE errors when launched from Finder (no terminal)
process.stdout?.on("error", (err) => {
  if ((err as NodeJS.ErrnoException).code === "EPIPE") return;
  throw err;
});
process.stderr?.on("error", (err) => {
  if ((err as NodeJS.ErrnoException).code === "EPIPE") return;
  throw err;
});
process.on("uncaughtException", (err) => {
  if ((err as NodeJS.ErrnoException).code === "EPIPE") return;
  try {
    process.stderr.write(`Uncaught exception: ${err.stack || err.message}\n`);
  } catch {
    // stderr is broken too
  }
  process.exit(1);
});

import path from "path";
import fs from "fs";
import { app, BrowserWindow, ipcMain, dialog, shell } from "electron";
import { createDesktopServer, type DesktopServer } from "@mythxengine/desktop-server";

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
  windowBounds?: WindowBounds;
}

function getConfigPath(): string {
  return path.join(app.getPath("userData"), "config.json");
}

function readConfig(): AppConfig {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf-8");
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

let serverUrl = "";
let mainWindow: BrowserWindow | null = null;
let desktopServer: DesktopServer | null = null;

function createWindow(): BrowserWindow {
  const saved = getSavedBounds();

  const win = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    ...(saved.x !== 0 || saved.y !== 0 ? { x: saved.x, y: saved.y } : {}),
    minWidth: 1024,
    minHeight: 768,
    title: "MythxEngine",
    backgroundColor: "#0a0a0c",
    show: false,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    ...(process.platform === "darwin" ? { trafficLightPosition: { x: 16, y: 16 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (saved.maximized) {
    win.maximize();
  }

  win.once("ready-to-show", () => {
    win.show();
  });

  // Persist bounds on resize/move (debounced)
  let boundsTimer: ReturnType<typeof setTimeout> | null = null;
  const debounceSaveBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => saveBounds(win), 500);
  };
  win.on("resize", debounceSaveBounds);
  win.on("move", debounceSaveBounds);
  win.on("close", () => saveBounds(win));

  return win;
}

// IPC handlers — native features only
function registerIPC() {
  ipcMain.handle("ping", () => "pong");

  ipcMain.handle("server:getUrl", () => serverUrl);

  ipcMain.handle("dialog:openDirectory", async () => {
    return dialog.showOpenDialog({ properties: ["openDirectory"] });
  });

  ipcMain.handle("dialog:openFile", async (_event, options) => {
    return dialog.showOpenDialog(options || { properties: ["openFile"] });
  });

  ipcMain.handle("shell:openExternal", async (_event, url: string) => {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle("app:getVersion", () => app.getVersion());
  ipcMain.handle("app:isPackaged", () => app.isPackaged);
  ipcMain.handle("app:quit", () => app.quit());

  // Config persistence
  ipcMain.handle("config:getApiKey", () => {
    return process.env.ANTHROPIC_API_KEY || readConfig().anthropicApiKey || "";
  });
  ipcMain.handle("config:setApiKey", (_event, key: string) => {
    const config = readConfig();
    config.anthropicApiKey = key;
    writeConfig(config);
  });
  ipcMain.handle("config:needsSetup", () => needsSetup());
  ipcMain.handle("config:completeSetup", () => {
    launchApp();
  });
}

async function stopServer() {
  if (desktopServer) {
    await desktopServer.close();
    desktopServer = null;
  }
}

/**
 * Launch the Express server in-process and load the SPA.
 */
async function launchApp() {
  if (desktopServer) return; // Already launched

  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
  }

  // Resolve API key from env or config
  const config = readConfig();
  const anthropicApiKey = process.env.ANTHROPIC_API_KEY || config.anthropicApiKey || "";

  // Data directory: userData/data (sessions, worlds, etc.)
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });

  try {
    // Start Express server in-process (instant — no child process, no waiting)
    desktopServer = await createDesktopServer({
      dataDir,
      port: 0, // Auto-assign free port
      anthropicApiKey,
    });

    serverUrl = desktopServer.url;
    console.log(`[main] Server ready at ${serverUrl}`);

    // Load the SPA
    if (isDev && process.env.VITE_DEV_SERVER_URL) {
      mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    } else {
      mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
    }
  } catch (error) {
    console.error("[main] Server failed to start:", error);
    await stopServer();
    dialog.showErrorBox(
      "MythxEngine - Server Error",
      `The game server failed to start.\n\n${error instanceof Error ? error.message : String(error)}\n\nPlease restart the application.`
    );
  }
}

function createSetupWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 520,
    height: 480,
    resizable: false,
    title: "MythxEngine — Setup",
    backgroundColor: "#0a0a0c",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once("ready-to-show", () => {
    win.show();
  });

  return win;
}

app.whenReady().then(async () => {
  registerIPC();

  if (needsSetup()) {
    mainWindow = createSetupWindow();
    mainWindow.loadFile(path.join(__dirname, "../dist/setup.html"));
  } else {
    mainWindow = createWindow();
    await launchApp();
  }
});

app.on("window-all-closed", () => {
  stopServer();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  stopServer();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createWindow();
    if (serverUrl) {
      // Reload the SPA — server is still running in-process
      if (isDev && process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
      } else {
        mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
      }
    }
  }
});
