# Phase 4: Build Pipeline

Set up electron-builder configuration and GitHub Actions for cross-platform builds.

## Overview

This phase configures:

1. electron-builder for creating installers
2. GitHub Actions workflow for automated builds
3. Code signing for macOS and Windows
4. Auto-update configuration

## electron-builder Configuration

### Step 1: Create Builder Config

**File**: `apps/desktop/electron-builder.yml`

```yaml
appId: com.rpgmcp.desktop
productName: RPG MCP
copyright: Copyright © 2024

# Directories
directories:
  output: release
  buildResources: resources

# Files to include
files:
  - "dist/**/*"
  - "node_modules/**/*"
  - "!node_modules/**/*.{md,map,ts}"

# Bundle the standalone Next.js server
extraResources:
  - from: "../web/.next/standalone"
    to: "server"
    filter:
      - "**/*"
      - "!**/*.map"
      - "!**/node_modules/.cache/**"
  - from: "../web/.next/static"
    to: "server/.next/static"
  - from: "../web/public"
    to: "server/public"

# macOS configuration
mac:
  target:
    - target: dmg
      arch: [x64, arm64]
    - target: zip
      arch: [x64, arm64]
  category: public.app-category.games
  icon: resources/icons/icon.icns
  hardenedRuntime: true
  gatekeeperAssess: false
  entitlements: resources/entitlements.mac.plist
  entitlementsInherit: resources/entitlements.mac.plist

# macOS DMG settings
dmg:
  contents:
    - x: 130
      y: 220
    - x: 410
      y: 220
      type: link
      path: /Applications
  window:
    width: 540
    height: 380

# Windows configuration
win:
  target:
    - target: nsis
      arch: [x64]
  icon: resources/icons/icon.ico
  # Code signing - requires EV certificate
  # sign: "./sign.js"
  # certificateSubjectName: "Your Company Name"

# NSIS installer settings
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true

# Linux configuration
linux:
  target:
    - target: AppImage
      arch: [x64]
    - target: deb
      arch: [x64]
  category: Game
  icon: resources/icons

# Auto-update configuration
publish:
  provider: github
  owner: your-org
  repo: rpg-mcp
  releaseType: release

# Compression
compression: maximum

# Build version from package.json
buildVersion: ${version}
```

### Step 2: macOS Entitlements

**File**: `apps/desktop/resources/entitlements.mac.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-jit</key>
  <true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
  <true/>
  <key>com.apple.security.cs.disable-library-validation</key>
  <true/>
  <key>com.apple.security.network.client</key>
  <true/>
  <key>com.apple.security.network.server</key>
  <true/>
  <key>com.apple.security.files.user-selected.read-write</key>
  <true/>
</dict>
</plist>
```

### Step 3: Update Package Scripts

**File**: `apps/desktop/package.json` (scripts section)

```json
{
  "scripts": {
    "dev": "electron .",
    "build:web": "cd ../web && ELECTRON_BUILD=1 pnpm build",
    "build:main": "tsc -p tsconfig.main.json",
    "build:preload": "tsc -p tsconfig.preload.json",
    "build:electron": "pnpm build:main && pnpm build:preload",
    "prebuild": "pnpm build:web && pnpm build:electron",
    "build": "electron-builder",
    "build:mac": "electron-builder --mac",
    "build:win": "electron-builder --win",
    "build:linux": "electron-builder --linux",
    "build:all": "electron-builder -mwl",
    "pack": "electron-builder --dir",
    "release": "electron-builder --publish always"
  }
}
```

## GitHub Actions Workflow

### Step 4: Create Workflow File

**File**: `.github/workflows/desktop-build.yml`

