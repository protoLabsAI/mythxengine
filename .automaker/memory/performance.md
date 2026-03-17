---
tags: [performance]
summary: performance implementation decisions and patterns
relevantTo: [performance]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 1
  referenced: 0
  successfulFeatures: 0
---

# performance

#### [Pattern] Using ref-based guards to eliminate unnecessary effect re-runs instead of adding dependencies to the dependency array (2026-02-24)

- **Problem solved:** SoloSessionContent.tsx useEffect was re-running on every character state update despite not needing the updated characters
- **Why this works:** A ref guard (`startMessageSentRef`) already prevents multiple executions - adding `state.characters` to dependencies would cause wasteful re-runs. Refs act as a more efficient guard than dependency-based re-runs when the effect should only execute once per session
- **Trade-offs:** Requires understanding both the ref guard mechanism AND dependency array semantics - more complex cognitive model but better performance. If ref guard is misunderstood, can lead to subtle bugs
