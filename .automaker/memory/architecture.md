---
tags: [architecture]
summary: architecture implementation decisions and patterns
relevantTo: [architecture]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 13
  referenced: 2
  successfulFeatures: 2
---

# architecture

#### [Gotcha] Removing state.characters from dependency array while keeping startMessageSentRef guard creates an implicit hidden dependency that isn't explicit in the code. (2026-02-24)

- **Situation:** SoloSessionContent.tsx effect re-ran on every character update despite ref guard preventing duplicate starts.
- **Root cause:** Performance optimization - character updates shouldn't trigger auto-start logic since ref already guards against duplicates.
- **How to avoid:** Gains: fewer effect re-runs (performance). Loses: explicit dependency tracking and self-documenting code.

#### [Pattern] WebSocket race condition guard (wsRef.current === ws) prevents stale connection callbacks from executing after unmount or reconnection. (2026-02-24)

- **Problem solved:** EventBusContext onopen fires asynchronously; by execution time, wsRef.current may point to a newer WebSocket, but closure still references old ws variable.
- **Why this works:** React Strict Mode double-mounts components in dev, and concurrent effects can cause multiple WebSocket creations. Without the check, old connection callbacks execute and corrupt state.
- **Trade-offs:** Gains: prevents silent state corruption from stale callbacks. Loses: 2 lines of code and 1 reference comparison per connection.

### Removed 11 dead event type definitions (TIME_ADVANCED, SNAPSHOT_UPDATED, etc.) from channels.ts that are never emitted anywhere in the codebase. (2026-02-24)

- **Context:** Event listeners in use-game-state-sync.ts were handling events that the system never actually publishes.
- **Why:** Dead event types increase system surface area and create false contracts - developers may add listeners expecting these events to work, creating bugs.
- **Rejected:** Keeping dead types for potential future use or 'completeness' - this defers the problem and increases confusion.
- **Trade-offs:** Gains: smaller event contract, clearer intent, prevents accidental listener code. Loses: ability to quickly re-add events without re-declaring types.
- **Breaking if changed:** If external integrations were listening for these 'dead' events (unlikely but possible), removing type definitions would cause compilation failures in that code.

### Extended CharacterSnapshotSchema with optional inventory field instead of using `as any` casts at usage sites (SoloView.tsx) (2026-02-24)

- **Context:** Type mismatch between expected Character shape and actual shape available in snapshot context
- **Why:** Schema becomes single source of truth for data shape; casting scatters type assumptions across codebase creating type drift risk
- **Rejected:** Keeping `as any` casts at usage sites - simpler in moment but spreads type assumptions across codebase
- **Trade-offs:** Requires schema change (affects multiple dependent systems) but prevents casting debt and compiler-enforced consistency
- **Breaking if changed:** If reverted to casts, future changes to Character shape won't be caught at definition time; type contract becomes implicit rather than explicit

#### [Pattern] Identical Zod validation pattern replicated in 3 separate interrupt form components rather than extracted to shared utility (2026-02-24)

- **Problem solved:** PushRollForm, ResistConsequenceForm, and PositionEffectForm all need to validate context data
- **Why this works:** Explicit repetition ensures each component owns its validation contract; pattern is explicit and locally understandable; avoids tight coupling to shared validator
- **Trade-offs:** Code repetition (3 copies) but component self-sufficiency and failure isolation; changes to one form's validation won't affect others

### Define local type interfaces for CopilotKit instead of importing types directly from @copilotkit/react package (2026-02-24)

- **Context:** Registering display event actions with useCopilotAction required type definitions for action payloads and parameters
- **Why:** Decouples the action registration from CopilotKit package versions; avoids breaking changes when CopilotKit types evolve or package is upgraded
- **Rejected:** Direct imports from @copilotkit/react types - tightly couples implementation to specific package versions and structure
- **Trade-offs:** Slightly more boilerplate (local interface definitions) vs resilience to external package changes; easier to version-pin at integration boundary
- **Breaking if changed:** If CopilotKit package is upgraded and its action shape changes, local interfaces must be updated; direct imports would fail at compile time, but this approach fails silently if interfaces diverge