```yaml
name: Desktop Build

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:
    inputs:
      version:
        description: 'Version to build (e.g., 1.0.0)'
        required: false

jobs:
  build:
    strategy:
      matrix:
        include:
          - os: macos-latest
            platform: mac
          - os: ubuntu-latest
            platform: linux
          - os: windows-latest
            platform: win

    runs-on: ${{ matrix.os }}

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Setup pnpm
        uses: pnpm/action-setup@v2
        with:
          version: 8

      - name: Get pnpm store directory
        shell: bash
        run: |
          echo "STORE_PATH=$(pnpm store path --silent)" >> $GITHUB_ENV

      - name: Setup pnpm cache
        uses: actions/cache@v4
        with:
          path: ${{ env.STORE_PATH }}
          key: ${{ runner.os }}-pnpm-store-${{ hashFiles('**/pnpm-lock.yaml') }}
          restore-keys: |
            ${{ runner.os }}-pnpm-store-

      - name: Install dependencies
        run: pnpm install

      - name: Build packages
        run: pnpm build

      # macOS specific
      - name: Import macOS certificates
        if: matrix.platform == 'mac'
        env:
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          KEYCHAIN_PASSWORD: ${{ secrets.KEYCHAIN_PASSWORD }}
        run: |
          echo $APPLE_CERTIFICATE | base64 --decode > certificate.p12
          security create-keychain -p "$KEYCHAIN_PASSWORD" build.keychain
          security default-keychain -s build.keychain
          security unlock-keychain -p "$KEYCHAIN_PASSWORD" build.keychain
          security import certificate.p12 -k build.keychain -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
          security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" build.keychain

      - name: Build desktop app (macOS)
        if: matrix.platform == 'mac'
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_ID_PASSWORD: ${{ secrets.APPLE_ID_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
        run: |
          cd apps/desktop
          pnpm build:mac

      # Windows specific
      - name: Build desktop app (Windows)
        if: matrix.platform == 'win'
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          cd apps/desktop
          pnpm build:win

      # Linux specific
      - name: Build desktop app (Linux)
        if: matrix.platform == 'linux'
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          cd apps/desktop
          pnpm build:linux

      - name: Upload artifacts
        uses: actions/upload-artifact@v4
        with:
          name: desktop-${{ matrix.platform }}
          path: |
            apps/desktop/release/*.dmg
            apps/desktop/release/*.zip
            apps/desktop/release/*.exe
            apps/desktop/release/*.AppImage
            apps/desktop/release/*.deb
          if-no-files-found: error

  release:
    needs: build
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v')

    steps:
      - name: Download all artifacts
        uses: actions/download-artifact@v4
        with:
          path: artifacts

      - name: Create Release
        uses: softprops/action-gh-release@v1
        with:
          files: |
            artifacts/**/*.dmg
            artifacts/**/*.zip
            artifacts/**/*.exe
            artifacts/**/*.AppImage
            artifacts/**/*.deb
          draft: true
          generate_release_notes: true
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## Code Signing Setup

### macOS Code Signing

Requirements:
- Apple Developer account ($99/year)
- Developer ID Application certificate
- Notarization credentials

**Secrets to configure in GitHub:**
- `APPLE_CERTIFICATE`: Base64-encoded .p12 file
- `APPLE_CERTIFICATE_PASSWORD`: Certificate password
- `KEYCHAIN_PASSWORD`: Temporary keychain password
- `APPLE_ID`: Apple Developer email
- `APPLE_ID_PASSWORD`: App-specific password
- `APPLE_TEAM_ID`: Team ID from developer account

**Export certificate:**
```bash
# Export from Keychain Access as .p12
base64 -i certificate.p12 -o certificate.txt
# Use contents of certificate.txt as APPLE_CERTIFICATE secret
```

### Windows Code Signing

Requirements:
- EV Code Signing certificate (~$400/year)
- Hardware token (often USB)

**For CI/CD:**
- Use Azure SignTool or similar cloud signing service
- Or use a self-hosted runner with hardware token

**File**: `apps/desktop/sign.js` (example)

```javascript
exports.default = async function(configuration) {
  // Azure SignTool example
  require('child_process').execSync(
    `AzureSignTool sign -kvu "${process.env.AZURE_KEY_VAULT_URL}" ` +
    `-kvi "${process.env.AZURE_CLIENT_ID}" ` +
    `-kvt "${process.env.AZURE_TENANT_ID}" ` +
    `-kvs "${process.env.AZURE_CLIENT_SECRET}" ` +
    `-kvc "${process.env.AZURE_CERT_NAME}" ` +
    `-tr http://timestamp.digicert.com ` +
    `-v "${configuration.path}"`,
    { stdio: 'inherit' }
  );
};
```

## Auto-Updates

### Step 5: Configure Auto-Updater

**File**: `apps/desktop/src/main/auto-updater.ts`

```typescript
import { autoUpdater } from 'electron-updater';
import { BrowserWindow, dialog } from 'electron';

