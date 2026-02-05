# M3 Phase 5: Licensing

**Duration**: Ongoing (initial 1 week, then maintenance)
**Owner**: Business Lead
**Dependencies**: Phase 4 complete

---

## Overview

Integrate Keygen.sh for license management, machine limits, and offline validation.

---

## Sub-Phases

### Sub-Phase 0: Keygen Integration (3 days)

**Goal**: Connect app to Keygen.sh licensing service.

**Tasks**:
- [ ] Set up Keygen.sh account
- [ ] Create license products (Adventurer, Party Pack, Guild Master)
- [ ] Install `@keygen/sdk` package
- [ ] Implement license validation

**Files**:
- `packages/mcp-server/src/services/licensing-service.ts` - Core logic
- `apps/web/src/hooks/useActivation.ts` - License UI

**Code Pattern**:
```typescript
import { Keygen } from '@keygen/sdk'

const keygen = new Keygen({
  accountId: process.env.KEYGEN_ACCOUNT_ID,
  productId: process.env.KEYGEN_PRODUCT_ID,
  publicKey: process.env.KEYGEN_PUBLIC_KEY
})

async function validateLicense(licenseKey: string) {
  try {
    const license = await keygen.licenses.validate({
      key: licenseKey,
      entitlements: ['offline-mode', 'ai-agents'],
      offline: true  // Allow offline validation
    })

    return {
      valid: true,
      tier: license.metadata.tier,
      machines: license.machines.length,
      limit: license.metadata.machineLimit,
      expiresAt: license.expiresAt
    }
  } catch (error) {
    return { valid: false, error: error.message }
  }
}
```

---

### Sub-Phase 1: Machine Binding (2 days)

**Goal**: Prevent license sharing across devices.

**Tasks**:
- [ ] Generate machine fingerprint (CPU ID, MAC address)
- [ ] Store binding in license metadata
- [ ] Check on app launch
- [ ] Handle machine limit enforcement

**Acceptance Criteria**:
- [ ] License tied to 1-10 machines (per tier)
- [ ] Cannot reuse license on unlimited devices

---

### Sub-Phase 2: Offline Validation (2 days)

**Goal**: Allow 7-day offline window without network.

**Tasks**:
- [ ] Cache license validation result locally
- [ ] Track last online timestamp
- [ ] Prevent use after 7 days offline
- [ ] Re-validate when connection restored

**Acceptance Criteria**:
- [ ] App works offline for 7 days
- [ ] Enforces limit when offline expires
- [ ] Syncs on reconnection

---

### Sub-Phase 3: Tier System (1 day)

**Goal**: Implement feature restrictions per tier.

**Tiers**:
| Tier | Price | Machines | Features |
|------|-------|----------|----------|
| Adventurer | $19 | 1 | Solo mode, 3 world slots |
| Party Pack | $39 | 3 | +Multiplayer, unlimited worlds |
| Guild Master | $79 | 10 | +Priority support, beta access |

**Implementation**:
```typescript
function checkFeatureAvailable(feature: string, tier: string) {
  const features = {
    'adventurer': ['solo-mode', 'world-slots:3'],
    'party-pack': ['solo-mode', 'multiplayer', 'world-slots:unlimited'],
    'guild-master': ['solo-mode', 'multiplayer', 'world-slots:unlimited', 'beta-access']
  }

  return features[tier].includes(feature)
}
```

---

## Acceptance Criteria

- [ ] License validation on app launch
- [ ] Machine binding prevents sharing
- [ ] Offline mode works for 7 days
- [ ] Tier restrictions enforced
- [ ] License activation UI works
- [ ] Support for all three tiers