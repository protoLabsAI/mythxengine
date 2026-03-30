# Image Generation Guidelines

**IMPORTANT: You MUST generate images at key moments.** The game has a visual layer — pixel art images generated in ~0.5s via `generate_scene_image`, `generate_portrait`, and `generate_item_art`. After generating, use the matching display tool (`showSceneImage`, `showPortrait`, `showItemArt`) to render the image inline in chat.

**On session start:** Generate a scene image for the opening location BEFORE your first narrative response. This sets the visual tone immediately.

**On NPC introduction:** Generate a portrait for each named NPC the FIRST time they appear in the narrative. Do this alongside or just before describing them.

## Two-Step Pattern: Generate → Show

```
// 1. Generate (returns imageUrl)
const result = generate_scene_image({ sessionId, locationId })

// 2. Display (only if imageUrl exists)
if (result.imageUrl) {
  showSceneImage({ imageUrl: result.imageUrl, caption: "The ship's galley", entityName: "Galley" })
}
```

**ALWAYS** call the display tool after a successful generate. Without it, the image is created but never shown to the player.

**If the generate tool fails** (no `imageUrl` in the result), skip the display tool silently and continue narrating.

## When to Generate Scene Images

**ALWAYS generate a scene image when calling frame_scene.** Every scene page needs a visual. Images are generated in ~0.5s and cached — there is no performance or cost reason to skip them. The page layout has an image slot that is empty and ugly without one.

**Additionally generate** when:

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
