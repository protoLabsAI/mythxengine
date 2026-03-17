---
tags: [security]
summary: security implementation decisions and patterns
relevantTo: [security]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 12
  referenced: 2
  successfulFeatures: 2
---

# security

#### [Pattern] Applied Zod safeParse with error UI fallback consistently across 3 interrupt forms (PushRollForm, ResistConsequenceForm, PositionEffectForm) (2026-02-24)

- **Problem solved:** Interrupt context data flows from events and may be stale, malformed, or invalid at runtime
- **Why this works:** safeParse returns Result<T, E> instead of throwing; fallback UI prevents component crashes from invalid data; validates at data trust boundary (component entry point)
- **Trade-offs:** Slightly more verbose per-component (vs extracted validator) but catches data corruption early and prevents cascading failures
