---
tags: [gotcha, mistake, edge-case, bug, warning]
summary: Mistakes and edge cases to avoid
relevantTo: [error, bug, fix, issue, problem]
importance: 0.9
relatedFiles: []
usageStats:
  loaded: 43
  referenced: 6
  successfulFeatures: 6
---

# Gotchas

Mistakes and edge cases to avoid. These are lessons learned from past issues.

---

#### [Gotcha] Debug console.log statements removed from 4 locations without documented replacement with structured logging (2026-02-24)

- **Situation:** Removed logging from use-rpg-agent.ts, SoloSessionContent.tsx (2 places), use-game-state-sync.ts
- **Root cause:** Bare console.log causes log pollution and is problematic for production observability
- **How to avoid:** Cleaner code but loss of developer observability during debugging; no evidence structured logging replaced console statements

#### [Gotcha] The respond callback parameter must be called with optional chaining (respond?.()) because TypeScript type context can narrow respond to undefined even when provided at runtime. (2026-02-24)

- **Situation:** All 6 interactive actions pass respond callback but optional chaining is required to pass type checking
- **Root cause:** Type inference from React component props + callback parameter typing creates scenarios where TypeScript cannot guarantee respond exists, even though CopilotKit always provides it
- **How to avoid:** Optional chaining adds safety but obscures the fact that respond is always defined at runtime - can be confusing for future maintainers

#### [Gotcha] InterruptRequest type requires both timestamp field and type-specific context properties - missing timestamp causes type errors for SELECTION type interrupts. (2026-02-24)

- **Situation:** Initial implementation of requestSelection action omitted timestamp property, causing TypeScript compilation failure
- **Root cause:** InterruptRequest has required fields that aren't obvious from the API surface - need to check actual type definition for each interrupt type being used
- **How to avoid:** Extra boilerplate (Date.now()) but ensures interrupt properly serializable and timestamped for logging

#### [Gotcha] TypeScript type safety gap: external runtime data can violate compile-time types without detection (2026-02-24)

- **Situation:** Form context and component props typed as specific shapes but arriving with different structures at runtime
- **Root cause:** Types are compile-time constructs erased before execution. Data from parent components (prop drilling), APIs, or user input bypasses type checking entirely. Silent casts mask this violation. This is root cause of many runtime bugs in typed codebases
- **How to avoid:** Zod adds parsing overhead and schema boilerplate, but prevents silent failures and enables recovery paths
