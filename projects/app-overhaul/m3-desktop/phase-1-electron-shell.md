# M3 Phase 1: Electron Shell Setup

**Duration**: 1 week
**Owner**: Desktop Lead
**Dependencies**: M1 + M2 complete

---

## Overview

Create the Electron desktop shell that wraps the Next.js standalone server. Pattern based on Automaker's proven approach: main process spawns server subprocess, preload exposes secure IPC bridge, renderer hosts React app.

**Reference**: Automaker `apps/ui/src/main.ts`, `apps/ui/src/preload.ts`

---

## Sub-Phases

### Sub-Phase 0: Package Structure (2 days)

**Goal**: Set up the desktop package with proper build configuration.

**Create Structure**:
```
packages/desktop/
├── src/
│   ├── main.ts              # Electron main process
│   ├── preload.ts           # IPC bridge (contextBridge)
│   ├── renderer.tsx         # React entry point
│   └── types/
│       └── electron.ts      # Window type extensions
├── public/
│   ├── icon.png             # App icon (macOS/Linux)
│   └── icon.ico             # App icon (Windows)
├── electron-builder.json    # Build config
├── vite.config.ts           # Vite + Electron plugin
├── tsconfig.json
└── package.json
```

**Files to Create**:
- [ ] `package.json` with:
  - `main: "dist-electron/main.js"`
  - `homepage: "./"`
  - `electron` dev dependency
  - `vite-plugin-electron` dev dependency
  - `electron-builder` dev dependency
- [ ] `vite.config.ts` with electron plugin
- [ ] `tsconfig.json` extending root config
- [ ] `electron-builder.json` with platform-specific config

**Verification**:
```bash
npm run dev          # Should compile and not error
npm run build        # Should produce dist-electron/main.js
```

---

### Sub-Phase 1: Main Process (3 days)

**Goal**: Implement main process that spawns MCP server and manages window.

**Main Responsibilities**:
1. Start MCP server subprocess
2. Create BrowserWindow
3. Handle IPC messages
4. Manage application lifecycle

**File**: `packages/desktop/src/main.ts`

**Key Code**:

```typescript
import { app, BrowserWindow, ipcMain } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import path from 'path'
import fs from 'fs'

let mainWindow: BrowserWindow | null = null
let serverProcess: ChildProcess | null = null
let serverUrl: string | null = null

// Server startup
async function startMCPServer(): Promise<string> {
  const isDev = !app.isPackaged
  const serverDir = isDev
    ? path.join(__dirname, '../../mcp-server')
    : path.join(process.resourcesPath, 'mcp-server')

  const port = await findAvailablePort(3030)

  // Determine runtime based on environment
  const command = isDev ? 'tsx' : 'node'
  const args = isDev
    ? ['watch', '--clear-screen=false', 'src/index.ts']
    : [path.join(serverDir, 'dist/index.js')]

  // Data directory
  const dataDir = path.join(app.getPath('userData'), 'data')
  fs.mkdirSync(dataDir, { recursive: true })

  // Start server process
  serverProcess = spawn(command, args, {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: isDev ? 'development' : 'production',
      RPG_MCP_DATA_DIR: dataDir,
      PORT: String(port),
      ELECTRON_MODE: 'true'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })

  // Log output for debugging
  serverProcess.stdout?.on('data', (data) => {
    console.log(`[Server] ${data}`)
  })
  serverProcess.stderr?.on('data', (data) => {
    console.error(`[Server] ${data}`)
  })

  // Wait for server to be ready
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Server startup timeout'))
    }, 30000)

    serverProcess!.stdout?.on('data', (data) => {
      const output = data.toString()
      if (output.includes('listening') || output.includes('ready')) {
        clearTimeout(timeout)
        resolve(`http://localhost:${port}`)
      }
    })
  })
}