#### [Pattern] Centralize all display action registrations in a single wrapper component (GameEventActions) that calls individual hooks, then mount this one component in provider stack (2026-02-24)

- **Problem solved:** 6 separate display actions needed to be registered with CopilotKit, each potentially residing in different hooks or locations
- **Why this works:** Single source of truth for all available display actions; easier to audit what actions exist, add new ones, or remove actions; simplifies provider setup and component tree clarity
- **Trade-offs:** One extra wrapper component file vs significantly improved discoverability and maintainability; action registration becomes explicit and enumerable

### Used CopilotKit's renderAndWaitForResponse pattern to block agent execution until player responds, rather than implementing manual interrupt state management. (2026-02-24)

- **Context:** Needed to make AI agent wait for interactive player choices (dialogue, combat, shop, etc.)
- **Why:** Eliminates need for interrupt queue state management, cleanup handlers, and timeout logic. CopilotKit handles the blocking semantics natively.
- **Rejected:** Manual state management approach: managing interrupt queue, response callbacks, and promise resolution in app state
- **Trade-offs:** Easier implementation and fewer edge cases, but ties agent blocking logic to CopilotKit framework - harder to swap implementations
- **Breaking if changed:** If switching away from this pattern, would require implementing promise-based blocking, cleanup on unmount, and handling cases where response never arrives

#### [Gotcha] React Strict Mode creates race conditions in asynchronous callbacks by running effects twice, requiring closure-time guards on async operations (2026-02-24)

- **Situation:** WebSocket onopen callback in React Strict Mode will fire twice with potentially different ws references - the second time with a stale reference from the first effect run
- **Root cause:** React Strict Mode intentionally runs effects twice in development to expose bugs. Without the `wsRef.current === ws` guard, the callback executed during effect cleanup might reference an old WebSocket instance, causing handlers to operate on disconnected connections
- **How to avoid:** Adds 1-line guard per async callback but prevents subtle production bugs. Cost is minimal but requires understanding React Strict Mode semantics

### Correlate dead event type definitions with dead event listeners as a single cleanup pass rather than separate refactors (2026-02-24)

- **Context:** TIME_ADVANCED, SNAPSHOT_UPDATED and 9 other event types were defined in channels.ts but never emitted anywhere; corresponding listeners existed in use-game-state-sync.ts
- **Why:** Dead event definitions indicate the system's event contract has drifted from implementation. Dead listeners amplify confusion about which events actually flow through the system. Removing both together prevents developers from adding new listeners to events that will never fire
- **Rejected:** Could leave event definitions but remove listeners (creates false contract), or remove definitions but keep listeners (listener code becomes orphaned and confusing)
- **Trade-offs:** Single coordinated cleanup is clearer than split cleanup but requires auditing multiple files. Easier to maintain going forward since event hygiene is enforced
- **Breaking if changed:** If external code depends on these event types or listeners, removal breaks integration points. However, removal also prevents incorrect assumptions about event flow

#### [Pattern] Dead listener removal reveals design drift in event-driven systems - unused listeners indicate abandoned features or incomplete refactoring (2026-02-24)

- **Problem solved:** 15 lines of listener code for events that are never emitted suggests features were planned, started, but never completed or were removed during refactoring
- **Why this works:** Event listeners that have no corresponding emitters accumulate over time and increase cognitive load. They signal to other developers that certain event flows exist when they don't. Regular removal prevents this confusion
- **Trade-offs:** Requires periodic auditing but keeps the actual event flow synchronized with the code. Easier to understand what really happens vs what was planned

#### [Pattern] Zod runtime validation layer for form context instead of TypeScript type casts (2026-02-24)

