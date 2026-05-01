# Phase 3: Electron Shell

Create the Electron desktop wrapper that hosts the Next.js standalone server.

## Overview

The Electron app will:

1. Show a splash screen during startup
2. Initialize SQLite database
3. Start the Next.js standalone server
4. Open a BrowserWindow pointing to the local server
5. Handle graceful shutdown

## Project Structure

```
apps/desktop/
├── package.json
├── tsconfig.json
├── electron-builder.yml
├── src/
│   ├── main/
│   │   ├── index.ts           # Entry point
│   │   ├── server-manager.ts  # Next.js process management
│   │   ├── database.ts        # SQLite initialization
│   │   ├── port-finder.ts     # Find available port
│   │   └── licensing.ts       # Keygen.sh integration (Phase 5)
│   └── preload/
│       └── index.ts           # IPC bridge
├── resources/
│   ├── icons/
│   │   ├── icon.icns          # macOS
│   │   ├── icon.ico           # Windows
│   │   └── icon.png           # Linux (256x256)
│   └── splash.html            # Loading screen
└── dist/                      # Build output
```

## Implementation Steps

### Step 1: Initialize Package

**File**: `apps/desktop/package.json`

```json
{
  "name": "@mythxengine/desktop",
  "version": "0.1.0",
  "private": true,
  "main": "dist/main/index.js",
  "scripts": {
    "dev": "electron .",
    "build:web": "cd ../web && ELECTRON_BUILD=1 pnpm build",
    "build:main": "tsc -p tsconfig.main.json",
    "build:preload": "tsc -p tsconfig.preload.json",
    "build:electron": "pnpm build:main && pnpm build:preload",
    "build": "pnpm build:web && pnpm build:electron && electron-builder",
    "pack": "electron-builder --dir",
    "dist": "electron-builder"
  },
  "dependencies": {
    "electron-is-dev": "^3.0.1",
    "electron-store": "^8.1.0",
    "get-port": "^7.0.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "electron": "^28.0.0",
    "electron-builder": "^24.9.0",
    "typescript": "^5.3.0"
  }
}
```

### Step 2: TypeScript Configuration

**File**: `apps/desktop/tsconfig.main.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "outDir": "dist/main",
    "rootDir": "src/main",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src/main/**/*"]
}
```

**File**: `apps/desktop/tsconfig.preload.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "outDir": "dist/preload",
    "rootDir": "src/preload",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src/preload/**/*"]
}
```

### Step 3: Main Process Entry Point

**File**: `apps/desktop/src/main/index.ts`

```typescript
import { app, BrowserWindow, shell } from "electron";
import * as path from "path";
import isDev from "electron-is-dev";
import { startNextServer, stopNextServer } from "./server-manager";
import { initializeDatabase } from "./database";
import { findAvailablePort } from "./port-finder";

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let serverPort: number | null = null;

// Data paths
const USER_DATA_PATH = app.getPath("userData");
const DATA_DIR = path.join(USER_DATA_PATH, "data");
const DATABASE_PATH = path.join(DATA_DIR, "rpg-mcp.db");
const LOGS_PATH = app.getPath("logs");

// Environment for child processes
const childEnv = {
  ...process.env,
  DATABASE_TYPE: "sqlite",
  DATABASE_URL: `file:${DATABASE_PATH}`,
  RPG_MCP_DATA_DIR: DATA_DIR,
  NEXT_PUBLIC_AGENT_MODE: "direct",
  NODE_ENV: "production",
};

function createSplashWindow(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 400,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  splash.loadFile(path.join(__dirname, "../resources/splash.html"));
  return splash;
}

function createMainWindow(port: number): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    show: false, // Show after ready
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Open external links in default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Load the app
  const appUrl = isDev ? `http://localhost:${port}` : `http://localhost:${port}`;

  win.loadURL(appUrl);

  win.once("ready-to-show", () => {
    if (splashWindow) {
      splashWindow.close();
      splashWindow = null;
    }
    win.show();
    win.focus();
  });

  win.on("closed", () => {
    mainWindow = null;
  });

  return win;
}