// Port discovery
async function findAvailablePort(startPort: number): Promise<number> {
  const net = require('net')

  for (let port = startPort; port < startPort + 100; port++) {
    const server = net.createServer()

    return new Promise((resolve) => {
      server.once('error', () => {
        resolve(findAvailablePort(port + 1))
      })
      server.once('listening', () => {
        server.close()
        resolve(port)
      })
      server.listen(port)
    })
  }
}

// Window creation
async function createWindow() {
  // Start server before creating window
  if (!serverUrl) {
    try {
      serverUrl = await startMCPServer()
    } catch (error) {
      console.error('Failed to start server:', error)
      // Could show error dialog here
      app.quit()
      return
    }
  }

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true
    },
    icon: path.join(
      __dirname,
      process.platform === 'win32'
        ? '../../public/icon.ico'
        : '../../public/icon.png'
    )
  })

  // Load app
  if (app.isPackaged) {
    mainWindow.loadURL(serverUrl)
  } else {
    mainWindow.loadURL(serverUrl)
    mainWindow.webContents.openDevTools()
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// App lifecycle
app.on('ready', createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow()
  }
})

// Cleanup on exit
app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill()
  }
})

// IPC Handlers
ipcMain.handle('app:getServerUrl', () => serverUrl)
ipcMain.handle('app:getDataDir', () => path.join(app.getPath('userData'), 'data'))
ipcMain.handle('app:getVersion', () => app.getVersion())
```

**Acceptance Criteria**:
- [ ] Main process starts without errors
- [ ] Server subprocess spawned and running
- [ ] Window opens and displays content
- [ ] IPC handlers respond correctly
- [ ] Window state persists across sessions
- [ ] Server process terminates on app close

---

### Sub-Phase 2: Preload Script (2 days)

**Goal**: Create secure IPC bridge exposing minimal API to renderer.

**File**: `packages/desktop/src/preload.ts`

**Pattern**: Expose only what renderer needs, use Promises (never synchronous).

```typescript
import { contextBridge, ipcRenderer } from 'electron'

interface ElectronAPI {
  // Platform info
  platform: NodeJS.Platform
  isElectron: boolean
  isDev: boolean

  // Server communication
  getServerUrl: () => Promise<string>
  getDataDir: () => Promise<string>
  getVersion: () => Promise<string>

  // Native operations
  openExternalLink: (url: string) => Promise<void>
  openInEditor: (filePath: string, line?: number, col?: number) => Promise<void>

  // File operations
  selectDirectory: () => Promise<string | null>
  selectFile: (filters?: any) => Promise<string | null>
}

