# Genre Animations

Detailed animation specifications for each genre's loot reveal experience.

## Overview

Each genre has a distinct container, reveal animation, and sound design philosophy. Animations use the mythx-theme PixelMotion system with step-based easing for retro feel.

---

## Fantasy Genre

**Theme:** Classic treasure chest, magical discovery, wonder

### Container: Treasure Chest

```
Closed:
  ┌─────────────┐
  │ ═══════════ │  <- Metal bindings
  │             │
  │  [KEYHOLE]  │
  │             │
  └─────────────┘

Opening (sequence):
1. Keyhole glows (0-200ms)
2. Click sound, lock releases
3. Lid rotates up (200-600ms, retro4 easing)
4. Golden light beam emerges (400-800ms)
5. Sparkles float upward

Open:
       ╱─────────╲
      ╱           ╲  <- Lid open at 110°
     ┌─────────────┐
     │ ✨ ITEM ✨  │  <- Item floats above
     │  ░░░░░░░░░  │  <- Gold coins base
     └─────────────┘
```

### Animation Keyframes

```typescript
const fantasyChestVariants = {
  closed: {
    lidRotation: 0,
    glowOpacity: 0,
    lightBeamScale: 0,
  },
  opening: {
    lidRotation: [0, -5, -110], // Slight bounce back
    glowOpacity: [0, 1, 0.5],
    lightBeamScale: [0, 1.2, 1],
    transition: {
      duration: 0.6,
      ease: pixelEasing.retro4,
    },
  },
  open: {
    lidRotation: -110,
    glowOpacity: 0.3,
    lightBeamScale: 1,
  },
};

const fantasyItemReveal = {
  hidden: { y: 20, opacity: 0, scale: 0.8 },
  visible: {
    y: -20, // Float above chest
    opacity: 1,
    scale: 1,
    transition: { delay: 0.4, duration: 0.3 },
  },
};
```

### Particles

