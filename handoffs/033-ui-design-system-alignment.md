# Handoff: UI Design System Alignment

## Context

Typography system foundation shipped in PR #221. The `typo.*` classes and CSS custom property scale are ready. Now every component with hardcoded font sizes needs migrating, plus broader consistency fixes.

## Task List

### P0 — Font Size Migration (use `typo.*` classes)

Each file needs `text-[Xpx]` replaced with the appropriate `typo.*` class from `lib/styles.ts`.

**Mapping:**

- `text-[6px]`, `text-[7px]`, `text-[8px]` + `font-pixel uppercase` → `typo.label`
- `text-[8px]`, `text-[9px]` + `font-pixel` → `typo.secondary`
- `text-[10px]` (no font-pixel) → `typo.body`
- `text-[10px]` + `font-pixel` → `typo.bodyPixel`
- `text-[10px]`, `text-[11px]`, `text-[12px]` + `font-pixel uppercase` → `typo.heading`
- `text-sm`, `text-xs` + `font-pixel` → `typo.heading` or `typo.bodyPixel`

**Files to migrate (by priority):**

#### Game views (always visible)

- [ ] `components/game/HudBar.tsx` — DONE (PR #221)
- [ ] `components/game/CharacterCard.tsx`
- [ ] `components/game/CharacterBar.tsx`
- [ ] `components/game/HPBar.tsx`
- [x] ~~`components/game/` party panel~~ — file deleted as dead code (#1206); the play surface uses `components/frame/PartyPanel.tsx`
- [ ] `components/game/CombatantCard.tsx` — has 7px/8px/9px/10px mix
- [ ] `components/game/OutcomePanel.tsx` — has 7px/11px outliers
- [ ] `components/game/AIPartyMemberCard.tsx` — has 6px/12px outliers

#### Chat components

- [ ] `components/chat/GameChatMessages.tsx`
- [ ] `components/chat/PixelUserMessage.tsx`
- [ ] `components/chat/PixelAssistantMessage.tsx`
- [ ] `components/chat/ChatHeader.tsx`
- [ ] `components/chat/ChatPage.tsx`

#### Game event cards

- [ ] `components/game-events/DiceRollCard.tsx`
- [ ] `components/game-events/TestOutcomeCard.tsx`
- [ ] `components/game-events/AttackResultCard.tsx`
- [ ] `components/game-events/ImageCard.tsx`
- [ ] `components/game-events/ToolActivityLog.tsx`

#### Solo wizard

- [ ] `components/solo-wizard/ArchetypeSelectionStep.tsx`
- [ ] `components/solo-wizard/CharacterNameStep.tsx`
- [ ] `components/solo-wizard/PartyConfigStep.tsx`
- [ ] `components/solo-wizard/WorldSelectionStep.tsx`

#### Image gen

- [ ] `components/imagegen/ImageGenCompact.tsx`

#### Pages

- [ ] `app/(frontend)/generate/page.tsx`
- [ ] `app/(frontend)/dashboard/Client.tsx`
- [ ] `app/(frontend)/play/Client.tsx`
- [ ] `app/(frontend)/world/[worldId]/page.tsx`

### P1 — Card/Surface Consistency

Replace inline border/bg with shared constants.

- [ ] `components/fantasy/PixelWindow.tsx` — use `pixelSurface` instead of inline style
- [ ] `components/chat/PixelUserMessage.tsx` — use `pixelSurface`
- [ ] `components/chat/PixelAssistantMessage.tsx` — use `pixelSurfaceElevated`
- [ ] `components/chat/ChatPage.tsx` — use `pixelSurface`

### P2 — Header Consolidation

Create one `PageHeader` component and replace per-page headers.

- [ ] Create `components/layouts/PageHeader.tsx` — reusable header with back button, title, actions
- [ ] Replace `ChatHeader.tsx` header
- [ ] Replace `Dashboard` inline header
- [ ] Replace `ImageGenClient` inline header
- [ ] Replace `GeneratePage` header

### P3 — Opacity Syntax Standardization

Replace `style={{ opacity }}` and `opacity-50` with Tailwind `/50` syntax.

- [ ] `components/game/HudBar.tsx` — HudDivider uses inline style
- [ ] `components/fantasy/PixelWindow.tsx` — inline style
- [ ] Audit remaining files

### P4 — Font Scale Settings UI

Add a settings panel where users can switch between sm/md/lg scale.

- [ ] Create font scale toggle (3 buttons: S M L) in a settings dropdown
- [ ] Wire into `useFontScale` hook
- [ ] Add to game session HudBar or settings panel

### P5 — Badge Consolidation

- [ ] Merge `OutcomeBadge` into `Badge` with an `outcome` variant
- [ ] Update all consumers
