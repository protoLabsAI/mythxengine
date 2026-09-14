"use client";

import * as React from "react";
import { z } from "zod";
import type { ImageGenProviderCapabilities } from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";
import { defaultImageGenSettings } from "@/contexts/SettingsContext";
import type { ImageGenSettings } from "@/contexts/SettingsContext";

export { defaultImageGenSettings };

export type { ImageGenSettings };

export interface ImageGenTabProps {
  settings: ImageGenSettings;
  onChange: (settings: ImageGenSettings) => void;
  className?: string;
}

const CapabilityControlsSchema = z.object({
  negativePrompt: z.boolean(),
  seed: z.boolean(),
  steps: z.boolean(),
  cfgScale: z.boolean(),
  pixelCleanup: z.boolean(),
  reducePalette: z.boolean(),
  maxColors: z.boolean(),
  pixelUpscale: z.boolean(),
  img2img: z.boolean(),
});

const RuntimeCapabilitiesSchema = z.object({
  provider: z.enum(["pixelgen", "images-api"]).nullable(),
  model: z.string().nullable(),
  controls: CapabilityControlsSchema,
}) satisfies z.ZodType<ImageGenProviderCapabilities>;

export function ImageGenTab({ settings, onChange, className }: ImageGenTabProps) {
  const [runtimeLookup, setRuntimeLookup] = React.useState<{
    pixelgenUrl: string;
    capabilities: ImageGenProviderCapabilities;
  }>();
  const runtime =
    runtimeLookup?.pixelgenUrl === settings.pixelgenUrl ? runtimeLookup.capabilities : undefined;

  React.useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const query = new URLSearchParams({ pixelgenUrl: settings.pixelgenUrl });
    void fetch(`/api/config/imagegen?${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Image provider lookup failed: ${response.status}`);
        const payload = (await response.json()) as { runtime?: unknown };
        const parsed = RuntimeCapabilitiesSchema.safeParse(payload.runtime);
        if (active && parsed.success) {
          setRuntimeLookup({ pixelgenUrl: settings.pixelgenUrl, capabilities: parsed.data });
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setRuntimeLookup(undefined);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [settings.pixelgenUrl]);

  const update = <K extends keyof ImageGenSettings>(key: K, value: ImageGenSettings[K]) =>
    onChange({ ...settings, [key]: value });

  const providerDescription = runtime
    ? runtime.provider === "pixelgen"
      ? `Active provider: Pixelgen${settings.pixelgenUrl ? ` at ${settings.pixelgenUrl}` : " from the environment"}.`
      : runtime.provider === "images-api"
        ? `Active provider: Images API${runtime.model ? ` (${runtime.model})` : ""}.`
        : "No image provider is configured; image generation is off."
    : "Checking the active image provider…";

  const hasGenerationControls = runtime
    ? runtime.controls.steps || runtime.controls.cfgScale
    : true;
  const hasPostProcessingControls = runtime
    ? runtime.controls.pixelCleanup || runtime.controls.pixelUpscale
    : true;

  return (
    <div className={cn("space-y-6", className)}>
      {/* Service */}
      <SettingsSection icon="🖼️" title="Image provider">
        <SettingsRow label="Pixelgen URL override">
          <Input
            type="text"
            variant="pixel"
            value={settings.pixelgenUrl}
            onChange={(e) => update("pixelgenUrl", e.target.value)}
            placeholder="http://localhost:7863"
            className="w-44 font-mono text-[length:var(--typo-label)]"
            autoComplete="off"
            spellCheck={false}
          />
        </SettingsRow>
        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          {providerDescription} Leave the URL blank to use the configured environment provider.
        </p>
      </SettingsSection>

      {/* Generation */}
      {hasGenerationControls && (
        <SettingsSection icon="⚙️" title="Generation">
          {(runtime?.controls.steps ?? true) && (
            <SettingsRow label="Steps">
              <Input
                type="number"
                variant="pixel"
                value={settings.steps}
                min={1}
                max={50}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!isNaN(v) && v >= 1 && v <= 50) update("steps", v);
                }}
                className="w-20 font-mono text-[length:var(--typo-label)]"
              />
            </SettingsRow>
          )}

          {(runtime?.controls.cfgScale ?? true) && (
            <SettingsRow label="CFG scale">
              <Input
                type="number"
                variant="pixel"
                value={settings.cfgScale}
                min={0.1}
                max={20}
                step={0.1}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!isNaN(v) && v >= 0.1 && v <= 20) update("cfgScale", v);
                }}
                className="w-20 font-mono text-[length:var(--typo-label)]"
              />
            </SettingsRow>
          )}

          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            Pixelgen applies these values directly. Use 4 steps + CFG 1.5 for fast Lightning-style
            generation, or raise them for higher fidelity at the cost of speed.
          </p>
        </SettingsSection>
      )}

      {/* Post-processing */}
      {hasPostProcessingControls && (
        <SettingsSection icon="🎨" title="Post-processing">
          {(runtime?.controls.pixelCleanup ?? true) && (
            <SettingsRow label="Pixel cleanup">
              <Select
                variant="pixel"
                value={settings.pixelCleanup ? "on" : "off"}
                onChange={(e) => update("pixelCleanup", e.target.value === "on")}
                className="w-24"
              >
                <option value="on">On</option>
                <option value="off">Off</option>
              </Select>
            </SettingsRow>
          )}

          {(runtime?.controls.pixelUpscale ?? true) && (
            <SettingsRow label="Upscale factor">
              <Select
                variant="pixel"
                value={String(settings.upscaleFactor)}
                onChange={(e) =>
                  update(
                    "upscaleFactor",
                    parseInt(e.target.value, 10) as ImageGenSettings["upscaleFactor"]
                  )
                }
                className="w-24"
              >
                <option value="1">1× (none)</option>
                <option value="2">2×</option>
                <option value="4">4× (default)</option>
                <option value="8">8×</option>
              </Select>
            </SettingsRow>
          )}

          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            Pixel cleanup sharpens pixel edges. Upscale uses nearest-neighbor to enlarge without
            blurring.
          </p>
        </SettingsSection>
      )}

      {runtime?.provider === "images-api" && (
        <SettingsSection icon="ℹ️" title="Provider controls">
          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            The configured Images API request sends prompt, model, count, and size. It does not
            apply Steps, CFG, seed, negative prompt, pixel cleanup, palette, or upscale settings.
          </p>
        </SettingsSection>
      )}
    </div>
  );
}
