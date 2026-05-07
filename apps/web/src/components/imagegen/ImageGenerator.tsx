"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { PixelTabs, PixelTabPanel } from "@/components/ui/pixel-tabs";
import { PixelSlider } from "@/components/ui/pixel-slider";
import { PixelCheckbox } from "@/components/ui/pixel-checkbox";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SettingsRow } from "@/components/settings/SettingsRow";
import type {
  ImageGenProgress,
  ImageGenResult,
  ImageGenError,
  ImageGenOptions,
  EntityContext,
} from "@/hooks/useImageGen";

// -----------------------------------------------------------------------------
// Constants (extracted from ImageGenTest for reuse)
// -----------------------------------------------------------------------------

export const DIMENSIONS = [512, 768, 1024] as const;
export const QUALITY_OPTIONS = ["lightning", "fast", "standard", "highest"] as const;

/** Preset configurations - auto-applied when quality changes */
export const QUALITY_PRESETS = {
  lightning: { steps: 4, cfgScale: 1.5 },
  fast: { steps: 25, cfgScale: 7.5 },
  standard: { steps: 30, cfgScale: 7.5 },
  highest: { steps: 40, cfgScale: 7.5 },
} as const;

/** Available style LoRAs */
export const STYLE_LORAS = [
  { id: "none", label: "None", name: null, weight: 0 },
  { id: "characters", label: "Characters (Pixel Art)", name: "pixel-art-xl", weight: 0.9 },
  {
    id: "landscapes",
    label: "Landscapes (16-bit)",
    name: "16bit-pixel-backgrounds-v2",
    weight: 0.9,
  },
] as const;

export const PHASE_LABELS: Record<ImageGenProgress["phase"], string> = {
  idle: "READY",
  queued: "QUEUED",
  loading: "LOADING MODEL",
  generating: "GENERATING",
  refining: "REFINING",
  uploading: "UPLOADING",
  complete: "COMPLETE",
  error: "ERROR",
};

export const PHASE_COLORS: Record<ImageGenProgress["phase"], string> = {
  idle: "var(--foreground-muted)",
  queued: "var(--warning)",
  loading: "var(--primary)",
  generating: "var(--primary)",
  refining: "var(--accent)",
  uploading: "var(--primary)",
  complete: "var(--success)",
  error: "var(--error)",
};

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface ImageGeneratorProps {
  /** Current progress state */
  progress: ImageGenProgress;
  /** Generation result */
  result: ImageGenResult | null;
  /** Error state */
  error: ImageGenError | null;
  /** Whether currently generating */
  isGenerating: boolean;
  /** Whether connected to WebSocket */
  isConnected: boolean;
  /** Connection state for display */
  connectionState: "connecting" | "connected" | "disconnected" | "error";
  /** Callback to generate an image */
  onGenerate: (options: ImageGenOptions) => void;
  /** Callback to cancel generation */
  onCancel: () => void;
  /** Callback to reset state */
  onReset: () => void;
  /** Additional class names */
  className?: string;
  /** Pre-filled entity context (for entity-linked use) */
  entityContext?: EntityContext;
  /** Callback when image generation completes */
  onImageGenerated?: (result: ImageGenResult) => void;
}

type TabId = "generate" | "settings";

const TABS = [
  { id: "generate" as const, label: "GENERATE" },
  { id: "settings" as const, label: "SETTINGS" },
];

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

/**
 * ImageGenerator - Compact image generation component with tab-based layout
 *
 * A streamlined UI for SDXL image generation with basic controls in the Generate tab
 * and advanced settings in the Settings tab. Preview area is always visible.
 *
 * @example
 * ```tsx
 * <ImageGenerator
 *   progress={progress}
 *   result={result}
 *   error={error}
 *   isGenerating={isGenerating}
 *   isConnected={isConnected}
 *   connectionState={connectionState}
 *   onGenerate={handleGenerate}
 *   onCancel={handleCancel}
 *   onReset={handleReset}
 * />
 * ```
 */
