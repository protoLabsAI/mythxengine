---
tags: [ui]
summary: ui implementation decisions and patterns
relevantTo: [ui]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 3
  referenced: 1
  successfulFeatures: 1
---

# ui

#### [Pattern] Reuse existing card components (DiceRollCard, TestOutcomeCard, etc.) as render targets in CopilotKit actions rather than creating action-specific display components (2026-02-24)

- **Problem solved:** Needed to display 6 different game event types through CopilotKit display actions; card components already existed for these events in game-events directory
- **Why this works:** Eliminates component duplication; leverages existing tested UI components; maintains single source of truth for event display styling and logic
- **Trade-offs:** Simpler implementation vs potential coupling of game event display to CopilotKit integration; changes to card components immediately affect CopilotKit displays (could be feature or liability)

#### [Pattern] All 6 interactive actions reuse existing components (DialogueStage, ShopStage, ConfirmationForm, etc.) without wrapper/adapter layer - directly render in action handler. (2026-02-24)

- **Problem solved:** Implementing showDialogue, showShop, requestCombatAction, requestPlayerAction, requestConfirmation, and requestSelection actions
- **Why this works:** Existing components already handle all required rendering and props. Direct reuse minimizes code, avoids abstraction overhead, and keeps changes localized to hook file.
- **Trade-offs:** Simpler and less code now, but 6 similar patterns may be harder to maintain if UI behavior needs to change uniformly across all actions
