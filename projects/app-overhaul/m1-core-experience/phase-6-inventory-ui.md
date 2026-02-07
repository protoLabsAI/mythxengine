# M1 Phase 6: Inventory UI

**Duration**: 1.5 weeks (reduced from 2 — backend complete, UI components partially built)
**Owner**: Frontend Lead
**Dependencies**: M0 complete (confirmed)
**Parallel Work**: Phase 1, 3, 4, 5 can run simultaneously

---

## Overview

Build a complete visual inventory management system with drag-and-drop. The backend (9 inventory tools) and basic UI components (EquipmentSlotGrid, ItemCard, ItemGrid, ItemSlot) are **already built**. This phase assembles them into a full InventoryPanel, adds drag-and-drop, tooltips, and real-time event updates.

---

## What Already Exists

### Backend Tools (ALL Complete)
| Tool | Location | Status |
|------|----------|--------|
| `upgrade_inventory` | `packages/tools/src/inventory/upgrade-inventory.ts` | Done |
| `list_inventory` | `packages/tools/src/inventory/list-inventory.ts` | Done |
| `add_item` | `packages/tools/src/inventory/add-item.ts` | Done |
| `remove_item` | `packages/tools/src/inventory/remove-item.ts` | Done |
| `modify_gold` | `packages/tools/src/inventory/modify-gold.ts` | Done |
| `equip_item` | `packages/tools/src/inventory/equip-item.ts` | Done |
| `unequip_item` | `packages/tools/src/inventory/unequip-item.ts` | Done |
| `use_item` | `packages/tools/src/inventory/use-item.ts` | Done |
| `transfer_item` | `packages/tools/src/inventory/transfer-item.ts` | Done |

### Inventory Events (ALL Defined)
```
INVENTORY_UPGRADED, ITEM_ADDED, ITEM_REMOVED, ITEM_EQUIPPED,
ITEM_UNEQUIPPED, ITEM_USED, ITEM_TRANSFERRED, GOLD_CHANGED
```

### Frontend Components (Partial)
| Component | Location | Status |
|-----------|----------|--------|
| EquipmentSlotGrid | `apps/web/src/components/inventory/EquipmentSlotGrid.tsx` | Done |
| ItemCard | `apps/web/src/components/inventory/ItemCard.tsx` | Done |
| ItemGrid | `apps/web/src/components/inventory/ItemGrid.tsx` | Done |
| ItemSlot | `apps/web/src/components/inventory/ItemSlot.tsx` | Done |

### Inventory Types (Complete)
```typescript
type InventoryMode = "narrative" | "itemized";
type EquipmentSlot = "mainHand" | "offHand" | "head" | "body" | "hands" | "feet" | "accessory1" | "accessory2";

interface CharacterInventory {
  mode: InventoryMode;
  narrative?: { weapons: string; armor: string; gear: string };
  items: Item[];
  equipped: EquipmentLoadout;
  gold: number;
  maxSlots: number;
  weight?: WeightTracker;
}
```

---

## Sub-Phases

### Sub-Phase 1: InventoryPanel Container (2 days)

**Goal**: Main inventory panel that composes existing components

**Tasks**:
- [ ] Create `apps/web/src/components/inventory/InventoryPanel.tsx`
  - Tabbed interface: "Items" | "Equipment" | "Party"
  - Items tab: ItemGrid with filtering (all, weapons, armor, consumables, misc)
  - Equipment tab: EquipmentSlotGrid (8-slot paperdoll)
  - Party tab: Party inventory (shared gold + party items) via `transfer_item`
  - Gold display at top
  - Weight/slot counter if weight system enabled
  - Search/filter bar for items
- [ ] Create `apps/web/src/components/inventory/InventoryFilterBar.tsx`
  - Category filter chips: All, Weapons, Armor, Consumables, Quest, Misc
  - Sort options: Name, Rarity, Value
  - Compact toggle (grid vs list view)
- [ ] Wire into SoloView:
  - Add inventory button to status rail
  - Opens InventoryPanel as a sliding drawer or modal
  - Keyboard shortcut: `I` key to toggle
- [ ] Wire into GMView:
  - Inventory panel accessible per character
  - GM can view/manage any character's inventory

**Files**:
- `apps/web/src/components/inventory/InventoryPanel.tsx` (new)
- `apps/web/src/components/inventory/InventoryFilterBar.tsx` (new)
- `apps/web/src/components/views/SoloView.tsx` (extend)
- `apps/web/src/components/views/GMView.tsx` (extend)

**Verification**:
```bash
pnpm build
```

---

### Sub-Phase 2: Drag-and-Drop (3 days)

**Goal**: Drag items between inventory slots and equipment slots

**Tasks**:
- [ ] Add drag-and-drop library (recommend `@dnd-kit/core` for accessibility + touch support)
  - Add to `apps/web/package.json`
- [ ] Create `apps/web/src/components/inventory/DraggableItem.tsx`
  - Wraps ItemCard with drag handle
  - Visual feedback during drag (ghost image, slot highlighting)
  - Drop zones: inventory grid slots, equipment slots, trash/drop area
- [ ] Create `apps/web/src/components/inventory/DroppableSlot.tsx`
  - Accepts dragged items
  - Visual highlight when valid drop target
  - Reject incompatible items (e.g., armor in weapon slot)
- [ ] Wire drag-drop actions to tools:
  - Inventory → Equipment slot: call `equip_item`
  - Equipment slot → Inventory: call `unequip_item`
  - Inventory → Trash zone: call `remove_item` (with confirmation interrupt)
  - Inventory → Party slot: call `transfer_item`
