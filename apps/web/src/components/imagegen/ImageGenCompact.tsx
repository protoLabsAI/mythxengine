"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelSlider } from "@/components/ui/pixel-slider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import type {
  ImageGenProgress,
  ImageGenResult,
  ImageGenError,
  ImageGenOptions,
} from "@/hooks/useImageGen";

export interface ImageGenCompactProps {
  progress: ImageGenProgress;
  result: ImageGenResult | null;
  error: ImageGenError | null;
  isGenerating: boolean;
  isConnected: boolean;
  connectionState: "connecting" | "connected" | "disconnected" | "error";
  onGenerate: (options: ImageGenOptions) => void;
  onCancel: () => void;
  onReset: () => void;
  className?: string;
}

/** Style presets — aligned with pixelgen lab */
const STYLE_PRESETS: Record<string, string> = {
  "16-bit RPG": "16-bit pixel art, retro RPG style, vibrant colors",
  "8-bit NES": "8-bit pixel art, NES retro style, limited palette, nostalgic",
  "32-bit PS1": "32-bit pixel art, PlayStation 1 era, low-poly aesthetic, detailed",
  "Game Boy": "pixel art, Game Boy green monochrome, 4-shade palette, retro handheld",
  Isometric: "isometric pixel art, detailed tileset style, clean edges, game asset",
  None: "",
};

/** Resolution presets — aligned with pixelgen lab */
const RESOLUTION_PRESETS: Record<string, { width: number; height: number }> = {
  "Scene (1024x768)": { width: 1024, height: 768 },
  "Portrait (768x768)": { width: 768, height: 768 },
  "Icon (512x512)": { width: 512, height: 512 },
  "Wide (1024x576)": { width: 1024, height: 576 },
  "Square (1024x1024)": { width: 1024, height: 1024 },
};

const DEFAULT_NEGATIVE_PROMPT =
  "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality";

/** Example prompts compiled from the SDXL-optimized templates — for testing each image type */
const EXAMPLE_PROMPTS: Array<{
  label: string;
  type: "portrait" | "scene" | "item";
  prompt: string;
  negative: string;
  resolution: string;
}> = [
  {
    label: "Portrait: Scrap Hauler",
    type: "portrait",
    prompt:
      "16-bit pixel art, retro RPG style, post-apocalyptic ruins, muted earth tones, character portrait, The Scrap Hauler, massive figure wrapped in stitched-together tarps and rubber sheeting with a cracked welding mask, bust shot, head and shoulders, detailed face, expressive eyes, dramatic directional lighting, gritty, desperate, survival, sharp pixels, clean edges",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, multiple characters, full body, background clutter, busy background",
    resolution: "Portrait (768x768)",
  },
  {
    label: "Portrait: Elven Ranger",
    type: "portrait",
    prompt:
      "16-bit pixel art, retro RPG style, character portrait, Lyra Moonwhisper, pale-eyed elven ranger with silver-white hair and leaf-patterned armor, bust shot, head and shoulders, detailed face, expressive eyes, dramatic directional lighting, mystical, ancient forest, sharp pixels, clean edges",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, multiple characters, full body, background clutter, busy background",
    resolution: "Portrait (768x768)",
  },
  {
    label: "Scene: Ruined Street",
    type: "scene",
    prompt:
      "16-bit pixel art, retro RPG style, post-apocalyptic ruins, muted earth tones, wide establishing shot, Greer Street, narrow street choked with debris between leaning buildings, fog clinging to the ground, desolate atmosphere, cracked asphalt, dead cars, collapsed storefronts, environmental depth, atmospheric perspective, gritty, desperate, survival, detailed environment, sharp pixels",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, close-up, character focus, text overlay, UI elements",
    resolution: "Scene (1024x768)",
  },
  {
    label: "Scene: Fantasy Tavern",
    type: "scene",
    prompt:
      "16-bit pixel art, retro RPG style, wide establishing shot, The Gilded Flagon, warm candlelit interior of a medieval tavern with wooden beams and a roaring hearth, cozy atmosphere, ale barrels, hanging lanterns, stone fireplace, environmental depth, atmospheric perspective, warm, inviting, detailed environment, sharp pixels",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, close-up, character focus, text overlay, UI elements",
    resolution: "Scene (1024x768)",
  },
  {
    label: "Item: Crystal Core",
    type: "item",
    prompt:
      "16-bit pixel art, retro RPG style, single object, Crystal Signal Core, blue-white crystalline orb with faint glow, dark background, blue magical aura, sharp pixels, clean edges",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, character, hand holding, busy background, cropped, frame, border, UI, inventory, grid, slot, sprite sheet, multiple items, multiple objects, variations, concept sheet, tiled, repeating pattern, shelf, wall, room, scene",
    resolution: "Portrait (768x768)",
  },
  {
    label: "Item: Rusty Blade",
    type: "item",
    prompt:
      "16-bit pixel art, retro RPG style, single object, Rusty Scavenger's Blade, jagged short sword with a corroded edge and wrapped leather grip, dark background, sharp pixels, clean edges",
    negative:
      "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, character, hand holding, busy background, cropped, frame, border, UI, inventory, grid, slot, sprite sheet, multiple items, multiple objects, variations, concept sheet, tiled, repeating pattern, shelf, wall, room, scene",
    resolution: "Portrait (768x768)",
  },
];