- **Type:** Sparkles (4-point stars)
- **Color:** Gold (#FFD700) with white highlights
- **Count:** 8-12 for common, 20-30 for legendary
- **Motion:** Float upward, slight drift, fade out

---

## Sci-Fi Genre

**Theme:** Data decryption, holographic materialization, tech aesthetic

### Container: Data Cube

```
Closed:
     ┌───────┐
    ╱       ╱│
   ┌───────┐ │  <- Glowing edges
   │ [===] │ │  <- Scanning line
   │ [===] │╱
   └───────┘

Opening (sequence):
1. Scanning lines intensify (0-300ms)
2. Cube panels separate outward (300-600ms)
3. Holographic wireframe appears (400-800ms)
4. Wireframe fills in to solid item

Open:
   ╲   │   ╱
    ╲  │  ╱   <- Separated panels
  ───[ITEM]───  <- Holographic item
    ╱  │  ╲
   ╱   │   ╲
```

### Animation Keyframes

```typescript
const sciFiCubeVariants = {
  closed: {
    panelSeparation: 0,
    scanLineOpacity: 0.5,
    hologramOpacity: 0,
  },
  opening: {
    panelSeparation: [0, 40], // Panels move outward 40px
    scanLineOpacity: [0.5, 1, 0],
    hologramOpacity: [0, 0.3, 1],
    transition: {
      duration: 0.8,
      ease: pixelEasing.retro8, // Smoother for tech
    },
  },
};

const sciFiItemReveal = {
  hidden: {
    opacity: 0,
    filter: "blur(8px)",
    scale: 1.2,
  },
  wireframe: {
    opacity: 0.5,
    filter: "blur(2px)",
    scale: 1.1,
    // Wireframe effect via CSS
  },
  solid: {
    opacity: 1,
    filter: "blur(0px)",
    scale: 1,
  },
};
```

### Particles

- **Type:** Data fragments (small rectangles, binary)
- **Color:** Cyan (#00FFFF), white
- **Motion:** Converge toward item, then scatter
- **Effect:** Scanline overlay on item during reveal

---

## Paranoia Genre

**Theme:** Bureaucratic approval, clearance verification, dark humor

### Container: Requisition Form

```
Closed:
  ┌─────────────────────┐
  │ FORM R-7749-ALPHA   │
  │ ═══════════════════ │
  │ Item: [REDACTED]    │
  │ Clearance: ████████ │
  │ Status: PENDING     │
  │                     │
  │    [AWAITING        │
  │     APPROVAL]       │
  └─────────────────────┘

Opening (sequence):
1. Form shakes slightly (bureaucratic tension)
2. "PROCESSING..." text flickers
3. Large stamp slams down: "APPROVED" or clearance color
4. Item clearance revealed

Approved:
  ┌─────────────────────┐
  │ FORM R-7749-ALPHA   │
  │  ╔═══════════════╗  │
  │  ║   APPROVED    ║  │
  │  ║   [ITEM]      ║  │
  │  ╚═══════════════╝  │
  │ Clearance: RED      │
  │     🔴              │
  └─────────────────────┘
```

### Animation Keyframes

```typescript
const paranoiaFormVariants = {
  pending: {
    shake: 0,
    stampScale: 0,
    stampRotation: -15,
  },
  processing: {
    shake: [0, -2, 2, -2, 2, 0], // Nervous shake
    transition: { duration: 0.4 },
  },
  approved: {
    stampScale: [0, 1.3, 1], // Stamp slams down
    stampRotation: [-15, 5, 0],
    transition: {
      duration: 0.3,
      ease: pixelEasing.retro2, // Very choppy
    },
  },
};

const paranoiaItemReveal = {
  redacted: {
    filter: "blur(8px) brightness(0)",
    // Black bars overlay
  },
  revealed: {
    filter: "blur(0px) brightness(1)",
    transition: { delay: 0.3 },
  },
};
```

### Special Effects

- **Stamp sound:** Loud bureaucratic THUNK
- **Clearance glow:** Item border matches clearance level
- **Possible denial:** 10% chance of "DENIED" stamp (comedic)
- **Text:** Friend Computer approval message

---

## Horror Genre

**Theme:** Dread, tension, unsettling discovery

### Container: Locked Box

```
Closed:
  ┌─────────────────┐
  │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  <- Rusted metal
  │▓ [CHAINS] ▓▓▓▓▓▓│
  │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│
  │▓▓▓ [LOCK] ▓▓▓▓▓▓│
  └─────────────────┘

Opening (sequence):
1. Long pause... (building tension)
2. Lock clicks, chains rattle and fall (slow)
3. Lid creaks open (very slow, 1.5s)
4. Darkness inside, then item fades in
5. Brief unsettling flash

Open:
       ___________
      /           \
     /   ~dark~    \
    │    [ITEM]     │
    │   ...         │
    └───────────────┘
```

### Animation Keyframes

```typescript
const horrorBoxVariants = {
  closed: {
    chainOpacity: 1,
    lidAngle: 0,
    innerDarkness: 1,
  },
  unlocking: {
    chainOpacity: [1, 1, 0], // Chains fall
    transition: { duration: 0.8, ease: "linear" },
  },
  opening: {
    lidAngle: [0, -5, -10, -40], // Slow creak with hitches
    innerDarkness: [1, 1, 0.8, 0.3],
    transition: {
      duration: 1.5, // Deliberately slow
      ease: pixelEasing.retro2,
    },
  },
};

const horrorItemReveal = {
  hidden: {
    opacity: 0,
    filter: "brightness(0)",
  },
  emerging: {
    opacity: [0, 0.3, 0.6, 1],
    filter: ["brightness(0)", "brightness(0.5)", "brightness(1)"],
    transition: { duration: 1.0 },
  },
  flash: {
    // Brief disturbing flash frame
    filter: "invert(1) brightness(2)",
    transition: { duration: 0.05 },
  },
};
```

### Special Effects

- **Sound:** Chains rattling, creaking hinge, heartbeat undertone
- **Lighting:** Item emerges from pure darkness
- **Optional:** Brief flash of something unsettling
- **Atmosphere:** Slower pace, tension building

---

## Dungeon Genre

**Theme:** Classic loot drop, coins scattering, victorious discovery

### Container: Loot Pile

```
Initial (monster defeated):
     💀
    /  \
   /    \
  ~~~~~~~~  <- Defeated monster

Loot Drop (sequence):
1. Monster fades/falls
2. Coins burst outward
3. Items bounce and settle
4. Main item floats up with glow

Final:
      ✨
    [ITEM]    <- Main item floats
      ✨
   🪙 🪙 🪙    <- Scattered coins
  💎  🪙  💎   <- Gems mixed in
```

### Animation Keyframes

```typescript
const dungeonLootVariants = {
  preDrop: {
    coinPositions: [], // No coins yet
    mainItemY: 50, // Below view
    mainItemOpacity: 0,
  },
  dropping: {
    // Coins burst from center point
    coinPositions: coins.map((_, i) => ({
      x: Math.cos(i * 0.7) * 60,
      y: Math.sin(i * 0.7) * 30 + Math.random() * 20,
      rotation: Math.random() * 360,
    })),
    transition: {
      duration: 0.4,
      ease: pixelEasing.retro4,
    },
  },
  settled: {
    mainItemY: -30, // Float above pile
    mainItemOpacity: 1,
    mainItemGlow: 1,
    transition: {
      delay: 0.3,
      duration: 0.3,
      type: "spring",
      stiffness: 300,
    },
  },
};

const coinBounceVariants = {
  drop: {
    y: [0, -20, 0, -8, 0], // Bounce
    rotation: [0, 180, 360],
    transition: { duration: 0.5 },
  },
};

const dungeonItemReveal = {
  hidden: { y: 50, opacity: 0, scale: 0.6 },
  visible: {
    y: -30, // Float above pile
    opacity: 1,
    scale: 1,
    transition: {
      delay: 0.3,
      duration: 0.4,
      type: "spring",
      stiffness: 250,
    },
  },
};
```

### Special Effects

- **Sound:** Coin jingle, item "ding", victory fanfare
- **Particles:** Coins, gems, sparkles
- **XP numbers:** Optional floating "+50 XP" text
- **Feel:** Rewarding, celebratory

---

## Timing Summary

| Genre | Total Duration | Easing | Mood |
|-------|---------------|--------|------|
| Fantasy | 0.8s | retro4 | Wonder, magic |
| Sci-Fi | 1.0s | retro8 | Tech, precision |
| Paranoia | 0.6s | retro2 | Snappy, bureaucratic |
| Horror | 2.0s | retro2 | Slow, tense |
| Dungeon | 0.7s | retro4 + spring | Bouncy, rewarding |

---

## Shared Animation Utilities

```typescript
// In packages/mythx-theme/src/motion/variants/loot.ts

export const lootRevealVariants = {
  fantasy: fantasyChestVariants,
  sciFi: sciFiCubeVariants,
  paranoia: paranoiaFormVariants,
  horror: horrorBoxVariants,
  dungeon: dungeonLootVariants,
};

export const itemRevealVariants = {
  fantasy: fantasyItemReveal,
  sciFi: sciFiItemReveal,
  paranoia: paranoiaItemReveal,
  horror: horrorItemReveal,
  dungeon: dungeonItemReveal,
};
```
