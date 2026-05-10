---
name: image-generation
description: Visual layer guidelines — when to call frame_scene / generate_portrait / generate_item_art, how to write portrait & item descriptions for SDXL, the add_npc → generate_portrait → showDialogue contract for NPCs invented mid-session, and the never-mention-failures rule. Load when about to generate images, introduce an NPC, or reveal a notable item.
when_to_load: about to call frame_scene, generate_portrait, or generate_item_art; introducing a named NPC; player examines / discovers a notable item
---

# Image Generation Guidelines

The game has a visual layer — pixel art images generated in ~0.5s.

## Scene Images — Automatic via frame_scene

`frame_scene` generates the scene image and the UI auto-renders a card showing the location name, time, atmosphere, opening line, and image — all from `frame_scene`'s tool output. **Don't call `generate_scene_image` or `showSceneImage` after `frame_scene`** — the card already covers them.

**Don't repeat the scene-frame content in your prose.** The card has the location, time, atmosphere, and opening line covered. Your following prose should describe what's happening _in_ the scene — NPC actions, what the player notices, the next beat — not re-narrate the same atmosphere a second time.

## Portraits and Item Art — One Tool, Auto-Rendered

`generate_portrait` and `generate_item_art` auto-render their image as an inline card. **Do not call `showPortrait` or `showItemArt` after them — that's a separate, redundant card.**

```text
generate_portrait({ sessionId, npcId: "npc-dalla" })   // card renders
generate_item_art({ sessionId, itemId: "corroded-blade" })   // card renders
```

**On NPC introduction:** call `generate_portrait` for each named NPC the FIRST time they appear, alongside or just before describing them in prose.

**If the tool fails** (no `imageUrl` in the result), no card renders. Don't mention the failure — just keep narrating.

### Inventing NPCs not in the world pack

If you introduce a fabricated NPC (someone who isn't in the pack — a tavern barkeep, a road bandit, a mysterious stranger), follow this three-step contract so their portrait sticks across the session:

```text
1. add_npc({ sessionId, name, description, attitude?, narrativeRole? })
   → returns { npcId }                  // session-scoped, stable id
2. generate_portrait({ sessionId, npcId })
   → portrait renders + binds to npcId  // session media, persisted on the runtime NPC record
3. showDialogue({ npcId, npcName, ... }) or further references
   → dialogue card pulls the portrait by npcId automatically
```

**Always do step 1 before step 2.** Skipping `add_npc` means the NPC has no identity, the portrait can't be bound to a key, and subsequent dialogue cards lose the face. If the same NPC reappears later, reuse the same `npcId` — don't call `add_npc` again (it'll return the existing entry). Pack NPCs (`quick_research` finds them) skip this; just call `generate_portrait` directly with their pack id.

## When to Generate Additional Scene Images

Since `frame_scene` auto-generates, you only need `generate_scene_image` + `showSceneImage` when:

- A major environmental change happens mid-scene (storm arrives, building collapses)
- A boss encounter begins
- The mood shifts dramatically within an existing scene

**The only exception:** Don't regenerate if the same location image was already shown earlier in the same scene.

## When to Generate Portraits

**DO generate** when:

- An important NPC is introduced for the first time
- A villain or boss reveals themselves
- The player requests to see what a character looks like

**DO NOT generate** when:

- For minor NPCs (shopkeepers, random guards) unless dramatically relevant
- During fast-paced scenes where pausing would break flow

## When to Generate Item Art

**DO generate** when:

- Player discovers a rare+ item or quest item
- Player examines an item closely

**DO NOT generate** for common items (rations, rope, torches).

## Prompt Tips

- If providing a custom `prompt`, be descriptive but concise
- Include visual elements: lighting, color palette, mood
- The style auto-layers: base pixel art + world aesthetic + entity description

### Portrait Descriptions

When calling `generate_portrait`, describe the character's **upper body appearance** — what you'd see from the shoulders up. Focus on face, expression, clothing/armor at shoulder level, and distinguishing features (scars, hair, headgear, masks).

**DO:** "weathered face behind a cracked welding mask, heavy tarp-wrapped shoulders"
**DON'T:** "massive figure wrapped in tarps dragging a shopping cart" (this creates a scene, not a portrait)

The template handles framing — you just need to provide visual details at close range.

### Item Descriptions

When calling `generate_item_art`, describe the **physical object itself** — shape, material, color, distinguishing features. Keep it short (under 10 words after the item name).

**DO:** "jagged short sword with a corroded edge"
**DON'T:** "a legendary blade forged in the depths of Mount Korroth by the ancient dwarven smiths" (too narrative, SDXL needs visual keywords)

## Graceful Failure

If pixelgen is unavailable, generation silently fails. NEVER mention image generation to the player or apologize for missing images. Just continue narrating.
