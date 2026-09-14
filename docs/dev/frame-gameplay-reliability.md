# Frame gameplay reliability

The frame executor projects persisted session state after all tools finish.
Active combat takes precedence over dialogue, shop, and rest artifacts from
that turn, regardless of their order. Combat enemies and action affordances
therefore remain visible and targetable. A denied mid-combat rest produces
no rest band; a successful rest followed by combat also ends on combat.

Without active combat, successful scene artifacts are applied in tool order.
The last dialogue, shop, or rest replaces earlier bands. Successful combat
start/end boundaries clear older noncombat bands. `end_combat` produces an
exploration frame when no later scene opener succeeds. Reload also refuses
to restore a stored combat scene or its action chips if combat ended through
another transport; narration and history still describe the completed beat.

Shop rows use `BrowseShopOutput.items[].itemId` as their frame `id`. The
selected row's stable ID travels in the next player intent, for example
`Buy (item: Rope [hemp-rope])`, and the GM passes it to `buy_item.itemId`.
Inventories retain it as `templateId`; a display row index is never identity.

## Verification

`executor.test.ts` uses the real AI SDK dispatch, shared tools and gates,
SQLite session/world storage, and frame projection. Only the model and
external services are replaced. Coverage includes a shop browse/purchase
round trip, both tool orders for combat with each noncombat band, last-scene
ordering, completed combat followed by each scene type, and combat ended
outside the frame executor. Existing frame page tests verify the selected
shop ID enters the submitted intent.

```bash
pnpm --filter @mythxengine/web test src/server/frames/__tests__ src/components/frame/__tests__ 'src/app/(frontend)/frame/[sessionId]/__tests__'
```

The active tool set is selected at the beginning of each turn. An
exploration turn can start combat, while ending combat requires a turn that
began in combat; opening a noncombat scene after ending a fight likewise
uses the following turn. Dynamic tool availability within a turn is separate
from frame precedence and is not changed here.
