# MythxEngine Developer Documentation

Documentation for developers working on the MythxEngine TTRPG platform.

Proposed next sprint: **[Gameplay and Media Reliability](./reliability-sprint-2026-09-13.md)** —
save/image integrity, core gameplay fixes, capacity, acceptance, and the complete issue triage.

Native provider milestone: **[Local-first Provider Sprint](./local-provider-sprint.md)** —
Claude CLI/Codex onboarding defaults, ordered backlog, and end-to-end acceptance gates.

## Contents

### Runtime Maintenance

- **[Offline Pack Baking](../bundled-pack-workflow.md#step-3--bake-images)** - Explicit image provider configuration and smoke coverage
- **[Scene Art Settlement](./scene-art-settlement.md)** - Restart-safe pushes, scoped cooldown, and bounded pending slots

- **[Frame Client Controls](./frame-controls.md)** - Reliable action delivery, session lifetime, and modal keyboard handling
- **[New-Game Setup](./new-game-setup.md)** - Owned drafts, atomic publication, durable cancellation, retries, and browser acceptance

- **[Frame Request Admission](./frame-admission.md)** - Reject overlapping and obsolete frame mutations; recovery boundaries
- **[Frame Request Ledger](./frame-request-ledger.md)** - Durable request identity, session queue, cancellation, and uncertain-mutation recovery
- **[Session Revisions](./session-revisions.md)** - Optimistic concurrency for shared session storage; stale saves and resurrection
- **[Runtime Dependency Refresh](./runtime-refresh.md)** - AI stack, generated types, and dependency policy
- **[Safe Provider Failures](./provider-failures.md)** - Evidence-based classification and fixed, non-sensitive diagnostics
- **[Native Runner Plan](./native-runners.md)** - Claude/Codex transport foundation and integration security gates
- **[Claude Isolation Fixtures](./claude-isolation.md)** - Synthetic hostile cases, identity-bound observations, and unverified runtime gates
- **[Guarded Shared Tool Dispatch](./guarded-tool-dispatch.md)** - Transport-neutral execution order and host trust boundaries
- **[Host-owned GM Turn Port](./host-gm-turn-port.md)** - Provider-neutral frame turn boundary with characterized API parity
- **[Frame Gameplay Reliability](./frame-gameplay-reliability.md)** - Stable shop item identity and final-state scene precedence
- **[Frame Phase Tool Policy](./frame-phase-tools.md)** - Refresh exploration and combat tools from authoritative state between provider steps
- **[Beat Pipeline](./beat-pipeline.md)** - #863 Phase 1 server plan: live outcome beats, persisted DECIDE pauses, phased RESOLVE/NARRATE
- **[Frame Turn Contract](./frame-turn-contract.md)** - Real executor fixtures, skill prerequisites, and truthful termination metadata
- **[Frame Scenario Goldens](./frame-scenario-goldens.md)** - Multi-turn production-loop transcripts: frame, state, history, events
- **[Frame Memory](./frame-memory.md)** - What enters each GM call; beats beyond the replay window become story pages, once each
- **[Codex RPC Lifecycle](./codex-rpc.md)** - Bounded persistent transport, correlation, and turn teardown
- **[Desktop Owned-Child Startup](./desktop-readiness.md)** - Private launch identity, collision handling, and readiness lifecycle
- **[Scoped Native Bootstrap](./native-bootstrap.md)** - Desktop IPC, explicit dev pairing, memory-only authority, and trusted registry

### GlyphKit Design System

- **[GlyphKit Design System Guide](./design-system.md)** - Architecture, APIs, and creating themes
- **[Theme Tokens Reference](./theme-tokens.md)** - CSS variables and design tokens
- **[Storybook Guide](./storybook-guide.md)** - Component development and testing

### Motion System

The `@mythxengine/mythx-theme/motion` subpackage provides Framer Motion integration with pixel-perfect, retro 16-bit style animations. See the Storybook Motion category for interactive demos.

Key features:

- **Step-based easing** - `steps(N)` timing for authentic retro feel
- **Pixel snapping** - All position values snap to integers
- **Genre variants** - Fantasy, Sci-Fi, Paranoia, Horror, Dungeon animations
- **Accessibility** - Respects `prefers-reduced-motion`

### Package Documentation

- **[@mythxengine/mythx-theme](../../packages/mythx-theme/README.md)** - Theme package README
- **[Codex Preflight Observations](./codex-preflight.md)** - Bounded config/auth projections; real isolation and login proof remain gated
- **[Native Selection Policy](./native-selection.md)** - Strict selections, deterministic defaults, and operation-scoped verification
- **[Native Operations and Scheduler](./native-operations.md)** - Shared inference port, bounded profile queues, and cancellation ownership
- **[Local Native Security](./local-native-security.md)** - Loopback binding, reserved routes, per-launch request authority, and remaining startup gates

## Quick Links

### Development Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Type check (uses tsgo for fast checking)
pnpm typecheck:fast

# Run Storybook
pnpm storybook

# Build mythx-theme only
pnpm --filter @mythxengine/mythx-theme build
```

### Key Files

| File                                                  | Purpose                        |
| ----------------------------------------------------- | ------------------------------ |
| `packages/mythx-theme/src/config/theme-config.ts`     | Core types and Zod schemas     |
| `packages/mythx-theme/src/registry/presets/`          | 5 built-in theme presets       |
| `packages/mythx-theme/src/provider/ThemeProvider.tsx` | React context provider         |
| `packages/mythx-theme/src/motion/`                    | Framer Motion integration      |
| `packages/mythx-theme/src/motion/core/`               | PixelMotion, easing, utils     |
| `packages/mythx-theme/src/motion/variants/`           | Animation presets by component |
| `packages/mythx-theme/src/motion/variants/genre/`     | Genre-specific animations      |
| `.storybook/main.ts`                                  | Storybook configuration        |
| `stories/`                                            | Component stories              |
| `stories/Motion/`                                     | Motion system stories          |

### Theme Presets

| Theme           | Genre    | Primary | Accent  |
| --------------- | -------- | ------- | ------- |
| `kingdom-quest` | Fantasy  | Purple  | Gold    |
| `neon-terminal` | Sci-Fi   | Cyan    | Magenta |
| `alpha-complex` | Paranoia | Red     | Yellow  |
| `shadow-realm`  | Horror   | Crimson | Green   |
| `deep-dungeon`  | Dungeon  | Gray    | Orange  |

## Getting Started

1. **Read the design system guide** to understand the architecture
2. **Check the token reference** when styling components
3. **Use Storybook** to develop and test visually
4. **Follow the pixel-perfect principles**:
   - 8px grid alignment
   - `steps()` timing functions
   - CSS variables for all colors
   - No font anti-aliasing
