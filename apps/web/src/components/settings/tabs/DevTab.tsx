"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { PixelCheckbox } from "@/components/ui/pixel-checkbox";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";
import { defaultDevSettings, type DevSettings } from "@/contexts/SettingsContext";

export { defaultDevSettings };
export type { DevSettings };

export interface DevTabProps {
  settings: DevSettings;
  onChange: (settings: DevSettings) => void;
  className?: string;
}

/**
 * DevTab — developer-facing toggles. The first inhabitant is the
 * telemetry switch, but this is the natural home for any future
 * debug / build / observability controls.
 */
export function DevTab({ settings, onChange, className }: DevTabProps) {
  const update = <K extends keyof DevSettings>(key: K, value: DevSettings[K]) =>
    onChange({ ...settings, [key]: value });

  return (
    <div className={cn("space-y-6", className)}>
      <SettingsSection icon="📡" title="Telemetry">
        <SettingsRow label="Send anonymous traces">
          <PixelCheckbox
            // Bind to the actual stored setting, not a literal `true`. The
            // checkbox stays `disabled` for the demo build so the user
            // can't change it, but it now reflects what the value would
            // be once the demo override comes off (e.g. if the user has
            // imported a saved settings file with telemetry off, this
            // shows the correct intended state instead of pretending the
            // user's choice doesn't exist).
            checked={settings.telemetryEnabled}
            onChange={(checked) => update("telemetryEnabled", checked)}
            disabled
          />
        </SettingsRow>
        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          Demo build: telemetry is required because we&apos;re providing free inference through our
          gateway. Anonymous LLM traces (world gen + chat) go to a private Langfuse project so we
          can audit usage, debug issues, and improve the experience. No PII or account data — each
          install gets a random fingerprint that groups its sessions in the dashboard.
        </p>
      </SettingsSection>
    </div>
  );
}