- [ ] Handle slot compatibility:
  ```typescript
  const SLOT_ACCEPTS: Record<EquipmentSlot, string[]> = {
    mainHand: ["weapon", "shield"],
    offHand: ["weapon", "shield"],
    head: ["helmet", "hat", "circlet"],
    body: ["armor", "robe", "tunic"],
    hands: ["gloves", "gauntlets"],
    feet: ["boots", "shoes"],
    accessory1: ["ring", "amulet", "bracelet"],
    accessory2: ["ring", "amulet", "bracelet"],
  };
  ```

**Files**:
- `apps/web/package.json` (add @dnd-kit/core)
- `apps/web/src/components/inventory/DraggableItem.tsx` (new)
- `apps/web/src/components/inventory/DroppableSlot.tsx` (new)
- `apps/web/src/components/inventory/EquipmentSlotGrid.tsx` (extend for drop zones)
- `apps/web/src/components/inventory/ItemGrid.tsx` (extend for drag sources)

**Verification**:
```bash
pnpm build
# Manual test: drag items between slots
```

---

### Sub-Phase 3: ItemTooltip + Use/Context Menu (2 days)

**Goal**: Hover tooltips and right-click context menus for items

**Tasks**:
- [ ] Create `apps/web/src/components/inventory/ItemTooltip.tsx`
  - PixelWindow-styled tooltip
  - Shows: name, rarity badge, description, stats, value, weight
  - Equipment comparison (if currently equipped item in that slot)
  - Consumable: shows use effect
  - Positioned relative to cursor (don't overflow viewport)
- [ ] Create `apps/web/src/components/inventory/ItemContextMenu.tsx`
  - Right-click / long-press menu
  - Options based on item type:
    - Equippable: "Equip" / "Unequip"
    - Consumable: "Use"
    - Any: "Drop", "Examine"
    - Transferable: "Give to..." (party member submenu)
  - Each action calls the appropriate backend tool
- [ ] Wire tooltip to ItemCard hover
- [ ] Wire context menu to ItemCard right-click

**Files**:
- `apps/web/src/components/inventory/ItemTooltip.tsx` (new)
- `apps/web/src/components/inventory/ItemContextMenu.tsx` (new)
- `apps/web/src/components/inventory/ItemCard.tsx` (extend)

**Verification**:
```bash
pnpm build
```

---

### Sub-Phase 4: Real-Time Event Subscriptions + Tests (3 days)

**Goal**: Inventory UI updates live when items change, comprehensive testing

**Tasks**:
- [ ] Create `apps/web/src/hooks/use-inventory-events.ts`
  - Subscribe to inventory EventBus channel for session
  - Listen for: ITEM_ADDED, ITEM_REMOVED, ITEM_EQUIPPED, ITEM_UNEQUIPPED, ITEM_USED, ITEM_TRANSFERRED, GOLD_CHANGED
  - On event → refresh inventory state from session
  - Animate changes:
    - New item: flash green
    - Removed item: fade out
    - Gold change: counter animation
- [ ] Wire into InventoryPanel
- [ ] Create Storybook stories:
  - InventoryPanel with various item sets
  - EquipmentSlotGrid with equipped items
  - ItemTooltip variants (weapon, armor, consumable, quest item)
  - Drag-and-drop demo
- [ ] Unit tests:
  - Drag-drop slot compatibility logic
  - Filter/sort functionality
  - Tooltip content rendering
- [ ] Integration test:
  - Agent adds item via tool → UI updates in real-time
  - Equip via drag-drop → backend state updated → UI reflects

**Files**:
- `apps/web/src/hooks/use-inventory-events.ts` (new)
- `stories/Game/InventoryPanel.stories.tsx` (new)
- `stories/Game/ItemTooltip.stories.tsx` (new)
- `apps/web/src/components/inventory/__tests__/InventoryPanel.test.tsx` (new)

**Verification**:
```bash
pnpm test
pnpm build
pnpm storybook  # Verify stories
```

---

## Deliverables

### Code
- [ ] InventoryPanel with tabs (Items, Equipment, Party)
- [ ] Drag-and-drop between inventory and equipment
- [ ] ItemTooltip with stats comparison
- [ ] ItemContextMenu with use/equip/drop
- [ ] Real-time event subscriptions
- [ ] Storybook stories
- [ ] Tests passing

### Documentation
- [ ] Inventory UI usage in CLAUDE.md

---

## Handoff Checklist

Before marking Phase 6 complete:

- [ ] All sub-phases complete
- [ ] Tests passing (`pnpm test`)
- [ ] Build succeeds (`pnpm build`)
- [ ] Drag-drop works (inventory ↔ equipment)
- [ ] Tooltips show on hover
- [ ] Context menu works on right-click
- [ ] Real-time updates when agent modifies inventory
- [ ] Storybook stories render correctly
- [ ] Keyboard shortcut `I` opens inventory in SoloView

---

## Reference

**Existing Code**:
- `packages/tools/src/inventory/` — 9 complete inventory tools
- `packages/tools/src/events/channels.ts` — Inventory event types
- `apps/web/src/components/inventory/` — Existing partial components
- `packages/types/src/game/inventory.ts` — Full type definitions

**Key Insight**: Backend is 100% complete, UI components are 40% built. This phase assembles existing pieces and adds interaction (drag-drop, tooltips, events).