export function setupAutoUpdater(mainWindow: BrowserWindow) {
  // Configure
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  // Check for updates every 4 hours
  setInterval(() => {
    autoUpdater.checkForUpdates();
  }, 4 * 60 * 60 * 1000);

  // Initial check
  autoUpdater.checkForUpdates();

  // Events
  autoUpdater.on('update-available', (info) => {
    dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Update Available',
        message: `Version ${info.version} is available. Download now?`,
        buttons: ['Download', 'Later'],
      })
      .then((result) => {
        if (result.response === 0) {
          autoUpdater.downloadUpdate();
        }
      });
  });

  autoUpdater.on('update-downloaded', () => {
    dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        title: 'Update Ready',
        message: 'Update downloaded. Restart now to install?',
        buttons: ['Restart', 'Later'],
      })
      .then((result) => {
        if (result.response === 0) {
          autoUpdater.quitAndInstall();
        }
      });
  });

  autoUpdater.on('error', (error) => {
    console.error('[AutoUpdater] Error:', error);
  });
}
```

**Update main/index.ts:**

```typescript
import { setupAutoUpdater } from './auto-updater';

// After main window is created:
if (!isDev) {
  setupAutoUpdater(mainWindow);
}
```

### Step 6: Add electron-updater dependency

```bash
cd apps/desktop
pnpm add electron-updater
```

## Build Verification

### Local Build Test

```bash
cd apps/desktop

# Build for current platform (unpacked)
pnpm pack

# Test the unpacked app
# macOS: open release/mac/RPG\ MCP.app
# Windows: ./release/win-unpacked/RPG\ MCP.exe
# Linux: ./release/linux-unpacked/rpg-mcp
```

### CI Build Test

1. Create a test tag: `git tag v0.0.1-test`
2. Push: `git push origin v0.0.1-test`
3. Watch GitHub Actions for build results
4. Download artifacts and test installers

## Estimated Build Output Sizes

| Platform | File | Size |
|----------|------|------|
| macOS x64 | RPG-MCP-x.x.x-x64.dmg | ~95 MB |
| macOS arm64 | RPG-MCP-x.x.x-arm64.dmg | ~90 MB |
| Windows | RPG-MCP-Setup-x.x.x.exe | ~100 MB |
| Linux | RPG-MCP-x.x.x.AppImage | ~105 MB |
| Linux | rpg-mcp_x.x.x_amd64.deb | ~95 MB |

## Files to Create

| File | Purpose |
|------|---------|
| `apps/desktop/electron-builder.yml` | Builder config |
| `apps/desktop/resources/entitlements.mac.plist` | macOS entitlements |
| `apps/desktop/src/main/auto-updater.ts` | Update system |
| `.github/workflows/desktop-build.yml` | CI/CD workflow |

## Repository Secrets Required

| Secret | Purpose |
|--------|---------|
| `APPLE_CERTIFICATE` | macOS code signing |
| `APPLE_CERTIFICATE_PASSWORD` | Certificate password |
| `KEYCHAIN_PASSWORD` | Temporary keychain |
| `APPLE_ID` | Notarization |
| `APPLE_ID_PASSWORD` | Notarization |
| `APPLE_TEAM_ID` | Notarization |
| (Windows secrets if using cloud signing) | Windows code signing |

## Release Process

1. Update version in `apps/desktop/package.json`
2. Commit: `git commit -am "Release v1.0.0"`
3. Tag: `git tag v1.0.0`
4. Push: `git push && git push --tags`
5. GitHub Actions builds all platforms
6. Review draft release on GitHub
7. Publish release

## Next Phase

Once builds are working, proceed to [Phase 5: Licensing](./phase-5-licensing.md).
