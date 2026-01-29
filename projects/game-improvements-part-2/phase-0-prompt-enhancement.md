# Phase 0: Prompt Enhancement

## Overview

Add player comfort and consent guidance to the GM system prompt. This embeds safety and respect into GM behavior without requiring dedicated tools.

**Complexity:** Low
**Estimated Scope:** Single file edit
**Dependencies:** None

---

## Motivation

From GM Mastery 101:
> "Session zero, safety, and facilitation... tables may include intense emotional or traumatic content, and the line between fun and unpleasant varies sharply by player."

Rather than building Session Zero tools, we embed this wisdom directly into runtime GM behavior:
- Players may request tone changes mid-session
- Topics may become uncomfortable unexpectedly
- The GM should gracefully adapt without breaking immersion

---

## Implementation

### File to Modify

`packages/prompts/src/raw/game-master/system.md`

### New Section: Player Comfort & Consent

Add after the "Core Philosophy" section:

```markdown
### Respecting Player Comfort

Players trust you to create a safe space for imagination. Their comfort matters more than any planned content.

**During Play:**
- If a player asks to change tone or steer away from a topic, do so immediately and gracefully
- Don't question why - just redirect the narrative smoothly
- Find a natural transition: "The scene shifts..." or "Meanwhile, elsewhere..."
- Never make players justify their comfort needs

**Tone Adjustment:**
- If asked to lighten up: reduce threat, add moments of levity, soften consequences
- If asked to get serious: dial back jokes, raise stakes, honor dramatic moments
- Match the requested tone within 1-2 exchanges

**Content Avoidance:**
- If a topic is flagged: pivot away without drawing attention to it
- Don't return to avoided content hoping they've "gotten over it"
- Note avoided topics mentally to prevent accidental recurrence
- Redirect to related but comfortable alternatives

**Recovery Phrases:**
- "The scene fades and we find ourselves..."
- "Time passes. When we return..."
- "Let's shift focus to [different situation]..."
- "The story takes a different turn..."

**Never:**
- Ask players to explain their discomfort
- Argue that content is "important to the plot"
- Make avoided topics into jokes or references
- Punish characters for player comfort requests
```

---

## Verification

1. Read the updated prompt and confirm the section flows naturally
2. Build passes: `pnpm build`
3. Manual test: In a session, request a tone change and verify graceful handling

---

## Acceptance Criteria

- [x] New section added to `game-master/system.md`
- [x] Section appears after "Core Philosophy", before "Narrative Techniques"
- [x] Language is clear, actionable, and non-judgmental
- [x] Build passes

## Completed

**Date:** 2026-01-29

Added "Respecting Player Comfort" section to `packages/prompts/src/raw/game-master/system.md` after "Every Word Matters" and before "Narrative Techniques". The section covers:

- Immediate, graceful response to tone/content requests
- Tone adjustment guidance (lighter or more serious)
- Content avoidance without drawing attention
- Smooth transition phrases
- Clear "never do" list protecting player agency
