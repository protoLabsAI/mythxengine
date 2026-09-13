"use client";

import * as React from "react";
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

export function ImageGenTab({ settings, onChange, className }: ImageGenTabProps) {
  const update = <K extends keyof ImageGenSettings>(key: K, value: ImageGenSettings[K]) =>
    onChange({ ...settings, [key]: value });

  return (
    <div className={cn("space-y-6", className)}>
      {/* Service */}
      <SettingsSection icon="🖼️" title="Pixelgen Service">
        <SettingsRow label="URL">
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
          {settings.pixelgenUrl
            ? `Using: ${settings.pixelgenUrl}`
            : "Leave blank to use the PIXELGEN_URL environment variable. With neither set, image generation is off and scenes show no art."}
        </p>
      </SettingsSection>

      {/* Generation */}
      <SettingsSection icon="⚙️" title="Generation">
        <SettingsRow label="Quality mode">
          <Select
            variant="pixel"
            value={settings.quality}
            onChange={(e) => update("quality", e.target.value as ImageGenSettings["quality"])}
            className="w-36"
          >
            <option value="lightning">Lightning (4 steps)</option>
            <option value="standard">Standard</option>
            <option value="high">High</option>
          </Select>
        </SettingsRow>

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

        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          Lightning mode uses 4 steps + CFG 1.5 for fast generation. Raise steps and CFG for higher
          fidelity at the cost of speed.
        </p>
      </SettingsSection>

      {/* Post-processing */}
      <SettingsSection icon="🎨" title="Post-processing">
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

        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          Pixel cleanup sharpens pixel edges. Upscale uses nearest-neighbor to enlarge without
          blurring.
        </p>
      </SettingsSection>
    </div>
  );
}