async function startup() {
  console.log("[Electron] Starting RPG MCP Desktop...");
  console.log(`[Electron] User data: ${USER_DATA_PATH}`);
  console.log(`[Electron] Data dir: ${DATA_DIR}`);

  // Show splash
  splashWindow = createSplashWindow();

  try {
    // Initialize database directory
    await initializeDatabase(DATA_DIR, DATABASE_PATH);

    // Find available port
    serverPort = await findAvailablePort(3000);
    console.log(`[Electron] Using port ${serverPort}`);

    // Start Next.js server
    await startNextServer(serverPort, childEnv);

    // Create main window
    mainWindow = createMainWindow(serverPort);
  } catch (error) {
    console.error("[Electron] Startup failed:", error);
    app.quit();
  }
}

async function shutdown() {
  console.log("[Electron] Shutting down...");
  await stopNextServer();
}

// App lifecycle
app.whenReady().then(startup);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverPort) {
    mainWindow = createMainWindow(serverPort);
  }
});

app.on("before-quit", async (event) => {
  event.preventDefault();
  await shutdown();
  app.exit(0);
});
```

### Step 4: Server Manager

**File**: `apps/desktop/src/main/server-manager.ts`

```typescript
import { spawn, ChildProcess } from "child_process";
import * as path from "path";
import * as fs from "fs";

let serverProcess: ChildProcess | null = null;

const HEALTH_CHECK_INTERVAL = 500;
const HEALTH_CHECK_TIMEOUT = 30000;

function getServerPath(): string {
  // In packaged app, server is in resources/server
  const resourcesPath = process.resourcesPath || path.join(__dirname, "../../..");
  return path.join(resourcesPath, "server");
}

async function waitForServer(port: number): Promise<void> {
  const startTime = Date.now();
  const healthUrl = `http://localhost:${port}/api/health`;

  while (Date.now() - startTime < HEALTH_CHECK_TIMEOUT) {
    try {
      const response = await fetch(healthUrl);
      if (response.ok) {
        console.log(`[ServerManager] Server ready on port ${port}`);
        return;
      }
    } catch {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, HEALTH_CHECK_INTERVAL));
  }

  throw new Error(`Server failed to start within ${HEALTH_CHECK_TIMEOUT}ms`);
}

