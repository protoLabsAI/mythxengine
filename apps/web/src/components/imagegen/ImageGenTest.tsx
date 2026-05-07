"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { PixelSlider } from "@/components/ui/pixel-slider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import type {
  ImageGenProgress,
  ImageGenResult,
  ImageGenError,
  ImageGenOptions,
  ImageEntityType,
  ImageRole,
} from "@/hooks/useImageGen";

/**
 * Props for the ImageGenTest component
 */
export interface ImageGenTestProps {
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
}

const DIMENSIONS = [512, 768, 1024] as const;
const QUALITY_OPTIONS = ["lightning", "fast", "standard", "highest"] as const;

// Preset configurations - auto-applied when quality changes
const QUALITY_PRESETS = {
  lightning: { steps: 4, cfgScale: 1.5 },
  fast: { steps: 25, cfgScale: 7.5 },
  standard: { steps: 30, cfgScale: 7.5 },
  highest: { steps: 40, cfgScale: 7.5 },
} as const;

// Available style LoRAs
const STYLE_LORAS = [
  { id: "none", label: "None", name: null, weight: 0 },
  { id: "characters", label: "Characters (Pixel Art)", name: "pixel-art-xl", weight: 0.9 },
  {
    id: "landscapes",
    label: "Landscapes (16-bit)",
    name: "16bit-pixel-backgrounds-v2",
    weight: 0.9,
  },
] as const;
const ENTITY_TYPES: ImageEntityType[] = [
  "world",
  "archetype",
  "npc",
  "monster",
  "location",
  "item",
  "encounter",
  "faction",
];
const IMAGE_ROLES: ImageRole[] = ["portrait", "fullBody", "icon", "banner", "scene", "token"];

const PHASE_LABELS: Record<ImageGenProgress["phase"], string> = {
  idle: "READY",
  queued: "QUEUED",
  loading: "LOADING MODEL",
  generating: "GENERATING",
  refining: "REFINING",
  uploading: "UPLOADING",
  complete: "COMPLETE",
  error: "ERROR",
};

const PHASE_COLORS: Record<ImageGenProgress["phase"], string> = {
  idle: "var(--foreground-muted)",
  queued: "var(--warning)",
  loading: "var(--primary)",
  generating: "var(--primary)",
  refining: "var(--accent)",
  uploading: "var(--primary)",
  complete: "var(--success)",
  error: "var(--error)",
};

/**
 * ImageGenTest - Test component for image generation with all settings
 *
 * A comprehensive test panel for the SDXL image generation service.
 * Displays all available settings and provides real-time progress feedback.
 */
