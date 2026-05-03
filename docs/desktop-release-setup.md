# Desktop Release Setup — Sign, Notarize, Auto-Update

**Status:** Not yet implemented. The current `.github/workflows/build-desktop.yml` is a broken Electron-era stub; everything below replaces it.

**Audience:** The next engineer setting up the desktop release pipeline end-to-end. Assumes Apple Developer Program membership is already active and the team has access to the certificate/keys, but no prior Tauri-release knowledge.

**Outcome after this doc is executed:**

- Tagging `vX.Y.Z` produces a signed + notarized macOS `.dmg` (universal), a signed Windows `.exe`, and a Linux `.AppImage` — all attached to a draft GitHub Release.
- The same workflow publishes a `latest.json` manifest to Cloudflare R2 so the in-app Tauri updater can pull updates.
- Every artifact passes `spctl --assess` on macOS and `signtool verify /pa` on Windows.

---

## 1. What's wrong with the current workflow

`apps/desktop` is a Tauri 2 app (`Cargo.toml`, `src-tauri/`), but `.github/workflows/build-desktop.yml` was written against Electron-builder conventions:

| Issue                                                                                  | Impact                              |
| -------------------------------------------------------------------------------------- | ----------------------------------- |
| `pnpm --filter @mythxengine/desktop build:desktop:mac` — no such script exists         | Workflow fails on every tag         |
| Artifact glob `apps/desktop/release/*.dmg` — Tauri outputs to `target/release/bundle/` | Artifact upload finds nothing       |
| Step name "Build Electron app"                                                         | Cosmetic — flags the staleness      |
| No signing identity, no notarization                                                   | Mac would Gatekeeper-block any user |
| No updater config + no manifest publish                                                | Shipped builds can't auto-update    |

Replace the workflow wholesale rather than patching — see §6.

---

## 2. Prerequisites (Apple, Windows, Cloudflare)

### 2.1 Apple Developer account

Already in place per project context. You need:

1. **Developer ID Application certificate** (NOT "Mac App Distribution" — that's MAS only).
   - In Keychain Access: Certificate Assistant → Request a Certificate from a Certificate Authority → save CSR.
   - Apple Developer Portal → Certificates → Add → "Developer ID Application" → upload CSR → download the `.cer` → double-click to install.
   - In Keychain, find the cert + private key, right-click → Export 2 items → `developer-id.p12`. Choose a strong password — you'll need it as a GitHub secret.

2. **App-specific password for notarization.**
   - appleid.apple.com → Sign-In and Security → App-Specific Passwords → Generate.
   - Label it something like `mythx-notarytool`.

3. **Team ID.**
   - developer.apple.com → Membership → Team ID (10-char alphanumeric).

> **Alternative for notarization (recommended for CI):** App Store Connect API key instead of app-specific password. It rotates cleanly and doesn't tie release ability to one person's Apple ID. App Store Connect → Users and Access → Keys → App Store Connect API → Generate Key with "Developer" role. Download the `.p8` once (you cannot re-download). Save the **Key ID** and **Issuer ID** alongside it. The workflow below supports either; prefer the API key path if you can.

### 2.2 Windows code signing

Windows Defender SmartScreen will scare every first-time downloader off if you don't sign. Options:

- **EV (Extended Validation) cert** — instant SmartScreen reputation, ~$300/yr from DigiCert/Sectigo/SSL.com. Recommended.
- **Standard OV cert** — cheaper but reputation builds slowly (downloads + run-without-warning history).

Whichever you pick, you'll receive either a hardware token (EV) or a `.pfx` file (OV/standard). Hardware tokens can't run in GitHub-hosted Windows runners — you'll need either:

- A **cloud signing service** (DigiCert ONE, SSL.com eSigner) that exposes signing as a REST API, or
- A **self-hosted runner** with the token plugged in.

For the doc, assume cloud signing via SSL.com eSigner — easiest. Save the `eSigner` username, password, credential ID, and TOTP secret.

### 2.3 Cloudflare R2 (for updater manifest + binaries)

1. Create an R2 bucket: `mythx-desktop-releases`.
2. Generate an API token: R2 → Manage API Tokens → Create. Permissions: Object Read & Write on `mythx-desktop-releases`. Save the Access Key ID + Secret Access Key.
3. Configure a public-read custom domain or use the `r2.dev` URL — needed because the updater client must GET the manifest + binaries unauthenticated. Suggest: `dl.mythxengine.studio` mapped to the bucket.

### 2.4 Tauri updater keypair (one-time)

```bash
cd apps/desktop
pnpm tauri signer generate -w ~/.tauri/mythx_updater.key
# Outputs:
#   Private key written at: ~/.tauri/mythx_updater.key
#   Public key:             dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWdu...
```

- **Private key** stays on dev machines + in CI as `TAURI_SIGNING_PRIVATE_KEY`. **Never commit.**
- The signing key has its own password — save as `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Public key** goes into `tauri.conf.json` (see §4).

---

## 3. GitHub Actions secrets to add

Set these at **Settings → Secrets and variables → Actions** on the repo.

### macOS signing + notarization

| Secret                       | Source                                         | Notes                                                                   |
| ---------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| `APPLE_CERTIFICATE`          | base64 of `developer-id.p12`                   | `base64 -i developer-id.p12 \| pbcopy`                                  |
| `APPLE_CERTIFICATE_PASSWORD` | the password you set during export             |                                                                         |
| `APPLE_SIGNING_IDENTITY`     | `Developer ID Application: Your Name (TEAMID)` | Run `security find-identity -v -p codesigning` to copy the exact string |
| `APPLE_TEAM_ID`              | 10-char Team ID                                |                                                                         |
| `KEYCHAIN_PASSWORD`          | any random string                              | Used for the temporary keychain CI creates; never seen by humans        |

**Notarization, choose ONE path:**

App-specific password (simpler):
| `APPLE_ID` | your Apple ID email |
| `APPLE_PASSWORD` | the app-specific password from §2.1 |

OR App Store Connect API key (recommended):
| `APPLE_API_ISSUER` | Issuer ID (UUID) |
| `APPLE_API_KEY` | Key ID (10 chars) |
| `APPLE_API_KEY_PATH` | base64 of the `.p8` file |

### Windows signing (SSL.com eSigner)

| Secret                  | Source                           |
| ----------------------- | -------------------------------- |
| `ESIGNER_USERNAME`      | SSL.com account email            |
| `ESIGNER_PASSWORD`      | SSL.com account password         |
| `ESIGNER_CREDENTIAL_ID` | from SSL.com dashboard           |
| `ESIGNER_TOTP_SECRET`   | TOTP seed used to generate codes |

### Tauri updater

| Secret                               | Source                                   |
| ------------------------------------ | ---------------------------------------- |
| `TAURI_SIGNING_PRIVATE_KEY`          | contents of `~/.tauri/mythx_updater.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | the password set during keygen           |

### Cloudflare R2 (manifest + binary upload)

| Secret                 | Source                                |
| ---------------------- | ------------------------------------- |
| `R2_ACCESS_KEY_ID`     | from §2.3                             |
| `R2_SECRET_ACCESS_KEY` | from §2.3                             |
| `R2_ACCOUNT_ID`        | Cloudflare dashboard → R2 → top-right |
| `R2_BUCKET`            | `mythx-desktop-releases`              |
| `R2_PUBLIC_BASE_URL`   | e.g. `https://dl.mythxengine.studio`  |

---

## 4. Tauri config changes

Edit `apps/desktop/src-tauri/tauri.conf.json` to add bundle + updater blocks:

```jsonc
{
  // ...existing fields...
  "bundle": {
    "active": true,
    "targets": ["dmg", "app", "nsis", "appimage"],
    "icon": [
      "icons/32x32.png",
      "icons/128x128.png",
      "icons/128x128@2x.png",
      "icons/icon.icns",
      "icons/icon.ico",
    ],
    "category": "Entertainment",
    "shortDescription": "MythX Engine — local-first TTRPG companion",
    "longDescription": "Generate worlds, run sessions, chat with your party. Runs entirely on your hardware.",
    "macOS": {
      "minimumSystemVersion": "11.0",
      "signingIdentity": "-", // overridden by env var in CI
      "providerShortName": null,
      "entitlements": "entitlements.plist",
    },
    "windows": {
      "wix": null,
      "nsis": {
        "installerIcon": "icons/icon.ico",
        "installMode": "perMachine",
      },
    },
  },
  "plugins": {
    "updater": {
      "active": true,
      "endpoints": ["https://dl.mythxengine.studio/{{target}}/{{arch}}/{{current_version}}"],
      "dialog": false,
      "pubkey": "PASTE_PUBLIC_KEY_FROM_§2.4_HERE",
    },
  },
}
```

Create `apps/desktop/src-tauri/entitlements.plist`:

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
  </dict>
</plist>
```

(JIT + unsigned-executable + disable-library-validation are needed because the bundled webview JIT-compiles JS. Don't strip these — notarization will succeed but the app will crash on launch.)

Add Cargo dependency for the updater plugin in `apps/desktop/src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-plugin-updater = "2"
```

And register it in `apps/desktop/src-tauri/src/main.rs` (or `lib.rs` if that's the entry):

```rust
tauri::Builder::default()
    .plugin(tauri_plugin_updater::Builder::new().build())
    // ...rest of the builder chain
```

---

## 5. The new release workflow

Replace `.github/workflows/build-desktop.yml` with the following. Key differences from the current stub:

- Uses `tauri-apps/tauri-action@v0` (handles signing + notarization on macOS, signtool on Windows, plus correct artifact globs).
- Drops Linux from the signing matrix (no signing needed; AppImage is fine unsigned).
- Single `release` job at the end uploads everything to R2 and patches the updater manifest.

```yaml
name: Build Desktop App

on:
  push:
    tags: ["v*"]
  workflow_dispatch:

permissions:
  contents: write

env:
  FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: "true" # remove when GH actions update past node20

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - os: macos-14 # Apple Silicon runner — universal binary built via Cargo target
            platform: macos
            args: --target universal-apple-darwin
          - os: windows-latest
            platform: windows
            args: ""
          - os: ubuntu-22.04
            platform: linux
            args: ""

    runs-on: ${{ matrix.os }}

    steps:
      - uses: actions/checkout@v6

      - uses: pnpm/action-setup@v6
        with:
          version: 9.15.0

      - uses: actions/setup-node@v6
        with:
          node-version: 22
          cache: pnpm

      - name: Install Rust (stable)
        uses: dtolnay/rust-toolchain@stable

      - name: Add macOS Rust targets (universal binary)
        if: matrix.platform == 'macos'
        run: |
          rustup target add aarch64-apple-darwin
          rustup target add x86_64-apple-darwin

      - name: Install Linux deps
        if: matrix.platform == 'linux'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Build workspace packages
        run: pnpm build

      - name: Build + sign + notarize (macOS)
        if: matrix.platform == 'macos'
        uses: tauri-apps/tauri-action@v0
        env:
          # Signing
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
          KEYCHAIN_PASSWORD: ${{ secrets.KEYCHAIN_PASSWORD }}
          # Notarization (App Store Connect API key path)
          APPLE_API_ISSUER: ${{ secrets.APPLE_API_ISSUER }}
          APPLE_API_KEY: ${{ secrets.APPLE_API_KEY }}
          APPLE_API_KEY_PATH: ${{ secrets.APPLE_API_KEY_PATH }}
          # Updater signing
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
        with:
          projectPath: apps/desktop
          args: ${{ matrix.args }}

      - name: Build + sign (Windows, SSL.com eSigner)
        if: matrix.platform == 'windows'
        uses: tauri-apps/tauri-action@v0
        env:
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
          # eSigner picks these up via the post-build sign step below
          ESIGNER_USERNAME: ${{ secrets.ESIGNER_USERNAME }}
          ESIGNER_PASSWORD: ${{ secrets.ESIGNER_PASSWORD }}
          ESIGNER_CREDENTIAL_ID: ${{ secrets.ESIGNER_CREDENTIAL_ID }}
          ESIGNER_TOTP_SECRET: ${{ secrets.ESIGNER_TOTP_SECRET }}
        with:
          projectPath: apps/desktop

      - name: Build (Linux, no signing)
        if: matrix.platform == 'linux'
        uses: tauri-apps/tauri-action@v0
        env:
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
        with:
          projectPath: apps/desktop

      - name: Upload artifacts
        uses: actions/upload-artifact@v7
        with:
          name: mythx-${{ matrix.platform }}
          path: |
            apps/desktop/src-tauri/target/release/bundle/dmg/*.dmg
            apps/desktop/src-tauri/target/release/bundle/macos/*.app.tar.gz
            apps/desktop/src-tauri/target/release/bundle/macos/*.app.tar.gz.sig
            apps/desktop/src-tauri/target/universal-apple-darwin/release/bundle/dmg/*.dmg
            apps/desktop/src-tauri/target/universal-apple-darwin/release/bundle/macos/*.app.tar.gz*
            apps/desktop/src-tauri/target/release/bundle/nsis/*.exe
            apps/desktop/src-tauri/target/release/bundle/nsis/*.exe.sig
            apps/desktop/src-tauri/target/release/bundle/appimage/*.AppImage
            apps/desktop/src-tauri/target/release/bundle/appimage/*.AppImage.sig
          if-no-files-found: error

  publish:
    needs: build
    runs-on: ubuntu-latest
    if: startsWith(github.ref, 'refs/tags/v')

    steps:
      - uses: actions/checkout@v6

      - uses: actions/download-artifact@v8
        with:
          path: dist
          merge-multiple: true

      - name: Generate updater manifest (latest.json)
        run: |
          node .github/scripts/build-updater-manifest.mjs \
            --version "${GITHUB_REF#refs/tags/v}" \
            --dist dist \
            --base-url "${{ secrets.R2_PUBLIC_BASE_URL }}" \
            --out latest.json

      - name: Upload binaries + manifest to R2
        uses: cloudflare/wrangler-action@v3
        env:
          FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: "true"
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.R2_ACCOUNT_ID }}
          command: |
            r2 object put ${{ secrets.R2_BUCKET }}/${GITHUB_REF#refs/tags/v}/ --recursive --file dist/
            r2 object put ${{ secrets.R2_BUCKET }}/latest.json --file latest.json --content-type application/json

      - name: Create GitHub Release
        uses: softprops/action-gh-release@v3
        with:
          files: dist/**/*
          draft: true
          generate_release_notes: true
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

You'll also need `.github/scripts/build-updater-manifest.mjs` — small Node script that walks the `dist/` directory, reads each `.sig` file, and emits the JSON shape Tauri's updater expects:

```json
{
  "version": "0.2.0",
  "notes": "See the GitHub Release for changelog.",
  "pub_date": "2026-05-03T12:00:00Z",
  "platforms": {
    "darwin-aarch64": {
      "signature": "<contents of .sig>",
      "url": "https://dl.mythxengine.studio/0.2.0/MythX-Engine_0.2.0_universal.app.tar.gz"
    },
    "darwin-x86_64": {
      /* same */
    },
    "windows-x86_64": {
      "signature": "<sig>",
      "url": "https://dl.mythxengine.studio/0.2.0/MythX-Engine_0.2.0_x64-setup.nsis.zip"
    },
    "linux-x86_64": {
      "signature": "<sig>",
      "url": "https://dl.mythxengine.studio/0.2.0/MythX-Engine_0.2.0_amd64.AppImage"
    }
  }
}
```

Implementation note: keep the script under ~80 lines. Read `process.argv` flags, glob the dist dir, write JSON. No deps — use Node built-ins.

---

## 6. Smoke test plan (run before announcing release)

After tagging `v0.1.1` (or any test tag), verify each artifact:

### macOS

```bash
# Download from the GitHub Release draft
curl -LO https://dl.mythxengine.studio/0.1.1/MythX-Engine_0.1.1_universal.dmg

# 1. Signature valid?
codesign --verify --deep --strict --verbose=2 /Volumes/MythX-Engine/MythX-Engine.app

# 2. Notarized + accepted by Gatekeeper?
spctl --assess --type execute --verbose /Volumes/MythX-Engine/MythX-Engine.app
# Expected: "accepted source=Notarized Developer ID"

# 3. Notarization ticket stapled?
stapler validate /Volumes/MythX-Engine/MythX-Engine.app
# Expected: "validated"
```

If all three pass, the app will launch on a clean Mac (no developer mode, no right-click-open) without warnings.

### Windows

On a clean Windows VM:

1. Download the `.exe`, double-click. SmartScreen should NOT flag it (with EV cert) or should let you click through after a few seconds (standard cert).
2. Right-click → Properties → Digital Signatures tab. Verify signer = your org name, timestamp present.

### Linux

```bash
chmod +x MythX-Engine_0.1.1_amd64.AppImage
./MythX-Engine_0.1.1_amd64.AppImage
```

Should launch without further setup. AppImage is unsigned by design.

### Updater end-to-end

1. Install version `0.1.0` on a Mac.
2. Run the workflow for tag `v0.1.1`.
3. Launch `0.1.0`. Within a few minutes the in-app updater should detect the new version, download, install on relaunch.
4. If it doesn't, check `~/Library/Logs/studio.protolabs.mythx/` for updater errors.

---

## 7. Common failures and how to debug

| Symptom                                                        | Likely cause / fix                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `errSecInternalComponent` during signing                       | Keychain was created but not unlocked. The tauri-action handles this when `KEYCHAIN_PASSWORD` is set; check it's present.             |
| Notarization succeeds but `spctl` says "rejected"              | Likely a hardened-runtime entitlement is missing. Re-read `entitlements.plist` — JIT + unsigned-memory are required for the webview.  |
| `Error: failed to bundle project: error running bundle_dmg.sh` | `productName` in `tauri.conf.json` has a special char. Stick to ASCII.                                                                |
| Mac app crashes on launch with `dyld: Symbol not found`        | Built on macOS 14 but `minimumSystemVersion` set to 11.0; the cargo target wasn't pinned. Add `MACOSX_DEPLOYMENT_TARGET=11.0` to env. |
| Updater says "no updates" even after publish                   | Cloudflare cache. Either set `Cache-Control: no-cache` on `latest.json` or version the URL.                                           |
| eSigner returns "TOTP invalid"                                 | Clock skew on the GH runner. Add a `actions/timezone-action` step before signing, or pad with a 30s sleep.                            |
| Notarization log says "The signature of the binary is invalid" | The Tauri sidecar binaries (Node, etc.) weren't signed. Check `bundle.macOS.signingIdentity` and that all bundled execs sign.         |

---

## 8. Once this works — followup tracks

These are out of scope for the initial setup but worth queuing:

- **Sparkle-style differential updates.** Tauri 2's updater downloads full `.tar.gz` each time. For 50 MB+ bundles this is fine; over 200 MB consider `tauri-plugin-binary-update` or moving to delta packages.
- **Channels** (stable / beta). Add `--channel` arg to the workflow + a second R2 prefix; Tauri updater supports endpoint templating.
- **Crash reporting.** Sentry-electron equivalent for Tauri is `tauri-plugin-sentry`. Wire it after the first paid users land.
- **Auto-rollback on failed update.** Tauri 2 doesn't ship this; you'd build it (compare versions on launch, restore previous if it crashes within N seconds).

---

## 9. Handoff checklist

Before declaring this work done:

- [ ] All secrets from §3 set on the repo
- [ ] `apps/desktop/src-tauri/tauri.conf.json` updated per §4 with the real updater pubkey
- [ ] `entitlements.plist` committed
- [ ] `tauri-plugin-updater` added to Cargo + registered in main.rs
- [ ] `.github/workflows/build-desktop.yml` replaced with §5 version
- [ ] `.github/scripts/build-updater-manifest.mjs` committed
- [ ] R2 bucket + custom domain live; `https://dl.mythxengine.studio/healthcheck` returns 200 (or any 4xx that proves the bucket responds)
- [ ] Test tag `v0.0.0-rc.1` builds end-to-end and produces all three platforms' artifacts in the GitHub Release draft
- [ ] Smoke tests in §6 pass on clean macOS, Windows, Linux machines
- [ ] Updater self-test (§6 last block) confirms 0.0.0-rc.1 → 0.0.0-rc.2 update works

After all boxes ticked, this doc should be left in place but flagged "implemented" so future maintainers can see the original setup decisions.