const PHASE_LABELS: Record<ImageGenProgress["phase"], string> = {
  idle: "Ready",
  queued: "Queued",
  loading: "Loading Model",
  generating: "Generating",
  refining: "Refining",
  uploading: "Uploading",
  complete: "Done",
  error: "Error",
};

export function ImageGenCompact({
  progress,
  result,
  error,
  isGenerating,
  isConnected,
  connectionState,
  onGenerate,
  onCancel,
  onReset,
  className,
}: ImageGenCompactProps) {
  const [prompt, setPrompt] = React.useState("");
  const [negativePrompt, setNegativePrompt] = React.useState(DEFAULT_NEGATIVE_PROMPT);
  const [stylePreset, setStylePreset] = React.useState("16-bit RPG");
  const [resolution, setResolution] = React.useState("Scene (1024x768)");
  const [seed, setSeed] = React.useState<number | undefined>(undefined);
  const [randomizeSeed, setRandomizeSeed] = React.useState(true);
  const [pixelCleanup, setPixelCleanup] = React.useState(true);
  const [reducePalette, setReducePalette] = React.useState(true);
  const [maxColors, setMaxColors] = React.useState(64);
  const [upscale, setUpscale] = React.useState(4);
  const [showSettings, setShowSettings] = React.useState(false);
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [advSteps, setAdvSteps] = React.useState(4);
  const [advCfg, setAdvCfg] = React.useState(1.5);

  const handleGenerate = () => {
    const stylePrefixText = STYLE_PRESETS[stylePreset] || "";
    const fullPrompt = stylePrefixText ? `${stylePrefixText}, ${prompt}` : prompt;
    const res = RESOLUTION_PRESETS[resolution] || RESOLUTION_PRESETS["Scene (1024x768)"];
    const genSeed = randomizeSeed ? Math.floor(Math.random() * 2147483647) : seed;

    if (randomizeSeed) {
      setSeed(genSeed);
    }

    onGenerate({
      prompt: fullPrompt,
      negativePrompt: negativePrompt || DEFAULT_NEGATIVE_PROMPT,
      width: res.width,
      height: res.height,
      steps: advSteps,
      cfgScale: advCfg,
      seed: genSeed,
      quality: "lightning",
      pixelCleanup,
      reducePalette,
      maxColors,
      pixelUpscale: upscale,
    });
  };

  const isActive =
    progress.phase !== "idle" && progress.phase !== "complete" && progress.phase !== "error";

  return (
    <div className={cn("h-full flex flex-col", className)}>
      {/* ═══ IMAGE PREVIEW ═══ */}
      <div className="relative h-[40vh] flex-shrink-0 overflow-hidden">
        {(isActive || progress.phase === "complete") && (
          <div className="absolute top-0 left-0 right-0 z-10 px-3 py-1 bg-[var(--background)]/90">
            <div className="flex items-center justify-between mb-0.5">
              <span
                className={typo.label}
                style={{
                  color:
                    progress.phase === "complete"
                      ? "var(--success)"
                      : progress.phase === "error"
                        ? "var(--error)"
                        : "var(--primary)",
                }}
              >
                {PHASE_LABELS[progress.phase]}
              </span>
              <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
                {progress.step}/{progress.totalSteps}
              </span>
            </div>
            <div className="h-1.5 bg-[var(--surface)] border border-[var(--foreground-muted)]/20">
              <div
                className="h-full bg-[var(--primary)] transition-[width] duration-100 [transition-timing-function:steps(20,end)]"
                style={{ width: `${progress.progress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="absolute top-0 left-0 right-0 z-10 px-3 py-1.5 bg-[var(--error)]/90">
            <p className={cn(typo.label, "text-white")}>{error.error}</p>
          </div>
        )}

        <div className="h-full flex items-center justify-center p-2">
          {result ? (
            <div className="relative h-full flex items-center justify-center">
              <img
                src={result.imageUrl}
                alt="Generated"
                className="h-full w-auto object-contain border-2 border-[var(--foreground-muted)]/30"
                style={{ imageRendering: "auto" }}
              />
              <div className="absolute bottom-0 left-0 right-0 bg-[var(--background)]/80 px-2 py-0.5 flex gap-3">
                <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
                  {result.width}x{result.height}
                </span>
                <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
                  {(result.generationTimeMs / 1000).toFixed(1)}s
                </span>
                <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
                  Seed: {result.seed}
                </span>
              </div>
            </div>
          ) : isGenerating ? (
            <div className="flex flex-col items-center gap-2 text-[var(--foreground-muted)]">
              <div className="w-12 h-12 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
              <span className={cn(typo.label, "animate-pixel-pulse")}>Generating...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-[var(--foreground-muted)]">
              <div className="text-4xl opacity-30">🖼</div>
              <span className={typo.label}>Enter a prompt below</span>
            </div>
          )}
        </div>
      </div>

      {/* ═══ CONTROLS ═══ */}
      <div
        className="flex-1 min-h-0 border-t-2 border-[var(--primary)] overflow-hidden flex flex-col"
        style={{ background: "var(--surface)" }}
      >
        {/* Connection status */}
        <div className="flex-shrink-0 px-3 pt-2 flex items-center justify-end gap-1">
          <div
            className={cn("w-1.5 h-1.5", isConnected ? "bg-[var(--success)]" : "bg-[var(--error)]")}
          />
          <span className={cn(typo.label, "text-[var(--foreground-muted)]/60")}>
            {connectionState}
          </span>
        </div>
        <ScrollArea variant="pixel" className="flex-1 min-h-0">
          <div className="p-3 space-y-3">
            {/* Example prompts */}
            <div className="space-y-0.5">
              <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>Examples</label>
              <div className="flex flex-wrap gap-1">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setPrompt(ex.prompt);
                      setNegativePrompt(ex.negative);
                      setResolution(ex.resolution);
                    }}
                    className={cn(
                      "px-2 py-0.5 border border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]",
                      "hover:border-[var(--accent)]/50 hover:text-[var(--accent)]",
                      typo.secondary
                    )}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Prompt */}
            <div className="space-y-0.5">
              <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>Prompt</label>
              <Textarea
                variant="pixel"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="a spaceship flying in space"
                rows={3}
                className="text-xs"
              />
            </div>

            {/* Style + Quality + Resolution row */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-0.5">
                <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                  Style Preset
                </label>
                <Select
                  variant="pixel"
                  value={stylePreset}
                  onChange={(e) => setStylePreset(e.target.value)}
                  className="text-[10px] h-7"
                >
                  {Object.keys(STYLE_PRESETS).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-0.5">
                <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>Quality</label>
                <Select variant="pixel" value="lightning" disabled className="text-[10px] h-7">
                  <option value="lightning">Lightning (4 steps)</option>
                </Select>
              </div>
              <div className="space-y-0.5">
                <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                  Resolution
                </label>
                <Select
                  variant="pixel"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="text-[10px] h-7"
                >
                  {Object.keys(RESOLUTION_PRESETS).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Settings (collapsible) */}
            <div className="border-t border-[var(--foreground-muted)]/10">
              <button
                type="button"
                onClick={() => setShowSettings(!showSettings)}
                className={cn(
                  typo.label,
                  "w-full flex items-center gap-1 py-2 text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)] transition-none"
                )}
              >
                {showSettings ? "▼" : "▶"} Settings
              </button>
              {showSettings && (
                <div className="space-y-3 pb-2">
                  {/* Seed row */}
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 space-y-0.5">
                      <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                        Seed
                      </label>
                      <input
                        type="number"
                        value={seed ?? ""}
                        onChange={(e) => {
                          setSeed(e.target.value ? Number(e.target.value) : undefined);
                          if (e.target.value) setRandomizeSeed(false);
                        }}
                        placeholder="Random"
                        disabled={randomizeSeed}
                        className="w-full h-7 px-2 text-[10px] bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-[var(--foreground)] placeholder:text-[var(--foreground-muted)] disabled:opacity-50"
                      />
                    </div>
                    <label className="flex items-center gap-1.5 h-7 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={randomizeSeed}
                        onChange={(e) => setRandomizeSeed(e.target.checked)}
                        className="w-3 h-3 accent-[var(--primary)]"
                      />
                      <span className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                        Randomize
                      </span>
                    </label>
                  </div>

                  {/* Negative prompt */}
                  <div className="space-y-0.5">
                    <label className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                      Negative Prompt (leave empty for default)
                    </label>
                    <Textarea
                      variant="pixel"
                      value={negativePrompt}
                      onChange={(e) => setNegativePrompt(e.target.value)}
                      placeholder={DEFAULT_NEGATIVE_PROMPT}
                      rows={2}
                      className="text-[10px]"
                    />
                  </div>

                  {/* Pixel Cleanup */}
                  <div className="space-y-2">
                    <span className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                      Pixel Cleanup
                    </span>

                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pixelCleanup}
                        onChange={(e) => setPixelCleanup(e.target.checked)}
                        className="w-3 h-3 accent-[var(--primary)]"
                      />
                      <span className={cn(typo.secondary, "text-[var(--foreground)]")}>
                        Enable pixel cleanup
                      </span>
                    </label>

                    {pixelCleanup && (
                      <div className="space-y-2 pl-5">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={reducePalette}
                            onChange={(e) => setReducePalette(e.target.checked)}
                            className="w-3 h-3 accent-[var(--primary)]"
                          />
                          <span className={cn(typo.secondary, "text-[var(--foreground)]")}>
                            Reduce palette (elbow method)
                          </span>
                        </label>

                        {reducePalette && (
                          <PixelSlider
                            label="Max colors to evaluate"
                            value={maxColors}
                            min={4}
                            max={128}
                            step={4}
                            onChange={setMaxColors}
                            showValue
                            pixelFont
                          />
                        )}

                        <PixelSlider
                          label="Upscale factor (nearest neighbor)"
                          value={upscale}
                          min={1}
                          max={8}
                          step={1}
                          onChange={setUpscale}
                          showValue
                          pixelFont
                        />
                      </div>
                    )}
                  </div>

                  {/* Advanced overrides */}
                  <div className="border-t border-[var(--foreground-muted)]/10 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvanced(!showAdvanced)}
                      className={cn(
                        typo.label,
                        "text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)] transition-none"
                      )}
                    >
                      {showAdvanced ? "▼" : "▶"} Advanced Overrides
                    </button>
                    {showAdvanced && (
                      <div className="grid grid-cols-2 gap-3 mt-2">
                        <PixelSlider
                          label="Steps"
                          value={advSteps}
                          min={1}
                          max={50}
                          step={1}
                          onChange={setAdvSteps}
                          showValue
                          pixelFont
                        />
                        <PixelSlider
                          label="CFG Scale"
                          value={advCfg}
                          min={1}
                          max={20}
                          step={0.5}
                          onChange={setAdvCfg}
                          showValue
                          pixelFont
                          formatValue={(v) => v.toFixed(1)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </ScrollArea>

        {/* Action bar */}
        <div className="flex-shrink-0 p-2 border-t border-[var(--foreground-muted)]/10 flex gap-2 items-center">
          <div className="flex-1" />

          {(result || error) && !isGenerating && (
            <Button
              variant="secondary"
              pixelFont
              size="sm"
              onClick={onReset}
              className="h-7 text-[8px]"
            >
              Clear
            </Button>
          )}
          {isGenerating ? (
            <Button variant="secondary" pixelFont size="sm" onClick={onCancel} className="h-7">
              Stop
            </Button>
          ) : (
            <Button
              variant="pixel"
              pixelFont
              size="sm"
              onClick={handleGenerate}
              disabled={!isConnected || !prompt.trim()}
              className="h-7 px-6"
            >
              Generate
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default ImageGenCompact;
