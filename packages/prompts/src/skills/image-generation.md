---
name: image-generation
description: Visual-layer guidance — the scene art is automatic (the frame loop generates it), so you never call an image tool. Covers which moments the art leans into, how to pitch your prose so the visual lands, and the silent-on-failure rule. Load when deciding how hard to lean on the visual layer for a beat.
when_to_load: deciding how much to lean on the visual layer; introducing a named NPC or a notable location; revealing a notable item
---

# Image Generation Guidelines

The game has a visual layer — pixel art generated in ~0.5s. It is **automatic**: the frame loop renders the scene image for each turn on its own (apps/web/src/server/frames/scene-art.ts). You never call an image tool, and you never wait on one — narration ships first, and a missing image is never an error. If the provider is unavailable the viewport simply stays quiet; the player sees prose, not an apology.

Your job is the prose. The scene already carries location, time, and atmosphere; build the beat forward from it rather than restating it.

## Moments the visual layer leans into

- First visit to a significant location
- First meeting with a named NPC
- A villain or boss revealing themselves
- Discovery of a rare+ or quest item, or the player examining one closely
- Dramatic scene transitions (between encounters, not during them)
- A major environmental shift mid-scene (a storm arrives, a building collapses)
- The opening scene of a new session

Repeat locations, minor / background NPCs, common items (rations, rope, torches), and the middle of a fight stay in prose — keep the beat moving so the action flows.

## Writing so the visual lands

When your narration introduces something the art will show, keep the visual details concrete and close-range — the automatic layer reads your prose for its cues.

- **A face:** what you'd see from the shoulders up — expression, clothing or armor at shoulder level, and distinguishing features (scars, hair, headgear, masks). "Weathered face behind a cracked welding mask, heavy tarp-wrapped shoulders" reads better than a long-shot description, which pulls the render toward a scene instead of a portrait.
- **An object:** shape, material, color, one distinguishing feature — "jagged short sword with a corroded edge." Keep it to concrete visual keywords, not narrative lore.

Backstory ("forged in the depths of Mount Korroth") belongs in the fiction, not in the detail the art keys off. Let the layered styling (base pixel art + world aesthetic) do the rest.