export function ImageGenerator({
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
  entityContext: initialEntityContext,
  onImageGenerated,
}: ImageGeneratorProps) {
  const [activeTab, setActiveTab] = React.useState<TabId>("generate");

  // Generate tab state
  const [prompt, setPrompt] = React.useState(
    "A brave warrior in shining armor, fantasy art style, detailed"
  );
  const [quality, setQuality] = React.useState<"lightning">("lightning");

  // Settings tab state
  const [negativePrompt, setNegativePrompt] = React.useState("blurry, low quality, deformed");
  const [promptSuffix, setPromptSuffix] = React.useState("pixel art style, 16-bit");
  const [width, setWidth] = React.useState<512 | 768 | 1024>(512);
  const [height, setHeight] = React.useState<512 | 768 | 1024>(512);
  const [selectedStyle, setSelectedStyle] = React.useState<string>("characters");
  const [seed, setSeed] = React.useState<number | undefined>(undefined);
  const [pixelCleanup, setPixelCleanup] = React.useState(false);
  const [pixelUpscale, setPixelUpscale] = React.useState<number>(4);

  // Derived values from quality preset
  const preset = QUALITY_PRESETS[quality];
  const steps = preset.steps;
  const cfgScale = preset.cfgScale;

  // Entity context (use initial or from prop)
  const entityContext = initialEntityContext;

  // Call onImageGenerated callback when result changes
  const prevResultRef = React.useRef<ImageGenResult | null>(null);
  React.useEffect(() => {
    if (result && result !== prevResultRef.current && onImageGenerated) {
      onImageGenerated(result);
    }
    prevResultRef.current = result;
  }, [result, onImageGenerated]);

  const handleGenerate = () => {
    // Build LoRA config from selected style
    const styleConfig = STYLE_LORAS.find((s) => s.id === selectedStyle);
    const loras =
      styleConfig && styleConfig.name
        ? [{ name: styleConfig.name, weight: styleConfig.weight }]
        : undefined;

    // Build final prompt with suffix appended
    const finalPrompt = promptSuffix.trim() ? `${prompt.trim()}, ${promptSuffix.trim()}` : prompt;

    const options: ImageGenOptions = {
      prompt: finalPrompt,
      negativePrompt,
      width,
      height,
      steps,
      cfgScale,
      seed,
      quality,
      loras,
      entityContext,
      pixelCleanup,
      pixelUpscale: pixelCleanup ? pixelUpscale : undefined,
    };
    onGenerate(options);
  };

  const handleRandomSeed = () => {
    setSeed(Math.floor(Math.random() * 2147483647));
  };

  return (
    <div className={cn("flex flex-col bg-[var(--surface)]", className)}>
      {/* Header with connection status */}
      <div className="flex items-center justify-between px-3 py-2 border-b-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "w-2.5 h-2.5 border-2 border-[var(--foreground)]",
              isConnected ? "bg-[var(--success)]" : "bg-[var(--error)]"
            )}
          />
          <span className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-secondary)]">
            {connectionState.toUpperCase()}
          </span>
        </div>
        <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">
          {width}x{height}
        </span>
      </div>

      {/* Image Preview (at top) */}
      <div className="relative">
        {/* Image preview */}
        <div
          className={cn(
            "relative aspect-square bg-[var(--surface-elevated)]",
            "flex items-center justify-center overflow-hidden"
          )}
        >
          {result ? (
            <img
              src={result.imageUrl}
              alt="Generated image"
              className="w-full h-full object-contain"
              style={{ imageRendering: "auto" }}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-[var(--foreground-muted)]">
              <div className="text-[length:var(--typo-title)]">&#128444;</div>
              <span className="font-pixel text-[10px] uppercase tracking-wider">NO IMAGE</span>
            </div>
          )}

          {/* Loading overlay */}
          {isGenerating && (
            <div className="absolute inset-0 bg-[var(--background)]/80 flex items-center justify-center">
              <div className="flex flex-col items-center gap-2">
                <div className="w-6 h-6 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
                <span className="font-pixel text-[10px] uppercase tracking-wider text-[var(--primary)]">
                  GENERATING...
                </span>
              </div>
            </div>
          )}

          {/* Result metadata overlay (bottom of image) */}
          {result && !isGenerating && (
            <div className="absolute bottom-0 left-0 right-0 p-2 bg-[var(--background)]/80 flex items-center justify-between">
              <div className="flex gap-3 text-[10px]">
                <span className="font-pixel text-[var(--foreground-muted)]">
                  {result.width}x{result.height}
                </span>
                <span className="font-pixel text-[var(--foreground-muted)]">
                  SEED {result.seed}
                </span>
              </div>
              <Button variant="secondary" pixelFont size="sm" onClick={onReset}>
                RESET
              </Button>
            </div>
          )}
        </div>

        {/* Progress bar (overlaid at bottom of image area when generating) */}
        {isGenerating && (
          <div className="absolute bottom-0 left-0 right-0 p-2 bg-[var(--background)]/80">
            <div className="flex items-center justify-between mb-1">
              <span
                className="font-pixel text-[10px] uppercase tracking-wider"
                style={{ color: PHASE_COLORS[progress.phase] }}
              >
                {PHASE_LABELS[progress.phase]}
              </span>
              {progress.eta !== undefined && progress.phase === "generating" && (
                <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                  ETA: {Math.ceil(progress.eta)}s
                </span>
              )}
            </div>
            <div className="relative h-3 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/30">
              <div
                className="absolute top-0 left-0 h-full bg-[var(--primary)] transition-[width] duration-100 [transition-timing-function:steps(20,end)]"
                style={{ width: `${progress.progress}%` }}
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-pixel text-[8px] mix-blend-difference text-white">
                  {progress.step}/{progress.totalSteps}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Error display */}
        {error && !isGenerating && (
          <div className="absolute bottom-0 left-0 right-0 p-2 bg-[var(--error)]/90">
            <p className="font-pixel text-[10px] text-white uppercase text-center">{error.error}</p>
          </div>
        )}
      </div>

      {/* Tabs */}
      <PixelTabs
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as TabId)}
        pixelFont
      />

      {/* Generate Tab */}
      <PixelTabPanel id="generate" activeTab={activeTab} className="p-3 space-y-3">
        {/* Prompt */}
        <div className="space-y-1">
          <label className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-secondary)]">
            PROMPT
          </label>
          <Textarea
            variant="pixel"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the image..."
            rows={3}
            className="text-[length:var(--typo-body)]"
          />
        </div>

        {/* Quality */}
        <SettingsRow label="Quality">
          <Select
            variant="pixel"
            value={quality}
            onChange={(e) => setQuality(e.target.value as "lightning")}
            className="w-32"
          >
            {QUALITY_OPTIONS.map((q) => (
              <option key={q} value={q}>
                {q.toUpperCase()}
              </option>
            ))}
          </Select>
        </SettingsRow>

        {/* Action Row: Button + Quick Toggle */}
        <div className="flex items-center gap-3 pt-1">
          {isGenerating ? (
            <Button
              variant="pixel"
              pixelFont
              size="sm"
              className="flex-1 bg-[var(--warning)] hover:bg-[var(--warning)]/90"
              onClick={onCancel}
            >
              CANCEL
            </Button>
          ) : (
            <Button
              variant="pixel"
              pixelFont
              size="sm"
              className="flex-1"
              onClick={handleGenerate}
              disabled={!isConnected}
            >
              GENERATE
            </Button>
          )}
          <PixelCheckbox
            checked={pixelCleanup}
            onChange={setPixelCleanup}
            label="PIXEL"
            pixelFont
            size="sm"
          />
        </div>
      </PixelTabPanel>

      {/* Settings Tab */}
      <PixelTabPanel id="settings" activeTab={activeTab} className="p-3 space-y-3">
        {/* Append to Prompt */}
        <div className="space-y-1">
          <label className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-secondary)]">
            APPEND TO PROMPT
          </label>
          <Input
            variant="pixel"
            value={promptSuffix}
            onChange={(e) => setPromptSuffix(e.target.value)}
            placeholder="e.g. pixel art style, 16-bit"
            className="text-[length:var(--typo-body)]"
          />
          <p className="font-pixel text-[8px] text-[var(--foreground-muted)]">
            Added to all prompts automatically
          </p>
        </div>

        {/* Negative Prompt */}
        <div className="space-y-1">
          <label className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-secondary)]">
            NEGATIVE PROMPT
          </label>
          <Textarea
            variant="pixel"
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            placeholder="What to avoid..."
            rows={2}
            className="text-[length:var(--typo-body)]"
          />
        </div>

        {/* Dimensions */}
        <div className="grid grid-cols-2 gap-2">
          <SettingsRow label="Width" stacked>
            <Select
              variant="pixel"
              value={String(width)}
              onChange={(e) => setWidth(Number(e.target.value) as 512 | 768 | 1024)}
            >
              {DIMENSIONS.map((d) => (
                <option key={d} value={d}>
                  {d}px
                </option>
              ))}
            </Select>
          </SettingsRow>
          <SettingsRow label="Height" stacked>
            <Select
              variant="pixel"
              value={String(height)}
              onChange={(e) => setHeight(Number(e.target.value) as 512 | 768 | 1024)}
            >
              {DIMENSIONS.map((d) => (
                <option key={d} value={d}>
                  {d}px
                </option>
              ))}
            </Select>
          </SettingsRow>
        </div>

        {/* Style LoRA */}
        <SettingsRow label="Style">
          <Select
            variant="pixel"
            value={selectedStyle}
            onChange={(e) => setSelectedStyle(e.target.value)}
            className="w-40"
          >
            {STYLE_LORAS.map((style) => (
              <option key={style.id} value={style.id}>
                {style.label}
              </option>
            ))}
          </Select>
        </SettingsRow>

        {/* Seed */}
        <SettingsRow label="Seed">
          <div className="flex gap-2 items-center">
            <Input
              variant="pixel"
              type="number"
              value={seed ?? ""}
              onChange={(e) => setSeed(e.target.value ? Number(e.target.value) : undefined)}
              placeholder="Random"
              className="w-24"
            />
            <Button variant="pixel" pixelFont size="sm" onClick={handleRandomSeed} type="button">
              DICE
            </Button>
          </div>
        </SettingsRow>

        {/* Pixel Cleanup with Upscale */}
        <div className="space-y-2">
          <PixelCheckbox
            checked={pixelCleanup}
            onChange={setPixelCleanup}
            label="Pixel Cleanup"
            pixelFont
            size="sm"
          />

          {pixelCleanup && (
            <div className="pl-6">
              <PixelSlider
                label="UPSCALE"
                value={pixelUpscale}
                min={1}
                max={8}
                step={1}
                onChange={setPixelUpscale}
                showValue
                pixelFont
                formatValue={(v) => `${v}x`}
              />
            </div>
          )}
        </div>
      </PixelTabPanel>
    </div>
  );
}

export default ImageGenerator;