- **Problem solved:** Interrupt forms receiving context data that could have wrong shape at runtime (PushRollForm, ResistConsequenceForm, PositionEffectForm)
- **Why this works:** TypeScript types are compile-time only and erased at runtime. External data (props, API responses) can violate types without compiler catching it. Zod safeParse() bridges this gap by validating structure at runtime and enabling graceful error handling with user-facing messages instead of silent crashes
- **Trade-offs:** Adds upfront schema definition code and small parsing overhead, but catches mismatches early and provides clear error messages

### Centralize type definitions in source schemas rather than distribute type casts across consumers (2026-02-24)

- **Context:** Character snapshot inventory field needed by SoloView and potentially other components - originally accessed with scattered 'as any' casts
- **Why:** Single source of truth pattern: one schema definition means all consumers get the field automatically, preventing cast duplication. Changes to schema shape propagate everywhere. Removes maintenance burden of updating casts in multiple places when type changes
- **Rejected:** Could keep 'as any' casts at each usage site or create local type extensions per component
- **Trade-offs:** Requires touching core CharacterSnapshotSchema but eliminates cast duplication and makes API contract explicit
- **Breaking if changed:** Without this approach, type changes require cast updates scattered across codebase - higher surface area for bugs and easier to miss locations

#### [Pattern] Validation at props entry point creates clear boundary between untrusted external data and validated internal state (2026-02-24)

- **Problem solved:** Form context validation happening once when component receives props, not repeated during render cycles
- **Why this works:** Establishes contract: props are untrusted until safeParse() succeeds. After validation, data can be used safely without repeated checks. Prevents validation overhead from repeated checks and creates single location where data trustworthiness is established
- **Trade-offs:** Requires careful typing to distinguish validated vs unvalidated data, but enables deterministic error handling and prevents duplicate validation work

### Use local type interfaces instead of importing types directly from @copilotkit package (2026-02-24)

- **Context:** CopilotKit integration for action registration. Test 5 explicitly verifies that no direct @copilotkit type imports exist.
- **Why:** Decouples application from CopilotKit package versioning. Direct type imports create tight version coupling where CopilotKit upgrades could break type compatibility.
- **Rejected:** Direct import: `import type { CopilotAction } from '@copilotkit'` - tightly couples type contracts to upstream package versions
- **Trade-offs:** Requires maintaining local interface definitions, but gains version independence and ability to adapt types to application needs without upstream changes
- **Breaking if changed:** If application later needs to work with multiple CopilotKit versions or has breaking type changes upstream, direct imports would require widespread code changes. Local interfaces allow version adapter pattern.

### Wrap all action hooks in a single `GameEventActions` component mounted in provider instead of mounting each hook individually (2026-02-24)

- **Context:** Need to register 6 hooks in `CopilotKit` provider without cluttering provider setup
- **Why:** Centralizes feature lifecycle. Adding/removing actions only requires modifying one component, not provider setup. Makes feature self-contained and portable (can be disabled by commenting out one line).
- **Rejected:** Mount each action hook directly: `<useShowDiceRoll /> <useShowTestOutcome />` etc. in providers.tsx - scatters feature across setup file, makes feature coupling visible
- **Trade-offs:** One extra component layer (wrapper), but provider setup stays clean and feature is easy to toggle/remove/test
- **Breaking if changed:** If hooks are mounted directly in provider, then changing action count requires provider.tsx changes. Wrapper prevents that - only GameEventActions.tsx needs changes for new actions.

#### [Gotcha] Hooks using CopilotKit context (like `useCopilotAction`) must be called inside `CopilotKit` provider boundary; structural position matters (2026-02-24)

- **Situation:** Test 6 verifies `GameEventActions` is positioned inside `<CopilotKit>` wrapper, not just rendered somewhere in app
- **Root cause:** Context hooks only work within their provider's React tree. If `GameEventActions` is mounted above or outside `CopilotKit` provider, `useCopilotAction` hooks will error.
- **How to avoid:** Constrains where component can be placed in tree (must be child of CopilotKit), but gives you provider initialization guarantees
