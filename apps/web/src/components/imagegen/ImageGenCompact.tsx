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
  loading: "Loading Model",
  generating: "Generating",
  refining: "Refining",
  uploading: "Uploading",
  complete: "Done",
  error: "Error",
};

/**
 * ImageGenCompact — Mobile-first image generation UI.
 *
 * Layout: Image preview fills screen, prompt + generate pinned at bottom.
 * Settings hidden behind a collapsible panel. Feels like a native phone app.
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
  const [showSettings, setShowSettings] = React.useState(false);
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
      // Upload failed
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
    setShowSettings(false);
  };

  const isActive =
    progress.phase !== "idle" && progress.phase !== "complete" && progress.phase !== "error";

  return (
    <div className={cn("h-full flex flex-col", className)}>
      {/* ═══ IMAGE PREVIEW — fills all available space ═══ */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {/* Progress bar overlay at top */}
        {(isActive || progress.phase === "complete") && (
          <div className="absolute top-0 left-0 right-0 z-10 px-3 py-1 bg-[var(--background)]/90">
            <div className="flex items-center justify-between mb-0.5">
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
            <div className="h-1.5 bg-[var(--surface)] border border-[var(--foreground-muted)]/20">
              <div
                className="h-full bg-[var(--primary)] transition-[width] duration-100 [transition-timing-function:steps(20,end)]"
                style={{ width: `${progress.progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="absolute top-0 left-0 right-0 z-10 px-3 py-1.5 bg-[var(--error)]/90">
            <p className="font-pixel text-[8px] text-white uppercase">{error.error}</p>
          </div>
        )}

        {/* Image / empty state */}
        <div className="flex-1 flex items-center justify-center p-2 min-h-0">
          {result ? (
            <div className="relative max-h-full max-w-full">
              <img
                src={result.imageUrl}
                alt="Generated"
                className="max-h-full max-w-full object-contain border-2 border-[var(--foreground-muted)]/30"
                style={{ imageRendering: "auto" }}
              />
              <div className="absolute bottom-0 left-0 right-0 bg-[var(--background)]/80 px-2 py-0.5 flex gap-3">
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {result.width}x{result.height}
                </span>
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {(result.generationTimeMs / 1000).toFixed(1)}s
                </span>
                <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  Seed: {result.seed}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-[var(--foreground-muted)]">
              {isGenerating ? (
                <>
                  <div className="w-12 h-12 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
                  <span className="font-pixel text-[8px] uppercase animate-pixel-pulse">
                    Generating...
                  </span>
                </>
              ) : (
                <>
                  <div className="text-4xl opacity-30">🖼</div>
                  <span className="font-pixel text-[8px] uppercase">Enter a prompt below</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Connection status — tiny, top-right */}
        <div className="absolute top-1 right-2 flex items-center gap-1 z-10">
          <div
            className={cn("w-1.5 h-1.5", isConnected ? "bg-[var(--success)]" : "bg-[var(--error)]")}
          />
          <span className="text-[7px] font-pixel uppercase text-[var(--foreground-muted)]/60">
            {connectionState}
          </span>
        </div>
      </div>

      {/* ═══ SETTINGS PANEL — slides up from bottom when open ═══ */}
      {showSettings && (
        <div
          className="border-t-2 border-[var(--primary)] max-h-[50vh] overflow-hidden flex flex-col"
          style={{ background: "var(--surface)" }}
        >
          <ScrollArea variant="pixel" className="flex-1 min-h-0">
            <div className="p-3 space-y-3">
              {/* Negative prompt */}
              <div className="space-y-0.5">
                <label className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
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

              {/* Quick settings row */}
              <div className="grid grid-cols-4 gap-1.5">
                <div className="space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    W
                  </label>
                  <Select
                    variant="pixel"
                    value={String(width)}
                    onChange={(e) => setWidth(Number(e.target.value) as 512 | 768 | 1024)}
                    className="text-[10px] h-6"
                  >
                    <option value="512">512</option>
                    <option value="768">768</option>
                    <option value="1024">1024</option>
                  </Select>
                </div>
                <div className="space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    H
                  </label>
                  <Select
                    variant="pixel"
                    value={String(height)}
                    onChange={(e) => setHeight(Number(e.target.value) as 512 | 768 | 1024)}
                    className="text-[10px] h-6"
                  >
                    <option value="512">512</option>
                    <option value="768">768</option>
                    <option value="1024">1024</option>
                  </Select>
                </div>
                <div className="space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    Quality
                  </label>
                  <Select
                    variant="pixel"
                    value={quality}
                    onChange={(e) => handleQualityChange(e.target.value as typeof quality)}
                    className="text-[10px] h-6"
                  >
                    {QUALITY_OPTIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    Style
                  </label>
                  <Select
                    variant="pixel"
                    value={selectedStyle}
                    onChange={(e) => setSelectedStyle(e.target.value)}
                    className="text-[10px] h-6"
                  >
                    {STYLE_LORAS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Steps + CFG inline */}
              <div className="grid grid-cols-2 gap-3">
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
              </div>

              {/* Seed */}
              <div className="flex gap-2 items-end">
                <div className="flex-1 space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    Seed
                  </label>
                  <input
                    type="number"
                    value={seed ?? ""}
                    onChange={(e) => setSeed(e.target.value ? Number(e.target.value) : undefined)}
                    placeholder="Random"
                    className="w-full h-6 px-2 text-[10px] bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  pixelFont
                  onClick={() => setSeed(Math.floor(Math.random() * 2147483647))}
                  className="h-6 text-[8px]"
                >
                  Dice
                </Button>
              </div>

              {/* img2img */}
              <div className="space-y-2 pt-1 border-t border-[var(--foreground-muted)]/10">
                <div className="space-y-0.5">
                  <label className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
                    Mode
                  </label>
                  <Select
                    variant="pixel"
                    value={mode}
                    onChange={(e) => setMode(e.target.value as "txt2img" | "img2img")}
                    className="text-[10px] h-6"
                  >
                    <option value="txt2img">Text to Image</option>
                    <option value="img2img">Image to Image</option>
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
                        className="flex-1 h-6 text-[8px]"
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
                          className="flex-1 h-6 text-[8px]"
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
                      className="w-full h-6 px-2 text-[10px] bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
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
          </ScrollArea>
        </div>
      )}

      {/* ═══ BOTTOM BAR — prompt + buttons, always visible ═══ */}
      <div
        className="flex-shrink-0 border-t-2 border-[var(--primary)] p-2 space-y-2"
        style={{ background: "var(--surface)" }}
      >
        {/* Prompt */}
        <Textarea
          variant="pixel"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe the image..."
          rows={2}
          className="text-xs"
        />

        {/* Action row */}
        <div className="flex gap-2 items-center">
          <button
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            className={cn(
              "font-pixel text-[8px] uppercase px-2 py-1 border-2 rounded-none transition-none",
              showSettings
                ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10"
                : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            )}
          >
            {showSettings ? "▼ Settings" : "▶ Settings"}
          </button>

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
              className="h-7"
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