const electronAPI: ElectronAPI = {
  platform: process.platform,
  isElectron: true,
  isDev: !process.env.ELECTRON_IS_PROD,

  getServerUrl: () => ipcRenderer.invoke('app:getServerUrl'),
  getDataDir: () => ipcRenderer.invoke('app:getDataDir'),
  getVersion: () => ipcRenderer.invoke('app:getVersion'),

  openExternalLink: (url: string) =>
    ipcRenderer.invoke('shell:openExternal', url),
  openInEditor: (filePath: string, line?: number, col?: number) =>
    ipcRenderer.invoke('shell:openInEditor', { filePath, line, col }),

  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  selectFile: (filters?: any) => ipcRenderer.invoke('dialog:selectFile', filters)
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

// Type augmentation for window object
declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
```

**Acceptance Criteria**:
- [ ] Preload compiles without errors
- [ ] All APIs use async/Promise pattern
- [ ] No synchronous IPC calls
- [ ] Type definitions provided
- [ ] Renderer can access via `window.electronAPI`

---

### Sub-Phase 3: Renderer Integration (2 days)

**Goal**: Adapt existing React app to run in Electron context.

**Changes to `apps/web`**:
1. Detect Electron environment
2. Connect to spawned server instead of dev server
3. Store data in app user directory
4. Handle native APIs

**File**: `apps/web/src/app.tsx` (or similar entry)

```typescript
import { useEffect, useState } from 'react'

export function App() {
  const [serverUrl, setServerUrl] = useState<string>('')
  const [isElectron] = useState(window.electronAPI?.isElectron ?? false)

  useEffect(() => {
    if (isElectron) {
      window.electronAPI.getServerUrl().then(setServerUrl)
    } else {
      setServerUrl('http://localhost:3030')
    }
  }, [isElectron])

  if (!serverUrl) {
    return <div>Loading...</div>
  }

  // Point API calls to serverUrl instead of hardcoded localhost
  return <YourExistingApp apiBase={serverUrl} />
}
```

**Vite Config Updates**:
```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'packages/desktop/src/main.ts',
        vite: {
          build: {
            outDir: 'packages/desktop/dist-electron',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      },
      {
        entry: 'packages/desktop/src/preload.ts',
        onstart(options) {
          options.reload()
        }
      }
    ])
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:3030'
    }
  }
})
```

**Acceptance Criteria**:
- [ ] App runs in Electron window
- [ ] API calls use dynamic server URL
- [ ] Data persists across restarts
- [ ] Dev mode supports hot reload
- [ ] Build produces standalone bundle

---

### Sub-Phase 4: Build Configuration (1 day)

**Goal**: Set up electron-builder for multi-platform packaging.

**File**: `packages/desktop/electron-builder.json`

```json
{
  "appId": "com.mythxengine.app",
  "productName": "MythxEngine",
  "directories": {
    "buildResources": "public",
    "output": "dist"
  },
  "files": [
    "dist/**/*",
    "dist-electron/**/*",
    "package.json"
  ],
  "extraResources": [
    {
      "from": "../mcp-server/dist",
      "to": "mcp-server",
      "filter": ["**/*"]
    },
    {
      "from": "../mcp-server/node_modules",
      "to": "mcp-server/node_modules"
    }
  ],
  "mac": {
    "target": ["dmg", "zip"],
    "arch": ["x64", "arm64"],
    "icon": "public/icon.png",
    "category": "public.app-category.games",
    "notarize": false
  },
  "win": {
    "target": ["nsis", "portable"],
    "icon": "public/icon.ico",
    "certificateFile": null
  },
  "linux": {
    "target": ["AppImage", "deb"],
    "icon": "public/icon.png",
    "category": "Game"
  },
  "nsis": {
    "oneClick": false,
    "allowToChangeInstallationDirectory": true,
    "createDesktopShortcut": true,
    "createStartMenuShortcut": true
  }
}
```

**package.json Scripts**:
```json
{
  "scripts": {
    "dev": "vite",
    "dev:electron": "vite && electron .",
    "build": "vite build && electron-builder",
    "build:win": "vite build && electron-builder --win",
    "build:mac": "vite build && electron-builder --mac",
    "build:linux": "vite build && electron-builder --linux"
  }
}
```

**Acceptance Criteria**:
- [ ] `npm run build` produces installers for all platforms
- [ ] macOS: DMG + ZIP files
- [ ] Windows: NSIS installer + portable EXE
- [ ] Linux: AppImage + DEB package
- [ ] Bundle size < 250MB

---

## Verification

```bash
# Development
npm run dev:electron

# After building
ls dist/
# Should show:
# - MythxEngine-1.0.0.dmg (macOS)
# - MythxEngine-1.0.0.exe (Windows)
# - MythxEngine-1.0.0.AppImage (Linux)

# Test installer
# - Install on fresh machine
# - Launch app
# - Verify session persistence across restarts
```

## Acceptance Criteria

- [ ] Electron shell starts and displays app
- [ ] MCP server spawns as subprocess
- [ ] Preload bridge works (all IPC handlers respond)
- [ ] Data stored in user app directory
- [ ] Build produces multi-platform installers
- [ ] Dev mode supports hot reload
- [ ] Production build <250MB