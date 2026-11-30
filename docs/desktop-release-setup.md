# Desktop Release Setup — Sign, Notarize, Auto-Update

**Status:** Not yet implemented. The current `.github/workflows/build-desktop.yml` is a broken Electron-era stub; everything below replaces it.

**Audience:** The next engineer setting up the desktop release pipeline end-to-end. Assumes Apple Developer Program membership is already active and the team has access to the certificate/keys, but no prior Tauri-release knowledge.

**Outcome after this doc is executed:**

- Tagging `vX.Y.Z` produces a signed + notarized macOS `.dmg` (universal), a signed Windows `.exe`, and a Linux `.AppImage` — all attached to a draft GitHub Release.
- A no-cache `latest.json` manifest publishes to Cloudflare R2 so the in-app Tauri updater can pull updates.
- Every artifact passes `spctl --assess` on macOS and `signtool verify /pa` on Windows.

**The shared workflow lives in [`protoLabsAI/release-tools`](https://github.com/protoLabsAI/release-tools)** — the same package that ships the post-release notes generator. This repo only needs:

1. A thin `build-desktop.yml` that calls the reusable workflow.
2. Tauri config + entitlements changes inside `apps/desktop/`.
3. The org-level secrets the reusable workflow consumes via `secrets: inherit`.

Don't copy-paste the workflow into this repo. If you find yourself wanting to, fix the abstraction in `release-tools` instead.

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

Replace the workflow wholesale rather than patching — see §5.

---

## 2. Prerequisites (Apple, Windows, Cloudflare)

### 2.1 Apple Developer account

Already in place per project context. **The current Apple credentials (Developer ID cert export, App Store Connect API key, Team ID) live in the protoLabs Orbis secret manager** — pull them from there before regenerating any of the items below. Only follow the regenerate-from-scratch steps if Orbis doesn't have what you need.

You need:

1. **Developer ID Application certificate** (NOT "Mac App Distribution" — that's MAS only).
   - In Keychain Access: Certificate Assistant → Request a Certificate from a Certificate Authority → save CSR.
   - Apple Developer Portal → Certificates → Add → "Developer ID Application" → upload CSR → download the `.cer` → double-click to install.
   - In Keychain, find the cert + private key, right-click → Export 2 items → `developer-id.p12`. Choose a strong password — you'll need it as a GitHub secret.

2. **App Store Connect API key for notarization** (preferred over app-specific password — rotates cleanly, doesn't tie release ability to one person's Apple ID).
   - App Store Connect → Users and Access → Keys → App Store Connect API → Generate Key with "Developer" role.
   - Download the `.p8` once (you cannot re-download). Save it locally.
   - Note the **Key ID** (10 chars) and **Issuer ID** (UUID).

3. **Team ID.**
   - developer.apple.com → Membership → Team ID (10-char alphanumeric).

> **Fallback:** if API keys are blocked for any reason, use an app-specific password from appleid.apple.com → Sign-In and Security → App-Specific Passwords. The reusable workflow accepts either path; prefer the API key.

### 2.2 Windows code signing

Windows Defender SmartScreen will scare every first-time downloader off if you don't sign. Options:

- **EV (Extended Validation) cert** — instant SmartScreen reputation, ~$300/yr from DigiCert/Sectigo/SSL.com. Recommended.
- **Standard OV cert** — cheaper but reputation builds slowly.

Whichever you pick, you'll receive either a hardware token (EV) or a `.pfx` file (OV/standard). Hardware tokens can't run in GitHub-hosted Windows runners — you'll need either:

- A **cloud signing service** (DigiCert ONE, SSL.com eSigner) that exposes signing as a REST API, or
- A **self-hosted runner** with the token plugged in.

Assume cloud signing via SSL.com eSigner — easiest. Save the `eSigner` username, password, credential ID, and TOTP secret.

### 2.3 Cloudflare R2

1. Create an R2 bucket: `mythx-desktop-releases`.
2. Create a Cloudflare API token: dash.cloudflare.com → My Profile → API Tokens → Create. Use the "Edit Cloudflare Workers" template, then narrow Permissions to `R2: Edit` for the specific bucket. Save the token.
3. Configure a public-read custom domain (e.g. `dl.mythxengine.com`) mapped to the bucket. The updater client must GET `latest.json` + binaries unauthenticated.
4. Note your **Cloudflare Account ID** (Cloudflare dashboard → R2 → top-right of the page).

### 2.4 Tauri updater keypair (one-time)

Run on a dev machine. The private key never leaves the team's secret store; the public key gets embedded in the app bundle.

```bash
cd apps/desktop
pnpm tauri signer generate -w ~/.tauri/mythx_updater.key
# Outputs:
#   Private key written at: ~/.tauri/mythx_updater.key
#   Public key:             dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWdu...
```

- **Private key contents** stay on dev machines + in the GH org as `TAURI_SIGNING_PRIVATE_KEY`. **Never commit.**
- The signing key has its own password — save as `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Public key** goes into `tauri.conf.json` (see §4).

---

## 3. Org-level GitHub Actions secrets

Set these at the **org** level (Settings → Organization secrets), not the repo level — they're shared across every protoLabs desktop app. Repos consume them via `secrets: inherit` in their workflow call.

### macOS code signing

| Secret                       | Source                                         | Notes                                                               |
| ---------------------------- | ---------------------------------------------- | ------------------------------------------------------------------- |
| `APPLE_CERTIFICATE`          | base64 of `developer-id.p12`                   | `base64 -i developer-id.p12 \| pbcopy`                              |
| `APPLE_CERTIFICATE_PASSWORD` | the password set during export                 |                                                                     |
| `APPLE_SIGNING_IDENTITY`     | `Developer ID Application: Your Name (TEAMID)` | Run `security find-identity -v -p codesigning` to copy exact string |
| `APPLE_TEAM_ID`              | 10-char Team ID                                |                                                                     |
| `KEYCHAIN_PASSWORD`          | any random string                              | Used for the temporary keychain CI creates; never seen by humans    |

### macOS notarization (App Store Connect API key)

| Secret                 | Source                                   | Notes                                                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLE_API_ISSUER`     | Issuer ID (UUID) from App Store Connect  |                                                                                                                                                                                                                              |
| `APPLE_API_KEY`        | Key ID (10 chars) from App Store Connect |                                                                                                                                                                                                                              |
| `APPLE_API_KEY_BASE64` | base64 of the `.p8` file                 | `base64 -i AuthKey_XXXXXXXX.p8 \| pbcopy`. The reusable workflow decodes it to disk and sets `APPLE_API_KEY_PATH` itself — **do not** set `APPLE_API_KEY_PATH` directly; tauri-action expects a file path, not the contents. |

(Fallback if you must use an app-specific password: `APPLE_ID` + `APPLE_PASSWORD`. The reusable workflow accepts either path.)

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

### Cloudflare R2

| Secret                 | Source                                | Notes                                                                            |
| ---------------------- | ------------------------------------- | -------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN` | from §2.3                             | Single token, scoped to R2 Edit on the bucket. Used by `wrangler r2 object put`. |
| `R2_ACCOUNT_ID`        | Cloudflare dashboard → R2 → top-right |                                                                                  |

The bucket name and public base URL are passed as **workflow inputs** (per-repo), not secrets — different apps, different buckets.

---

## 4. Tauri config changes (per-repo)

Edit `apps/desktop/src-tauri/tauri.conf.json`:

```jsonc
{
  // ...existing fields...
  "bundle": {
    "active": true,
    "targets": ["dmg", "app", "nsis", "appimage"],
    "createUpdaterArtifacts": true,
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
      "signingIdentity": "-",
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
      "endpoints": ["https://dl.mythxengine.com/latest.json"],
      "dialog": false,
      "pubkey": "PASTE_PUBLIC_KEY_FROM_§2.4_HERE",
    },
  },
}
```

> **`endpoints` is the direct URL to the manifest, not a templated path.** Tauri 2's templated `{{target}}/{{arch}}/{{current_version}}` form is for _server-rendered_ manifests; we publish a single static `latest.json`, so the endpoint must point at it directly.
>
> **Set `bundle.createUpdaterArtifacts: true`.** Tauri 2 (CLI 2.10.1) has no updater entry for `bundle.targets`; this flag is the setting that tells `tauri-action` to also emit the updater archives (`.app.tar.gz` on mac, plus the Windows and Linux equivalents) and their `.sig` files. Without it, the manifest builder will fail because the matching `.sig` files won't exist.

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

And register it in `apps/desktop/src-tauri/src/main.rs` (or `lib.rs`):

```rust
tauri::Builder::default()
    .plugin(tauri_plugin_updater::Builder::new().build())
    // ...rest of the builder chain
```

---

## 5. The replacement `build-desktop.yml`

Replace `.github/workflows/build-desktop.yml` with this thin caller:

```yaml
name: Build Desktop App

on:
  push:
    tags: ["v*"]
  workflow_dispatch:

jobs:
  desktop:
    uses: protoLabsAI/release-tools/.github/workflows/tauri-release.yml@v1
    secrets: inherit
    with:
      project-path: apps/desktop
      app-identifier: studio.protolabs.mythx
      r2-bucket: mythx-desktop-releases
      r2-public-base-url: https://dl.mythxengine.com
      pre-build-command: pnpm build # workspace types/theme/etc. before tauri-action runs
```

That's it for this repo. The reusable workflow handles the matrix, signing, notarization, R2 upload, manifest generation, and draft GH Release. See [release-tools README](https://github.com/protoLabsAI/release-tools#tauri-release-workflow) for the full input list.

> **Open item (KJ): tag pattern mismatch.** The shared release workflow, and the caller above, trigger on `v*` tags, but this repo cuts releases as `release-v*` tags (`prepare-release.yml` pushes `release-vX.Y.Z`, and the current `build-desktop.yml` and `release.yml` watch `release-v*.*.*`). A `v*` trigger would not fire on our release tags, and older ad-hoc `v*` tags exist in the repo. Which pattern the desktop build should use is KJ's call; nothing in CI has been changed for it yet. The `v0.1.1` / `v0.0.0-rc.1` tag names in §6 and §9 follow the shared workflow's `v*` convention and would change with that decision.

If you need behavior the reusable workflow doesn't expose (e.g. a custom signing path, a different artifact glob), **add an input there** rather than forking the workflow into this repo.

---

## 6. Smoke test plan (run before announcing release)

After tagging `v0.1.1` (or any test tag), verify each artifact:

### macOS

```bash
# Download from the GitHub Release draft
curl -LO https://dl.mythxengine.com/0.1.1/MythX-Engine_0.1.1_universal.dmg

# Mount the DMG, then:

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

| Symptom                                                                    | Likely cause / fix                                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `errSecInternalComponent` during signing                                   | Keychain was created but not unlocked. The reusable workflow handles this when `KEYCHAIN_PASSWORD` is set; check it's present at the org level.                          |
| Notarization succeeds but `spctl` says "rejected"                          | A hardened-runtime entitlement is missing. Re-read `entitlements.plist` — JIT + unsigned-memory are required for the webview.                                            |
| `Error: failed to bundle project: error running bundle_dmg.sh`             | `productName` in `tauri.conf.json` has a special char. Stick to ASCII.                                                                                                   |
| Mac app crashes on launch with `dyld: Symbol not found`                    | Built on macOS 14 but `minimumSystemVersion` set to 11.0; the cargo target wasn't pinned. Add `MACOSX_DEPLOYMENT_TARGET=11.0` to env.                                    |
| Updater says "no updates" even after publish                               | Cloudflare cache or wrong endpoint. Confirm `tauri.conf.json` `endpoints` is the direct `latest.json` URL (not a templated path), and that R2 returned no-cache headers. |
| `build-updater-manifest` exits with "binary file(s) have no matching .sig" | `bundle.createUpdaterArtifacts` in `tauri.conf.json` is not `true`. Set it and rerun.                                                                                    |
| eSigner returns "TOTP invalid"                                             | Clock skew on the GH runner. Add an `actions/timezone-action` step before signing, or pad with a 30s sleep.                                                              |
| Notarization log says "The signature of the binary is invalid"             | The Tauri sidecar binaries (Node, etc.) weren't signed. Check `bundle.macOS.signingIdentity` and that all bundled execs sign.                                            |

---

## 8. Once this works — followup tracks

These are out of scope for the initial setup but worth queuing:

- **Sparkle-style differential updates.** Tauri 2's updater downloads full `.tar.gz` each time. For 50 MB+ bundles this is fine; over 200 MB consider `tauri-plugin-binary-update` or moving to delta packages.
- **Channels** (stable / beta). Add a `channel` input to the `release-tools` workflow + a second R2 prefix; Tauri updater supports endpoint templating for this case.
- **Crash reporting.** Sentry-electron equivalent for Tauri is `tauri-plugin-sentry`. Wire it after the first paid users land.
- **Auto-rollback on failed update.** Tauri 2 doesn't ship this; you'd build it (compare versions on launch, restore previous if it crashes within N seconds).
- **Runtime kit (`@protolabsai/desktop-app-kit`).** License validation lib + Stripe Checkout webhook handler. Different audience (runtime engineers) so it lives in a separate package, not in `release-tools`. Spec out when the first license actually needs to issue.

---

## 9. Handoff checklist

Before declaring this work done:

- [ ] Org-level secrets from §3 set on `protoLabsAI` (one-time, shared across all desktop repos)
- [ ] `apps/desktop/src-tauri/tauri.conf.json` updated per §4 with the real updater pubkey, `bundle.createUpdaterArtifacts: true`, `endpoints` is the direct `latest.json` URL
- [ ] `entitlements.plist` committed
- [ ] `tauri-plugin-updater` added to Cargo + registered in main.rs
- [ ] `.github/workflows/build-desktop.yml` replaced with the §5 caller
- [ ] R2 bucket + custom domain live; `curl -fsSL https://dl.mythxengine.com/latest.json` returns HTTP 200 and parseable JSON
- [ ] Test tag `v0.0.0-rc.1` runs the reusable workflow end-to-end and produces all three platforms' artifacts in the GitHub Release draft
- [ ] Smoke tests in §6 pass on clean macOS, Windows, Linux machines
- [ ] Updater self-test (§6 last block) confirms 0.0.0-rc.1 → 0.0.0-rc.2 update works

After all boxes ticked, this doc should be left in place but flagged "implemented" so future maintainers can see the original setup decisions.
