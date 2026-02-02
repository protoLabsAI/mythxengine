# Phase 5: Licensing (Deferred)

Implement Keygen.sh machine licensing for the desktop app.

> **Status**: This phase is deferred until after Phases 1-4 are complete and the desktop app is functional without licensing.

## Overview

Keygen.sh provides:
- Machine-based licensing with device limits
- Offline validation with cryptographic signatures
- License management dashboard
- Webhook integration for payment providers

## Why Keygen.sh?

| Option | Pros | Cons |
|--------|------|------|
| **Keygen.sh** | Ready-to-use, offline support, no maintenance | $49-299/month |
| Self-hosted | Full control, one-time cost | 2-4 weeks dev, ongoing maintenance |
| Honor system | Zero cost | No protection |

For a desktop product, Keygen.sh's offline validation and device management justify the SaaS cost.

## Architecture

```
┌──────────────────┐      ┌──────────────────┐      ┌──────────────────┐
│   Desktop App    │─────▶│    Keygen.sh     │◀─────│  Payment Webhook │
│                  │      │   License API     │      │ (Stripe/Gumroad) │
└──────────────────┘      └──────────────────┘      └──────────────────┘
         │
         ▼
┌──────────────────┐
│  License Cache   │
│  (7-day offline) │
└──────────────────┘
```

## Implementation Steps

### Step 1: Keygen.sh Account Setup

