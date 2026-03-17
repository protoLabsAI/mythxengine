"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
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

const QUALITY_OPTIONS = ["lightning", "fast", "standard", "highest"] as const;
const QUALITY_PRESETS = {
  lightning: { steps: 4, cfgScale: 1.5 },
  fast: { steps: 25, cfgScale: 7.5 },
  standard: { steps: 30, cfgScale: 7.5 },
  highest: { steps: 40, cfgScale: 7.5 },
} as const;

const STYLE_LORAS = [
  { id: "none", label: "None", name: null, weight: 0 },
  { id: "characters", label: "Pixel Characters", name: "pixel-art-xl", weight: 0.9 },
  { id: "landscapes", label: "16-bit Landscapes", name: "16bit-pixel-backgrounds-v2", weight: 0.9 },
] as const;

const PHASE_LABELS: Record<ImageGenProgress["phase"], string> = {
  idle: "Ready",
  queued: "Queued",
  loading: "Loading",
  generating: "Generating",
  refining: "Refining",
  uploading: "Uploading",
  complete: "Done",
  error: "Error",
};

/**
 * ImageGenCompact — Mobile-first image generation UI for retro viewport.
 *
 * Single-column layout: prompt → settings row → generate button → preview.
 * All controls visible without scrolling on a 1024x768 viewport.
 */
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
  const [prompt, setPrompt] = React.useState(
    "A brave warrior in shining armor, fantasy art style, detailed"
  );
  const [negativePrompt, setNegativePrompt] = React.useState("blurry, low quality, deformed");
  const [width, setWidth] = React.useState<512 | 768 | 1024>(512);
  const [height, setHeight] = React.useState<512 | 768 | 1024>(512);
  const [quality, setQuality] = React.useState<"lightning" | "fast" | "standard" | "highest">(
    "fast"
  );
  const [selectedStyle, setSelectedStyle] = React.useState("characters");
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [steps, setSteps] = React.useState(25);
  const [cfgScale, setCfgScale] = React.useState(7.5);
  const [seed, setSeed] = React.useState<number | undefined>(undefined);
  const [mode, setMode] = React.useState<"txt2img" | "img2img">("txt2img");
  const [initImageUrl, setInitImageUrl] = React.useState("");
  const [strength, setStrength] = React.useState(0.7);
  const [isUploading, setIsUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("alt", "img2img reference");
      const res = await fetch("/api/media", { method: "POST", body: formData });
      if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
      const data = await res.json();
      setInitImageUrl(data.doc?.url || data.url || "");
    } catch {
      // Upload failed — user can paste URL instead
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleQualityChange = (q: typeof quality) => {
    setQuality(q);
    const preset = QUALITY_PRESETS[q];
    setSteps(preset.steps);
    setCfgScale(preset.cfgScale);
  };

  const handleGenerate = () => {
    const styleConfig = STYLE_LORAS.find((s) => s.id === selectedStyle);
    const loras =
      styleConfig && styleConfig.name
        ? [{ name: styleConfig.name, weight: styleConfig.weight }]
        : undefined;

    onGenerate({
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
    });
  };

  const isActive =
    progress.phase !== "idle" && progress.phase !== "complete" && progress.phase !== "error";

  return (
    <div className={cn("h-full flex flex-col sm:flex-row", className)}>
      {/* Controls — full width on mobile, sidebar on desktop */}
      <div className="sm:w-[320px] flex-shrink-0 flex flex-col sm:border-r-2 border-b-2 sm:border-b-0 border-[var(--primary)] max-h-[40vh] sm:max-h-none">
        <ScrollArea variant="pixel" className="flex-1 min-h-0">
          <div className="p-3 space-y-3">
            {/* Connection status — inline, tiny */}
            <div className="flex items-center gap-2">
              <div
                className={cn("w-2 h-2", isConnected ? "bg-[var(--success)]" : "bg-[var(--error)]")}
              />
              <span className="text-[8px] font-pixel uppercase text-[var(--foreground-muted)]">
                {connectionState}
              </span>
            </div>

            {/* Prompt */}
            <div className="space-y-1">
              <label className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-secondary)]">
                Prompt
              </label>
              <Textarea
                variant="pixel"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the image..."
                rows={3}
                className="text-xs"
              />
            </div>

            {/* Negative prompt — collapsed by default */}
            <div className="space-y-1">
              <label className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-secondary)]">
                Negative
              </label>
              <Textarea
                variant="pixel"
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                placeholder="What to avoid..."
                rows={1}
                className="text-xs"
              />
            </div>

            {/* Settings row — compact grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-0.5">
                <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                  W
                </label>
                <Select
                  variant="pixel"
                  value={String(width)}
                  onChange={(e) => setWidth(Number(e.target.value) as 512 | 768 | 1024)}
                  className="text-xs h-7"
                >
                  <option value="512">512</option>
                  <option value="768">768</option>
                  <option value="1024">1024</option>
                </Select>
              </div>
              <div className="space-y-0.5">
                <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                  H
                </label>
                <Select
                  variant="pixel"
                  value={String(height)}
                  onChange={(e) => setHeight(Number(e.target.value) as 512 | 768 | 1024)}
                  className="text-xs h-7"
                >
                  <option value="512">512</option>
                  <option value="768">768</option>
                  <option value="1024">1024</option>
                </Select>
              </div>
              <div className="space-y-0.5">
                <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                  Quality
                </label>
                <Select
                  variant="pixel"
                  value={quality}
                  onChange={(e) => handleQualityChange(e.target.value as typeof quality)}
                  className="text-xs h-7"
                >
                  {QUALITY_OPTIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Style */}
            <div className="space-y-0.5">
              <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                Style
              </label>
              <Select
                variant="pixel"
                value={selectedStyle}
                onChange={(e) => setSelectedStyle(e.target.value)}
                className="text-xs h-7"
              >
                {STYLE_LORAS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>

            {/* Advanced toggle */}
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full text-left font-pixel text-[8px] uppercase text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            >
              {showAdvanced ? "▼" : "▶"} Advanced
            </button>

            {showAdvanced && (
              <div className="space-y-3 pl-2 border-l-2 border-[var(--foreground-muted)]/20">
                <PixelSlider
                  label="Steps"
                  value={steps}
                  min={4}
                  max={50}
                  step={1}
                  onChange={setSteps}
                  showValue
                  pixelFont
                />
                <PixelSlider
                  label="CFG"
                  value={cfgScale}
                  min={1}
                  max={20}
                  step={0.5}
                  onChange={setCfgScale}
                  showValue
                  pixelFont
                  formatValue={(v) => v.toFixed(1)}
                />
                <div className="flex gap-2 items-end">
                  <div className="flex-1 space-y-0.5">
                    <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                      Seed
                    </label>
                    <input
                      type="number"
                      value={seed ?? ""}
                      onChange={(e) => setSeed(e.target.value ? Number(e.target.value) : undefined)}
                      placeholder="Random"
                      className="w-full h-7 px-2 text-xs bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    pixelFont
                    onClick={() => setSeed(Math.floor(Math.random() * 2147483647))}
                    className="h-7"
                  >
                    Dice
                  </Button>
                </div>

                {/* img2img */}
                <div className="space-y-2 pt-1 border-t border-[var(--foreground-muted)]/10">
                  <div className="space-y-0.5">
                    <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                      Mode
                    </label>
                    <Select
                      variant="pixel"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as "txt2img" | "img2img")}
                      className="text-xs h-7"
                    >
                      <option value="txt2img">Text → Image</option>
                      <option value="img2img">Image → Image</option>
                    </Select>
                  </div>
                  {mode === "img2img" && (
                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                      <div className="flex gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          pixelFont
                          className="flex-1 h-7 text-[8px]"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploading}
                        >
                          {isUploading ? "Uploading..." : "Upload"}
                        </Button>
                        {result && (
                          <Button
                            variant="secondary"
                            size="sm"
                            pixelFont
                            className="flex-1 h-7 text-[8px]"
                            onClick={() => setInitImageUrl(result.imageUrl)}
                          >
                            Use Last
                          </Button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={initImageUrl}
                        onChange={(e) => setInitImageUrl(e.target.value)}
                        placeholder="Or paste URL..."
                        className="w-full h-7 px-2 text-xs bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
                      />
                      <PixelSlider
                        label="Strength"
                        value={strength}
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        onChange={setStrength}
                        showValue
                        pixelFont
                        formatValue={(v) => v.toFixed(2)}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Generate button */}
            <div className="flex gap-2 pt-1">
              <Button
                variant="pixel"
                pixelFont
                className="flex-1"
                onClick={handleGenerate}
                disabled={isGenerating || !isConnected || !prompt.trim()}
              >
                {isGenerating ? "Generating..." : "Generate"}
              </Button>
              {isGenerating && (
                <Button variant="secondary" pixelFont onClick={onCancel}>
                  Stop
                </Button>
              )}
              {(result || error) && !isGenerating && (
                <Button variant="secondary" pixelFont onClick={onReset}>
                  Clear
                </Button>
              )}
            </div>
          </div>
        </ScrollArea>
      </div>

      {/* Right: Preview + Progress */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Progress bar — only when active */}
        {(isActive || progress.phase === "complete") && (
          <div className="px-3 py-1.5 border-b-2 border-[var(--foreground-muted)]/20 flex-shrink-0">
            <div className="flex items-center justify-between mb-1">
              <span
                className="font-pixel text-[8px] uppercase"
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
              <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                {progress.step}/{progress.totalSteps}
              </span>
            </div>
            <div className="h-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/20">
              <div
                className="h-full bg-[var(--primary)] transition-[width] duration-100 [transition-timing-function:steps(20,end)]"
                style={{ width: `${progress.progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="px-3 py-2 bg-[var(--error)]/10 border-b-2 border-[var(--error)] flex-shrink-0">
            <p className="font-pixel text-[8px] text-[var(--error)] uppercase">{error.error}</p>
          </div>
        )}

        {/* Image preview — fills remaining space */}
        <div className="flex-1 flex items-center justify-center p-3 min-h-0">
          {result ? (
            <div className="relative max-h-full max-w-full">
              <img
                src={result.imageUrl}
                alt="Generated"
                className="max-h-full max-w-full object-contain border-2 border-[var(--foreground-muted)]/30"
                style={{ imageRendering: "auto" }}
              />
              {/* Metadata overlay — bottom */}
              <div className="absolute bottom-0 left-0 right-0 bg-[var(--background)]/80 px-2 py-1 flex gap-3">
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {result.width}×{result.height}
                </span>
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  Seed: {result.seed}
                </span>
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {(result.generationTimeMs / 1000).toFixed(1)}s
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-[var(--foreground-muted)]">
              {isGenerating ? (
                <>
                  <div className="w-10 h-10 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
                  <span className="font-pixel text-[8px] uppercase animate-pixel-pulse">
                    Generating...
                  </span>
                </>
              ) : (
                <>
                  <div className="text-3xl">🖼</div>
                  <span className="font-pixel text-[8px] uppercase">
                    Enter a prompt and generate
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ImageGenCompact;
