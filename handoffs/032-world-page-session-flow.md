# Handoff: World Page Session Flow Bug

## Problem

Starting a session from the world detail page (`/world/[worldId]`) → "Start New Session" navigates to `/world/[worldId]/session/[sessionId]` which shows "Loading session..." spinner that never resolves.

The solo game flow (`/play` → solo wizard → game) works correctly.

## Root Cause (suspected)

The world page session flow creates a session and navigates to a session page that:

1. May not properly initialize the game loop context
2. May not go through the character creation wizard (no archetype selected, no player created)
3. The session page component may expect data that only the solo wizard provides

## Working Flow (solo)

```
/play → /solo/new → NewSoloClient wizard
  → Select world → Select archetype → Name character → Configure party
  → POST /api/sessions (creates session with all context)
  → Navigate to /solo/[sessionId]
  → SoloSessionContent loads with full context
```

## Broken Flow (world page)

```
/world/[worldId] → "Start New Session"
  → Creates session (how? what API?)
  → Navigate to /world/[worldId]/session/[sessionId]
  → Page loads but spinner never resolves
```

## Files to investigate

- `apps/web/src/app/(frontend)/world/[worldId]/page.tsx` — world detail page
- `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx` — session page
- Compare with `apps/web/src/app/(frontend)/solo/[sessionId]/page.tsx` — working solo session page

## Fix options

1. **Redirect to solo wizard** — "Start New Session" on world page redirects to `/solo/new?worldId=X` pre-selecting that world
2. **Fix the world session page** — make it work like the solo page with proper game loop init
3. **Remove the world session page** — just use the solo flow for everything