1. Create account at [keygen.sh](https://keygen.sh)
2. Create a new Product: "RPG MCP Desktop"
3. Create a Policy:
   - Name: "Standard License"
   - Max Machines: 3 (or chosen limit)
   - Fingerprint Uniqueness: `UNIQUE_PER_LICENSE`
   - Check-in Interval: 7 days
   - Offline Support: Enabled
4. Note your Account ID and Policy ID

### Step 2: Machine Fingerprinting

**File**: `apps/desktop/src/main/licensing.ts`

```typescript
import { machineIdSync } from 'node-machine-id';
import { createHash } from 'crypto';
import { platform, arch, hostname, cpus } from 'os';
import Store from 'electron-store';
import { app } from 'electron';

const KEYGEN_ACCOUNT_ID = process.env.KEYGEN_ACCOUNT_ID || 'your-account-id';
const KEYGEN_PRODUCT_ID = process.env.KEYGEN_PRODUCT_ID || 'your-product-id';
const KEYGEN_PUBLIC_KEY = process.env.KEYGEN_PUBLIC_KEY || `-----BEGIN PUBLIC KEY-----
...your public key from Keygen dashboard...
-----END PUBLIC KEY-----`;

const store = new Store<{
  licenseKey: string | null;
  licenseCache: {
    valid: boolean;
    validatedAt: string;
    expiresAt: string;
    signature: string;
  } | null;
  machineId: string | null;
}>();

interface ValidationResult {
  valid: boolean;
  error?: string;
  expiresAt?: Date;
}

/**
 * Generate a unique machine fingerprint.
 * Combines hardware ID with system characteristics.
 */
export function generateFingerprint(): string {
  const components = [
    machineIdSync(),
    platform(),
    arch(),
    hostname(),
    cpus()[0]?.model || 'unknown-cpu',
  ];

  return createHash('sha256')
    .update(components.join(':'))
    .digest('hex');
}

/**
 * Validate a license key with Keygen.sh API.
 * Returns cached result if offline and within cache window.
 */
export async function validateLicense(licenseKey: string): Promise<ValidationResult> {
  const fingerprint = generateFingerprint();

  // Try online validation first
  try {
    const result = await validateOnline(licenseKey, fingerprint);
    if (result.valid) {
      cacheLicenseValidation(result);
    }
    return result;
  } catch (error) {
    console.log('[Licensing] Online validation failed, trying cache...');
  }

  // Fall back to cached validation
  return validateFromCache();
}

async function validateOnline(
  licenseKey: string,
  fingerprint: string
): Promise<ValidationResult> {
  // First, validate the license key
  const validateResponse = await fetch(
    `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/licenses/actions/validate-key`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/vnd.api+json',
        'Accept': 'application/vnd.api+json',
      },
      body: JSON.stringify({
        meta: {
          key: licenseKey,
          scope: {
            fingerprint,
            product: KEYGEN_PRODUCT_ID,
          },
        },
      }),
    }
  );

  const validateData = await validateResponse.json();

  if (!validateResponse.ok || validateData.meta?.valid !== true) {
    // Check if we need to activate the machine
    if (validateData.meta?.code === 'FINGERPRINT_SCOPE_MISMATCH') {
      return await activateMachine(licenseKey, fingerprint);
    }

    return {
      valid: false,
      error: validateData.errors?.[0]?.detail || 'License validation failed',
    };
  }

  return {
    valid: true,
    expiresAt: validateData.data?.attributes?.expiry
      ? new Date(validateData.data.attributes.expiry)
      : undefined,
  };
}

async function activateMachine(
  licenseKey: string,
  fingerprint: string
): Promise<ValidationResult> {
  // First get the license ID from the key
  const lookupResponse = await fetch(
    `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/licenses`,
    {
      method: 'GET',
      headers: {
        'Authorization': `License ${licenseKey}`,
        'Accept': 'application/vnd.api+json',
      },
    }
  );

  const lookupData = await lookupResponse.json();
  const licenseId = lookupData.data?.[0]?.id;

  if (!licenseId) {
    return { valid: false, error: 'License not found' };
  }

  // Activate machine
  const activateResponse = await fetch(
    `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/machines`,
    {
      method: 'POST',
      headers: {
        'Authorization': `License ${licenseKey}`,
        'Content-Type': 'application/vnd.api+json',
        'Accept': 'application/vnd.api+json',
      },
      body: JSON.stringify({
        data: {
          type: 'machines',
          attributes: {
            fingerprint,
            name: hostname(),
            platform: platform(),
          },
          relationships: {
            license: {
              data: { type: 'licenses', id: licenseId },
            },
          },
        },
      }),
    }
  );

  const activateData = await activateResponse.json();

  if (!activateResponse.ok) {
    const errorCode = activateData.errors?.[0]?.code;
    if (errorCode === 'MACHINE_LIMIT_EXCEEDED') {
      return {
        valid: false,
        error: 'Machine limit reached. Please deactivate another device.',
      };
    }
    return {
      valid: false,
      error: activateData.errors?.[0]?.detail || 'Machine activation failed',
    };
  }

  // Store machine ID for deactivation later
  store.set('machineId', activateData.data?.id);

  return { valid: true };
}

function cacheLicenseValidation(result: ValidationResult) {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7-day cache

  store.set('licenseCache', {
    valid: result.valid,
    validatedAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
    signature: '', // Would contain signed token from Keygen
  });
}

function validateFromCache(): ValidationResult {
  const cache = store.get('licenseCache');

  if (!cache) {
    return { valid: false, error: 'No cached license found' };
  }

  const expiresAt = new Date(cache.expiresAt);
  if (new Date() > expiresAt) {
    return { valid: false, error: 'Cached license expired. Please connect to the internet.' };
  }

  return { valid: cache.valid };
}

/**
 * Deactivate this machine from the license.
 * Call when uninstalling or user requests deactivation.
 */
export async function deactivateMachine(): Promise<boolean> {
  const licenseKey = store.get('licenseKey');
  const machineId = store.get('machineId');

  if (!licenseKey || !machineId) {
    return false;
  }

  try {
    const response = await fetch(
      `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/machines/${machineId}`,
      {
        method: 'DELETE',
        headers: {
          'Authorization': `License ${licenseKey}`,
          'Accept': 'application/vnd.api+json',
        },
      }
    );

    if (response.ok) {
      store.delete('machineId');
      store.delete('licenseCache');
      return true;
    }
  } catch (error) {
    console.error('[Licensing] Deactivation failed:', error);
  }

  return false;
}

/**
 * Get stored license key if any.
 */
export function getStoredLicenseKey(): string | null {
  return store.get('licenseKey');
}

/**
 * Store license key after successful validation.
 */
export function storeLicenseKey(key: string) {
  store.set('licenseKey', key);
}

/**
 * Clear all license data.
 */
export function clearLicenseData() {
  store.delete('licenseKey');
  store.delete('licenseCache');
  store.delete('machineId');
}
```

### Step 3: Add Dependencies

```bash
cd apps/desktop
pnpm add node-machine-id electron-store
```

### Step 4: License Activation Window

**File**: `apps/desktop/src/main/license-window.ts`

```typescript
import { BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import {
  validateLicense,
  storeLicenseKey,
  getStoredLicenseKey,
} from './licensing';

let licenseWindow: BrowserWindow | null = null;

export function createLicenseWindow(): Promise<boolean> {
  return new Promise((resolve) => {
    // Check if already licensed
    const storedKey = getStoredLicenseKey();
    if (storedKey) {
      validateLicense(storedKey).then((result) => {
        if (result.valid) {
          resolve(true);
          return;
        }
        showLicenseWindow(resolve);
      });
      return;
    }

    showLicenseWindow(resolve);
  });
}

function showLicenseWindow(resolve: (valid: boolean) => void) {
  licenseWindow = new BrowserWindow({
    width: 450,
    height: 350,
    resizable: false,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  licenseWindow.loadFile(
    path.join(__dirname, '../resources/license.html')
  );

  // Handle activation attempt
  ipcMain.once('license:activate', async (event, key: string) => {
    const result = await validateLicense(key);

    if (result.valid) {
      storeLicenseKey(key);
      licenseWindow?.close();
      licenseWindow = null;
      resolve(true);
    } else {
      event.reply('license:error', result.error);
    }
  });

  // Handle window close
  licenseWindow.on('closed', () => {
    licenseWindow = null;
    resolve(false);
  });
}
```

### Step 5: License Activation UI

**File**: `apps/desktop/resources/license.html`

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: white;
      height: 100vh;
      display: flex;
      flex-direction: column;
      padding: 30px;
      -webkit-app-region: drag;
    }
    h1 {
      font-size: 20px;
      margin-bottom: 10px;
    }
    p {
      font-size: 14px;
      opacity: 0.8;
      margin-bottom: 30px;
    }
    .form {
      -webkit-app-region: no-drag;
    }
    input {
      width: 100%;
      padding: 12px 16px;
      font-size: 14px;
      border: 2px solid rgba(255, 255, 255, 0.1);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.05);
      color: white;
      outline: none;
      margin-bottom: 15px;
    }
    input:focus {
      border-color: #e94560;
    }
    input::placeholder {
      color: rgba(255, 255, 255, 0.4);
    }
    button {
      width: 100%;
      padding: 12px;
      font-size: 14px;
      font-weight: 600;
      border: none;
      border-radius: 8px;
      background: #e94560;
      color: white;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover {
      background: #d63850;
    }
    button:disabled {
      background: #555;
      cursor: not-allowed;
    }
    .error {
      color: #ff6b6b;
      font-size: 13px;
      margin-top: 15px;
      display: none;
    }
    .links {
      margin-top: auto;
      text-align: center;
      font-size: 12px;
    }
    .links a {
      color: #e94560;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <h1>Activate RPG MCP</h1>
  <p>Enter your license key to continue.</p>

  <div class="form">
    <input
      type="text"
      id="licenseKey"
      placeholder="XXXX-XXXX-XXXX-XXXX"
      autocomplete="off"
    />
    <button id="activateBtn">Activate License</button>
    <div class="error" id="error"></div>
  </div>

  <div class="links">
    <a href="#" id="purchaseLink">Purchase a license</a>
    &nbsp;·&nbsp;
    <a href="#" id="helpLink">Need help?</a>
  </div>

  <script>
    const keyInput = document.getElementById('licenseKey');
    const activateBtn = document.getElementById('activateBtn');
    const errorDiv = document.getElementById('error');

    activateBtn.addEventListener('click', () => {
      const key = keyInput.value.trim();
      if (!key) return;

      activateBtn.disabled = true;
      activateBtn.textContent = 'Activating...';
      errorDiv.style.display = 'none';

      window.electronAPI.activateLicense(key);
    });

    keyInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') activateBtn.click();
    });

    window.electronAPI.onLicenseError((error) => {
      errorDiv.textContent = error;
      errorDiv.style.display = 'block';
      activateBtn.disabled = false;
      activateBtn.textContent = 'Activate License';
    });

    document.getElementById('purchaseLink').addEventListener('click', (e) => {
      e.preventDefault();
      window.electronAPI.openExternal('https://yoursite.com/purchase');
    });

    document.getElementById('helpLink').addEventListener('click', (e) => {
      e.preventDefault();
      window.electronAPI.openExternal('https://yoursite.com/support');
    });
  </script>