export function ImageGenTest({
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
}: ImageGenTestProps) {
  // Form state
  const [prompt, setPrompt] = React.useState(
    "A brave warrior in shining armor, fantasy art style, detailed"
  );
  const [negativePrompt, setNegativePrompt] = React.useState(
    "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality"
  );
  const [width, setWidth] = React.useState<512 | 768 | 1024>(1024);
  const [height, setHeight] = React.useState<512 | 768 | 1024>(768);
  const [steps, setSteps] = React.useState(4); // Lightning default
  const [cfgScale, setCfgScale] = React.useState(1.5);
  const [seed, setSeed] = React.useState<number | undefined>(undefined);
  const [quality, setQuality] = React.useState<"lightning">("lightning");

  // Auto-update steps and CFG when quality preset changes
  const handleQualityChange = (newQuality: typeof quality) => {
    setQuality(newQuality);
    const preset = QUALITY_PRESETS[newQuality];
    setSteps(preset.steps);
    setCfgScale(preset.cfgScale);
  };

  // Entity context (optional)
  const [useEntityContext, setUseEntityContext] = React.useState(false);
  const [worldPackId, setWorldPackId] = React.useState("");
  const [entityType, setEntityType] = React.useState<ImageEntityType>("npc");
  const [entityId, setEntityId] = React.useState("");
  const [imageRole, setImageRole] = React.useState<ImageRole>("portrait");

  // img2img mode
  const [mode, setMode] = React.useState<"txt2img" | "img2img">("txt2img");
  const [initImageUrl, setInitImageUrl] = React.useState("");
  const [strength, setStrength] = React.useState(0.5);
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("alt", "img2img reference");

      const res = await fetch("/api/media", { method: "POST", body: formData });
      if (!res.ok) throw new Error(`Upload failed: ${res.status}`);

      const data = await res.json();
      // Payload returns the doc with url field
      const mediaUrl = data.doc?.url || data.url;
      if (!mediaUrl) throw new Error("No URL in upload response");

      setInitImageUrl(mediaUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploading(false);
      // Reset file input so the same file can be re-selected
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // LoRA state - simplified with preset dropdown
  const [selectedStyle, setSelectedStyle] = React.useState<string>("characters");
  // Pixel art cleanup
  const [pixelCleanup, setPixelCleanup] = React.useState(true);
  const [pixelUpscale, setPixelUpscale] = React.useState<number>(4);

  const handleGenerate = () => {
    // Build LoRA config from selected style
    const styleConfig = STYLE_LORAS.find((s) => s.id === selectedStyle);
    const loras =
      styleConfig && styleConfig.name
        ? [{ name: styleConfig.name, weight: styleConfig.weight }]
        : undefined;

    const options: ImageGenOptions = {
      prompt,
      negativePrompt,
      width,
      height,
      steps,
      cfgScale,
      seed,
      quality,
      loras,
      mode,
      initImageUrl: mode === "img2img" ? initImageUrl : undefined,
      strength: mode === "img2img" ? strength : undefined,
      entityContext:
        useEntityContext && worldPackId && entityId
          ? { worldPackId, entityType, entityId, imageRole }
          : undefined,
      pixelCleanup,
      pixelUpscale: pixelCleanup ? pixelUpscale : undefined,
    };
    onGenerate(options);
  };

  const handleRandomSeed = () => {
    setSeed(Math.floor(Math.random() * 2147483647));
  };

  return (
    <div className={cn("flex flex-col gap-4 max-w-4xl", className)}>
      {/* Header with connection status */}
      <PixelWindow title="IMAGE GENERATION TEST" variant="ornate">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={cn(
                "w-3 h-3 border-2 border-[var(--foreground)]",
                isConnected ? "bg-[var(--success)]" : "bg-[var(--error)]"
              )}
            />
            <span className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
              {connectionState.toUpperCase()}
            </span>
          </div>
          <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
            SDXL PIPELINE
          </span>
        </div>
      </PixelWindow>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column - Settings */}
        <div className="flex flex-col gap-4">
          {/* Prompts */}
          <PixelWindow title="PROMPTS">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  PROMPT
                </label>
                <Textarea
                  variant="pixel"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the image..."
                  rows={3}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  NEGATIVE PROMPT
                </label>
                <Textarea
                  variant="pixel"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="What to avoid..."
                  rows={2}
                />
              </div>
            </div>
          </PixelWindow>

          {/* Dimensions & Quality */}
          <PixelWindow title="DIMENSIONS & QUALITY">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  WIDTH
                </label>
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
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  HEIGHT
                </label>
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
              </div>
              <div className="flex flex-col gap-1 col-span-2">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  QUALITY
                </label>
                <Select
                  variant="pixel"
                  value={quality}
                  onChange={(e) => handleQualityChange(e.target.value as "lightning")}
                >
                  {QUALITY_OPTIONS.map((q) => (
                    <option key={q} value={q}>
                      {q.toUpperCase()}
                      {q === "lightning" ? " (~0.5s)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </PixelWindow>

          {/* Generation Parameters */}
          <PixelWindow title="GENERATION PARAMETERS">
            <div className="flex flex-col gap-4">
              <PixelSlider
                label="STEPS"
                value={steps}
                min={1}
                max={50}
                step={1}
                onChange={setSteps}
                showValue
                pixelFont
              />
              <PixelSlider
                label="CFG SCALE"
                value={cfgScale}
                min={1}
                max={20}
                step={0.5}
                onChange={setCfgScale}
                showValue
                pixelFont
                formatValue={(v) => v.toFixed(1)}
              />
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  SEED
                </label>
                <div className="flex gap-2">
                  <Input
                    variant="pixel"
                    type="number"
                    value={seed ?? ""}
                    onChange={(e) => setSeed(e.target.value ? Number(e.target.value) : undefined)}
                    placeholder="Random"
                    className="flex-1"
                  />
                  <Button
                    variant="pixel"
                    pixelFont
                    size="sm"
                    onClick={handleRandomSeed}
                    type="button"
                  >
                    DICE
                  </Button>
                </div>
              </div>
            </div>
          </PixelWindow>

          {/* Style LoRA */}
          <PixelWindow title="STYLE">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  PIXEL ART STYLE
                </label>
                <Select
                  variant="pixel"
                  value={selectedStyle}
                  onChange={(e) => setSelectedStyle(e.target.value)}
                >
                  {STYLE_LORAS.map((style) => (
                    <option key={style.id} value={style.id}>
                      {style.label}
                    </option>
                  ))}
                </Select>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pixelCleanup}
                  onChange={(e) => setPixelCleanup(e.target.checked)}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider">
                  PIXEL CLEANUP
                </span>
              </label>

              {pixelCleanup && (
                <div className="flex flex-col gap-1">
                  <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                    UPSCALE ({pixelUpscale}x)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    value={pixelUpscale}
                    onChange={(e) => setPixelUpscale(Number(e.target.value))}
                    className="w-full accent-[var(--primary)]"
                  />
                </div>
              )}
            </div>
          </PixelWindow>

          {/* Reference Image (img2img) */}
          <PixelWindow title="REFERENCE IMAGE">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                  MODE
                </label>
                <Select
                  variant="pixel"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "txt2img" | "img2img")}
                >
                  <option value="txt2img">TEXT TO IMAGE</option>
                  <option value="img2img">IMAGE TO IMAGE</option>
                </Select>
              </div>

              {mode === "img2img" && (
                <>
                  {/* Upload or URL input */}
                  <div className="flex flex-col gap-2">
                    <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                      SOURCE IMAGE
                    </label>
                    <div className="flex gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                      <Button
                        variant="pixel"
                        pixelFont
                        size="sm"
                        className="flex-1"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        type="button"
                      >
                        {isUploading ? "UPLOADING..." : "UPLOAD FILE"}
                      </Button>
                      {result && (
                        <Button
                          variant="pixel"
                          pixelFont
                          size="sm"
                          className="flex-1"
                          onClick={() => setInitImageUrl(result.imageUrl)}
                          type="button"
                        >
                          USE LAST RESULT
                        </Button>
                      )}
                    </div>
                    <Input
                      variant="pixel"
                      value={initImageUrl}
                      onChange={(e) => setInitImageUrl(e.target.value)}
                      placeholder="Or paste URL..."
                    />
                    {uploadError && (
                      <p className="font-pixel text-[8px] text-[var(--error)]">{uploadError}</p>
                    )}
                  </div>

                  {/* Reference image preview */}
                  {initImageUrl && (
                    <div className="relative aspect-video bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30 overflow-hidden">
                      <img
                        src={initImageUrl}
                        alt="Reference"
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    </div>
                  )}

                  <PixelSlider
                    label="STRENGTH"
                    value={strength}
                    min={0.25}
                    max={0.75}
                    step={0.25}
                    onChange={setStrength}
                    showValue
                    pixelFont
                    formatValue={(v) => v.toFixed(2)}
                  />
                  <p className="font-pixel text-[8px] text-[var(--foreground-muted)] leading-relaxed">
                    0.25 = SUBTLE TWEAK. 0.50 = BALANCED. 0.75 = CREATIVE RIFF.
                  </p>
                </>
              )}
            </div>
          </PixelWindow>

          {/* Entity Context (optional) */}
          <PixelWindow title="ENTITY CONTEXT">
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useEntityContext}
                  onChange={(e) => setUseEntityContext(e.target.checked)}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
                <span className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider">
                  LINK TO ENTITY
                </span>
              </label>

              {useEntityContext && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                      WORLD PACK ID
                    </label>
                    <Input
                      variant="pixel"
                      value={worldPackId}
                      onChange={(e) => setWorldPackId(e.target.value)}
                      placeholder="world-123"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                      ENTITY ID
                    </label>
                    <Input
                      variant="pixel"
                      value={entityId}
                      onChange={(e) => setEntityId(e.target.value)}
                      placeholder="npc-456"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                      ENTITY TYPE
                    </label>
                    <Select
                      variant="pixel"
                      value={entityType}
                      onChange={(e) => setEntityType(e.target.value as ImageEntityType)}
                    >
                      {ENTITY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t.toUpperCase()}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                      IMAGE ROLE
                    </label>
                    <Select
                      variant="pixel"
                      value={imageRole}
                      onChange={(e) => setImageRole(e.target.value as ImageRole)}
                    >
                      {IMAGE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r.toUpperCase()}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              )}
            </div>
          </PixelWindow>
        </div>

        {/* Right Column - Preview & Progress */}
        <div className="flex flex-col gap-4">
          {/* Progress Display */}
          <PixelWindow title="PROGRESS">
            <div className="flex flex-col gap-4">
              {/* Phase indicator */}
              <div className="flex items-center justify-between">
                <span
                  className="font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider"
                  style={{ color: PHASE_COLORS[progress.phase] }}
                >
                  {PHASE_LABELS[progress.phase]}
                </span>
                {progress.eta !== undefined && progress.phase === "generating" && (
                  <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
                    ETA: {Math.ceil(progress.eta)}s
                  </span>
                )}
              </div>

              {/* Progress bar */}
              <div className="relative h-6 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
                <div
                  className="absolute top-0 left-0 h-full bg-[var(--primary)] transition-[width] duration-100 [transition-timing-function:steps(20,end)]"
                  style={{ width: `${progress.progress}%` }}
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="font-pixel text-[length:var(--typo-body)] mix-blend-difference text-white">
                    {progress.step}/{progress.totalSteps} ({Math.round(progress.progress)}%)
                  </span>
                </div>
              </div>

              {/* Status message */}
              <div className="p-2 bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30">
                <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-secondary)] uppercase">
                  {progress.message}
                </p>
              </div>

              {/* Error display */}
              {error && (
                <div className="p-3 bg-[var(--error)]/10 border-2 border-[var(--error)]">
                  <p className="font-pixel text-[length:var(--typo-body)] text-[var(--error)] uppercase">
                    ERROR: {error.error}
                  </p>
                  <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)] mt-1">
                    CODE: {error.code}
                  </p>
                </div>
              )}
            </div>
          </PixelWindow>

          {/* Result Preview */}
          <PixelWindow title="RESULT" className="flex-1">
            <div className="flex flex-col gap-4">
              {/* Image preview area */}
              <div
                className={cn(
                  "relative aspect-square bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30",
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
                    <div className="text-4xl">🖼</div>
                    <span className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider">
                      NO IMAGE
                    </span>
                  </div>
                )}

                {/* Loading overlay */}
                {isGenerating && (
                  <div className="absolute inset-0 bg-[var(--background)]/80 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-8 h-8 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
                      <span className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--primary)]">
                        GENERATING...
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Result metadata */}
              {result && (
                <div className="grid grid-cols-2 gap-2 text-[length:var(--typo-label)]">
                  <div className="p-2 bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30">
                    <span className="font-pixel text-[var(--foreground-muted)]">SIZE: </span>
                    <span className="font-pixel text-[var(--foreground)]">
                      {result.width}×{result.height}
                    </span>
                  </div>
                  <div className="p-2 bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30">
                    <span className="font-pixel text-[var(--foreground-muted)]">SEED: </span>
                    <span className="font-pixel text-[var(--foreground)]">{result.seed}</span>
                  </div>
                  <div className="p-2 bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30 col-span-2">
                    <span className="font-pixel text-[var(--foreground-muted)]">TIME: </span>
                    <span className="font-pixel text-[var(--foreground)]">
                      {(result.generationTimeMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                </div>
              )}
            </div>
          </PixelWindow>

          {/* Action Buttons */}
          <div className="flex gap-3">
            <Button
              variant="pixel"
              pixelFont
              size="lg"
              className="flex-1"
              onClick={handleGenerate}
              disabled={isGenerating || !isConnected}
            >
              GENERATE
            </Button>
            {isGenerating && (
              <Button
                variant="pixel"
                pixelFont
                size="lg"
                onClick={onCancel}
                className="bg-[var(--warning)] hover:bg-[var(--warning)]"
              >
                CANCEL
              </Button>
            )}
            {(result || error) && !isGenerating && (
              <Button variant="secondary" pixelFont size="lg" onClick={onReset}>
                RESET
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ImageGenTest;