export async function startNextServer(port: number, env: NodeJS.ProcessEnv): Promise<void> {
  const serverPath = getServerPath();
  const serverScript = path.join(serverPath, "server.js");

  if (!fs.existsSync(serverScript)) {
    throw new Error(`Server script not found: ${serverScript}`);
  }

  console.log(`[ServerManager] Starting Next.js server from ${serverPath}`);

  serverProcess = spawn("node", [serverScript], {
    cwd: serverPath,
    env: {
      ...env,
      PORT: String(port),
      HOSTNAME: "localhost",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProcess.stdout?.on("data", (data) => {
    console.log(`[Next.js] ${data.toString().trim()}`);
  });

  serverProcess.stderr?.on("data", (data) => {
    console.error(`[Next.js] ${data.toString().trim()}`);
  });

  serverProcess.on("error", (error) => {
    console.error("[ServerManager] Process error:", error);
  });

  serverProcess.on("exit", (code, signal) => {
    console.log(`[ServerManager] Server exited with code ${code}, signal ${signal}`);
    serverProcess = null;
  });

  await waitForServer(port);
}

export async function stopNextServer(): Promise<void> {
  if (!serverProcess) return;

  return new Promise((resolve) => {
    serverProcess!.on("exit", () => {
      serverProcess = null;
      resolve();
    });

    // Graceful shutdown
    serverProcess!.kill("SIGTERM");

    // Force kill after timeout
    setTimeout(() => {
      if (serverProcess) {
        serverProcess.kill("SIGKILL");
        serverProcess = null;
        resolve();
      }
    }, 5000);
  });
}
```

### Step 5: Database Initialization

**File**: `apps/desktop/src/main/database.ts`

```typescript
import * as fs from "fs";
import * as path from "path";

export async function initializeDatabase(dataDir: string, dbPath: string): Promise<void> {
  // Ensure data directory exists
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
    console.log(`[Database] Created data directory: ${dataDir}`);
  }

  // Database file will be created by PayloadCMS/SQLite on first run
  if (fs.existsSync(dbPath)) {
    console.log(`[Database] Using existing database: ${dbPath}`);
  } else {
    console.log(`[Database] Database will be created at: ${dbPath}`);
  }

  // Create subdirectories for world packs, sessions, etc.
  const subdirs = ["worlds", "books", "rules"];
  for (const subdir of subdirs) {
    const subdirPath = path.join(dataDir, subdir);
    if (!fs.existsSync(subdirPath)) {
      fs.mkdirSync(subdirPath, { recursive: true });
    }
  }
}
```

### Step 6: Port Finder

**File**: `apps/desktop/src/main/port-finder.ts`

```typescript
import getPort from "get-port";

export async function findAvailablePort(preferredPort: number): Promise<number> {
  return getPort({ port: [preferredPort, preferredPort + 1, preferredPort + 2] });
}
```

### Step 7: Preload Script

**File**: `apps/desktop/src/preload/index.ts`

```typescript
import { contextBridge, ipcRenderer } from "electron";

// Expose safe APIs to renderer
contextBridge.exposeInMainWorld("electronAPI", {
  getVersion: () => ipcRenderer.invoke("get-version"),
  getPlatform: () => process.platform,
  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),
});

// Type declaration for renderer
declare global {
  interface Window {
    electronAPI: {
      getVersion: () => Promise<string>;
      getPlatform: () => string;
      openExternal: (url: string) => Promise<void>;
    };
  }
}
```

### Step 8: Splash Screen

**File**: `apps/desktop/resources/splash.html`

```html
<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    <style>
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
        color: white;
        height: 100vh;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        -webkit-app-region: drag;
        border-radius: 12px;
        overflow: hidden;
      }
      .logo {
        font-size: 48px;
        margin-bottom: 20px;
      }
      .title {
        font-size: 24px;
        font-weight: 600;
        margin-bottom: 30px;
      }
      .loader {
        width: 40px;
        height: 40px;
        border: 3px solid rgba(255, 255, 255, 0.1);
        border-top-color: #e94560;
        border-radius: 50%;
        animation: spin 1s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      .status {
        margin-top: 20px;
        font-size: 12px;
        opacity: 0.7;
      }
    </style>
  </head>
  <body>
    <div class="logo">🎲</div>
    <div class="title">RPG MCP</div>
    <div class="loader"></div>
    <div class="status">Starting server...</div>
  </body>
</html>
```

### Step 9: Update Next.js for Standalone Build

**File**: `apps/web/next.config.ts`

```typescript
import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  // Enable standalone output for Electron bundling
  output: process.env.ELECTRON_BUILD ? "standalone" : undefined,
  serverExternalPackages: ["@copilotkit/runtime"],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default withPayload(nextConfig);
```

### Step 10: Add Health Check Endpoint

**File**: `apps/web/src/app/api/health/route.ts`

```typescript
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}
```

## Data Locations

The Electron app stores data in platform-appropriate locations:

| Platform | Path                                     |
| -------- | ---------------------------------------- |
| macOS    | `~/Library/Application Support/RPG MCP/` |
| Windows  | `%APPDATA%/RPG MCP/`                     |
| Linux    | `~/.config/RPG MCP/`                     |

Directory structure:

```
RPG MCP/
├── data/
│   ├── rpg-mcp.db          # SQLite database
│   ├── worlds/             # World pack files
│   ├── books/              # Generated books
│   └── rules/              # Rulebook files
├── Logs/                   # Application logs
└── Cache/                  # Browser cache (managed by Electron)
```

## Testing

### Development Mode

```bash
# Build web app first
cd apps/desktop
pnpm build:web

# Run Electron in dev mode
pnpm dev
```

### Production Build Test

```bash
cd apps/desktop
pnpm pack  # Creates unpacked app for testing
```

## Files to Create

| File                                      | Purpose                |
| ----------------------------------------- | ---------------------- |
| `apps/desktop/package.json`               | Package config         |
| `apps/desktop/tsconfig.main.json`         | Main process TS config |
| `apps/desktop/tsconfig.preload.json`      | Preload TS config      |
| `apps/desktop/src/main/index.ts`          | Entry point            |
| `apps/desktop/src/main/server-manager.ts` | Next.js management     |
| `apps/desktop/src/main/database.ts`       | SQLite setup           |
| `apps/desktop/src/main/port-finder.ts`    | Port allocation        |
| `apps/desktop/src/preload/index.ts`       | IPC bridge             |
| `apps/desktop/resources/splash.html`      | Loading screen         |
| `apps/web/next.config.ts`                 | Update for standalone  |
| `apps/web/src/app/api/health/route.ts`    | Health endpoint        |

## Next Phase

Once the Electron shell works, proceed to [Phase 4: Build Pipeline](./phase-4-build-pipeline.md).