</body>
</html>
```

### Step 6: Update Preload for License IPC

**File**: `apps/desktop/src/preload/index.ts` (add to existing)

```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // ... existing APIs ...

  // Licensing
  activateLicense: (key: string) => ipcRenderer.send('license:activate', key),
  onLicenseError: (callback: (error: string) => void) => {
    ipcRenderer.on('license:error', (_, error) => callback(error));
  },
});
```

### Step 7: Integrate with App Startup

**File**: `apps/desktop/src/main/index.ts` (update startup)

```typescript
import { createLicenseWindow } from './license-window';

async function startup() {
  console.log('[Electron] Starting RPG MCP Desktop...');

  // Show splash
  splashWindow = createSplashWindow();

  try {
    // Step 1: Validate license
    const licensed = await createLicenseWindow();
    if (!licensed) {
      console.log('[Electron] License validation failed or cancelled');
      app.quit();
      return;
    }

    // Step 2: Initialize database
    await initializeDatabase(DATA_DIR, DATABASE_PATH);

    // ... rest of startup ...
  } catch (error) {
    console.error('[Electron] Startup failed:', error);
    app.quit();
  }
}
```

## Payment Provider Integration

### Webhook Setup (Stripe Example)

When a customer purchases, your server receives a webhook and calls Keygen.sh to create a license:

```typescript
// Your backend webhook handler
app.post('/webhooks/stripe', async (req, res) => {
  const event = req.body;

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const email = session.customer_email;

    // Create license in Keygen
    const license = await fetch(
      `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/licenses`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${KEYGEN_API_TOKEN}`,
          'Content-Type': 'application/vnd.api+json',
        },
        body: JSON.stringify({
          data: {
            type: 'licenses',
            attributes: {
              metadata: { email },
            },
            relationships: {
              policy: {
                data: { type: 'policies', id: KEYGEN_POLICY_ID },
              },
            },
          },
        }),
      }
    );

    const licenseData = await license.json();
    const licenseKey = licenseData.data.attributes.key;

    // Email the license key to customer
    await sendLicenseEmail(email, licenseKey);
  }

  res.json({ received: true });
});
```

## Testing

### Test License Validation

```bash
# Set test credentials
export KEYGEN_ACCOUNT_ID=your-account
export KEYGEN_PRODUCT_ID=your-product

# Run app
cd apps/desktop
pnpm dev
```

### Test Offline Mode

1. Activate with valid license online
2. Disconnect from internet
3. Restart app (should use cached validation)
4. Wait 7+ days or manually expire cache
5. Verify app requires reconnection

### Test Machine Limits

1. Activate on 3 machines (or your limit)
2. Try activating on 4th machine
3. Verify error message about limit
4. Deactivate one machine
5. Verify 4th machine can now activate

## Files to Create

| File | Purpose |
|------|---------|
| `apps/desktop/src/main/licensing.ts` | License validation logic |
| `apps/desktop/src/main/license-window.ts` | Activation UI management |
| `apps/desktop/resources/license.html` | Activation form |

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `KEYGEN_ACCOUNT_ID` | Your Keygen account |
| `KEYGEN_PRODUCT_ID` | Product identifier |
| `KEYGEN_PUBLIC_KEY` | For offline signature verification |

## Open Decisions

1. **Payment provider**: Stripe, Gumroad, or LemonSqueezy?
2. **Machine limit**: 2, 3, or more per license?
3. **Offline window**: 7 days, 14 days, or 30 days?
4. **Grace period**: Allow expired licenses to work for X days?

## Cost Summary

| Item | Cost |
|------|------|
| Keygen.sh Indie | $49/month |
| Keygen.sh Business | $149/month |
| Keygen.sh Enterprise | $299/month |

Choose tier based on:
- Indie: Up to 1,000 licenses
- Business: Up to 10,000 licenses + priority support
- Enterprise: Unlimited + custom features

## Implementation Order

1. Create Keygen.sh account and configure product/policy
2. Implement fingerprinting and validation
3. Create license activation window
4. Integrate with app startup
5. Set up payment provider webhook
6. Test full flow end-to-end
