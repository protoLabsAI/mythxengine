# Image Generation Guidelines

The game has a visual layer — pixel art images generated in ~0.5s.

## Scene Images — Automatic via frame_scene

**Scene images are auto-generated when you call `frame_scene`.** You do NOT need to call `generate_scene_image` separately — `frame_scene` handles it internally and returns an `imageUrl` in its output. The UI renders this automatically.

**You do NOT need to call `showSceneImage` after `frame_scene`.** The image is already embedded in the scene page.

## Portraits and Item Art — Manual

For NPC portraits and item art, use the two-step pattern:

```
// NPC portrait
const result = generate_portrait({ sessionId, entityId: "npc-dalla" })
if (result.imageUrl) {
  showPortrait({ imageUrl: result.imageUrl, entityName: "Dalla", caption: "Gate-Warden" })
}

// Item art
const result = generate_item_art({ sessionId, itemName: "Corroded Blade" })
if (result.imageUrl) {
  showItemArt({ imageUrl: result.imageUrl, entityName: "Corroded Blade" })
}
```

**On NPC introduction:** Generate a portrait for each named NPC the FIRST time they appear. Do this alongside or just before describing them.

**If the generate tool fails** (no `imageUrl` in the result), skip the display tool silently and continue narrating.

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
