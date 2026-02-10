# M1.5: Solo Gameplay Stabilization

**Status**: Ready for implementation
**Duration**: 2-3 weeks
**Dependencies**: M1 complete (all 6 phases merged)
**Author**: Ava Loveland, Chief of Staff
**Version**: 2.0 (post-antagonistic review)

---

## Overview

Transform the MythxEngine web experience from a chat-driven interface into a stage-driven 16-bit RPG. The game starts immediately — narrative opening for new sessions, recap narration for continued ones. All gameplay flows through stages, interrupts, and the command bar. Chat exists only as an OOC drawer for talking to the GM about rules and meta-game.

### Success Metric

**Definition of Done**: A solo player can launch a session, the game opens with a narrative stage (no chat preamble), play through combat/exploration/dialogue for 30+ minutes using only stages and interrupts, and never need to type in the OOC chat drawer.

---

## Phases

| Phase | File | Duration | Dependencies |
|-------|------|----------|--------------|
| 1 | [phase-1-infrastructure.md](./phase-1-infrastructure.md) | 3-4 days | None — START HERE |
| 2 | [phase-2-session-route.md](./phase-2-session-route.md) | 4-5 days | Phase 1 |
| 3 | [phase-3-agent-alignment.md](./phase-3-agent-alignment.md) | 2-3 days | Phase 2 |
| 4 | [phase-4-interactive-wiring.md](./phase-4-interactive-wiring.md) | 2-3 days | Phase 3 |

**Critical Path**: Phase 1 → Phase 2 → Phase 3 → Phase 4 (sequential)

---

## Problem Statement

Players launch a game session and land in a chat window. They type messages, the AI types back. Dice rolls, combat, dialogue, exploration — all rendered as text in a scrolling chat log. The 16-bit stage system, the interrupt forms, the combat HUD, the dialogue boxes with typewriter effects — none of it shows up because the session route renders GMView (chat-centric) instead of SoloView (stage-centric).

The CLI play experience (Claude Code plugin) feels like an RPG. The web experience feels like ChatGPT with sidebars.

## Critical Bugs Addressed

- P2: CopilotKit state streaming breaks on tool calls
- Dual event paths (CopilotKit pendingEvents + WebSocket EventBus) with mismatched event types
- `set_stage` tool schema missing `shop` and `rest` stage types + content builders
- 6 game event card types disabled (CopilotKit parameter incompatibility)
- CommandBar `onAction` is a console.log stub
- Agent narrative text leaks into chat even when stages are active

## Phase Sequencing

```
Phase 1: Infrastructure (no UI changes)
  ├─ 1. Fix set_stage schema        ─┐
  └─ 2. Event pipeline consolidation ─┤ (parallel, no dependency)
                                      │
Phase 2: Session Route (depends on Phase 1)
  ├─ 3. Extract SoloSessionContent   ─┐
  ├─ 4. Session route → SoloView     ─┤ (sequential)
  ├─ 5. Wire CommandBar → Agent      ─┤
  └─ 6. Auto-start mechanism         ─┘
                                      │
Phase 3: Agent Alignment (depends on Phase 2)
  ├─ 7. Output post-processor        ─┐
  ├─ 8. Revise agent prompts         ─┤ (parallel)
  └─ 9. Remove dead CopilotKit actions┘
                                      │
Phase 4: Interactive Wiring (depends on Phase 3)
  └─ 10. Wire stage callbacks         ─┘
```

## Acceptance Criteria

- [ ] `set_stage` tool supports all 8 stage types with proper content schemas
- [ ] All game events reach frontend via WebSocket EventBus only (no CopilotKit pendingEvents dependency)
- [ ] Session route renders SoloView inside 4:3 GameViewport
- [ ] New game auto-starts with narrative stage opening — no user input required
- [ ] Continued game auto-starts with recap via narrative stage
- [ ] NPC dialogue renders in DialogueStage with typewriter effect and clickable responses
- [ ] Combat triggers CombatStage with action interrupts
- [ ] CommandBar actions reach the agent and trigger appropriate gameplay responses
- [ ] Chat drawer is labeled OOC, agent narrative text does not appear in it
- [ ] All 9 interrupt forms trigger correctly from agent tool calls
- [ ] Interactive stages (shop buy, rest continue, dialogue response) have working callbacks
- [ ] Full solo session (30+ min) completable without typing in the OOC chat

## Out of Scope

- Multiplayer / phone views (M2)
- Desktop packaging (M3)
- New stage types beyond existing 8
- World generation UI overhaul
- Mobile layout optimization
- Langfuse prompt management migration
- New game mechanics or tools
- GM quick actions in GMView (GMView is being replaced)
- Backwards compatibility with current chat-driven session flow

## Key Architecture Decisions

| Decision | Rationale |
|----------|-----------|
| Consolidate events on WebSocket, keep CopilotKit for messaging only | WebSocket EventBus works reliably; CopilotKit pendingEvents has the P2 bug |
| Frontend sends `[SYSTEM:START]` to trigger game opening | Simplest approach, no graph topology changes needed |
| Output post-processor suppresses chat echo after stage changes | Technical enforcement > prompt instructions for reliable behavior |
| Extract SoloSessionContent as shared component | Reuse between solo route and session route, single source of truth |
| Character creation flows through stages + interrupts | Creation IS the opening narrative; player makes choices through interrupts embedded in the story |
| No backwards compatibility with chat-driven flow | Clean break; chat becomes OOC-only |

---

**Next Milestone**: [M2: Multiplayer](../m2-multiplayer/README.md)
