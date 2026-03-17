---
tags: [api]
summary: api implementation decisions and patterns
relevantTo: [api]
importance: 0.7
relatedFiles: []
usageStats:
  loaded: 3
  referenced: 1
  successfulFeatures: 1
---

# api

#### [Gotcha] Git worktrees in monorepos don't automatically have build dependencies installed; build tools and package managers may not be available in the worktree (2026-02-24)

- **Situation:** Attempted to verify build in isolated feature worktree; pnpm not found despite being defined in root package configuration
- **Root cause:** Each worktree is isolated filesystem state; node_modules and global tool installation are not shared across worktrees unless explicitly configured to use shared folders
- **How to avoid:** Isolation prevents state conflicts between branches vs requires setup/installation per worktree or shared dependency strategy

#### [Pattern] Individual `useCopilotAction` hooks per action with dedicated parameter schemas that must match card component props (2026-02-24)

- **Problem solved:** 6 game event actions (dice roll, test outcome, attack result, character update, stress change, clock tick) need to be registered with CopilotKit agent
- **Why this works:** Separation of concerns at the action level. Each hook is independently: testable, parameterizable, and mountable. Parameter schema acts as explicit contract between AI agent and UI component.
- **Trade-offs:** More code (6 hooks vs 1), but each action's parameters are explicit and schema mismatch with component props is caught by visual rendering failures rather than subtle bugs

#### [Gotcha] Action parameter schemas must structurally match card component props; mismatches don't throw errors, they silently fail to render (2026-02-24)

- **Situation:** Parameter schema defines what the AI agent can pass; card component has specific prop requirements. Mismatch creates silent failure mode.
- **Root cause:** CopilotKit's render prop accepts component + props but doesn't validate at registration time. Props validation happens at React render time, which may be too late to debug where mismatch originated.
- **How to avoid:** Runtime discovery of mismatches means tests must explicitly verify parameter schema format and structure, not just existence
