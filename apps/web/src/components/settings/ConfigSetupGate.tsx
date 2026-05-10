"use client";

/**
 * ConfigSetupGate — wrap pages that require an LLM or image-gen
 * connection. When the required slot is missing, renders a
 * setup-prompt dialog with an "Open settings" deep-link into the
 * right tab. Page content stays unmounted while the gate is open
 * so half-broken state doesn't slip through.
 *
 * Required gates currently:
 *   - `/solo/new`, `/solo/[sessionId]`, `/generate` → llm
 *   - `/image-gen` → imagegen
 *
 * Image gen failures inside play (frame_scene's auto-image, etc.)
 * stay fail-soft; we don't gate the play surface on imagegen.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { PixelDialog, PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { useConfigReady } from "@/hooks/use-config-ready";
import { useSettings } from "@/contexts/SettingsContext";
import { QuickConnectWizard } from "@/components/onboarding/QuickConnectWizard";
import { useSettingsHotkey } from "./SettingsHotkeyProvider";

export type ConfigGateKind = "llm" | "imagegen";

export interface ConfigSetupGateProps {
  /** Which connection slot must be present for the page to render. */
  requires: ConfigGateKind;
  /** The gated content. Only rendered when the gate is satisfied. */
  children: React.ReactNode;
}

const COPY: Record<
  ConfigGateKind,
  { title: string; body: string; settingsTab: "connections" | "imagegen" }
> = {
  llm: {
    title: "Connect a language model",
    body: "Solo play and world generation need an LLM connection. Add one (OpenAI, Anthropic, a local Ollama / LM Studio endpoint, etc.) to continue.",
    settingsTab: "connections",
  },
  imagegen: {
    title: "Connect an image-gen endpoint",
    body: "The Image Gen workspace needs a pixelgen-compatible endpoint to generate art. Set the URL in settings to continue.",
    settingsTab: "imagegen",
  },
};

export function ConfigSetupGate({ requires, children }: ConfigSetupGateProps) {
  const ready = useConfigReady();
  const router = useRouter();
  const { openSettings } = useSettingsHotkey();
  const { settings, setConnections } = useSettings();

  const isReady = requires === "llm" ? ready.llmReady : ready.imagegenReady;

  if (isReady) {
    return <>{children}</>;
  }

  const copy = COPY[requires];

  // LLM gate gets the QuickConnectWizard treatment — most users have
  // a CLI subscription installed, and one click beats "open settings,
  // pick a tab, click add, fill out a provider form, save, retry".
  // Persisting via setConnections triggers SettingsContext's existing
  // server-mirror POST; useConfigReady then flips llmReady=true and
  // this gate dismisses on the next render. No explicit close needed.
  const showWizard = requires === "llm";

  return (
    <PixelDialog
      open
      variant="scale"
      // Don't allow overlay-click to dismiss — the page underneath
      // is unmounted so dismissing would just leave the user
      // staring at an empty viewport. Force them to choose.
      closeOnOverlayClick={false}
      onClose={() => {}}
      // PixelDialog's internal style is `position: fixed` with no
      // offsets, so the consumer has to position it. Mirror the
      // PixelAlert pattern (top/left 50% + translate(-50%)) to
      // center on the viewport — without this the modal anchors
      // top-left.
      style={{
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        // Wizard variant is taller — bump width so the per-CLI
        // cards aren't cramped. Imagegen branch keeps the original
        // narrow dialog.
        width: showWizard ? "min(92vw, 34rem)" : "min(90vw, 28rem)",
      }}
      className={cn(
        "p-6",
        "bg-[var(--surface)] border-2 border-[var(--accent)]",
        "shadow-[4px_4px_0_#000] rounded-none"
      )}
    >
      {showWizard ? (
        <div className="flex flex-col gap-4">
          <QuickConnectWizard
            existingConnections={settings.llm.connections}
            onConnect={(connection) => {
              setConnections((prev) => [...prev, connection]);
            }}
            onUseApiKey={() => openSettings(copy.settingsTab)}
          />
          <div className="flex items-center justify-end pt-1">
            <PixelButton
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push("/");
                }
              }}
              className={cn(
                "px-3 py-1.5 font-pixel text-[length:var(--typo-label)] uppercase tracking-wider",
                "border-2 border-[var(--foreground-muted)]/40 text-[var(--foreground-muted)]",
                "hover:bg-[var(--surface-elevated)]"
              )}
            >
              Go back
            </PixelButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "w-10 h-10 flex items-center justify-center flex-shrink-0",
                "border-2 border-[var(--accent)] bg-[var(--accent)]/10"
              )}
            >
              <Icon name="ui-warning" size="md" className="text-[var(--accent)]" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)] uppercase tracking-wider">
                {copy.title}
              </h2>
              <p className="mt-2 text-[length:var(--typo-body)] text-[var(--foreground-secondary)] leading-relaxed">
                {copy.body}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mt-2">
            <PixelButton
              type="button"
              onClick={() => {
                // `router.back()` is a no-op on a fresh tab / deep
                // link with no prior history, which would leave the
                // user staring at the dialog with no way out. Fall
                // back to `/` when `history.length <= 1`.
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push("/");
                }
              }}
              className={cn(
                "px-3 py-1.5 font-pixel text-[length:var(--typo-label)] uppercase tracking-wider",
                "border-2 border-[var(--foreground-muted)]/40 text-[var(--foreground-muted)]",
                "hover:bg-[var(--surface-elevated)]"
              )}
            >
              Go back
            </PixelButton>
            <PixelButton
              type="button"
              onClick={() => openSettings(copy.settingsTab)}
              className={cn(
                "px-3 py-1.5 font-pixel text-[length:var(--typo-label)] uppercase tracking-wider",
                "border-2 border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]",
                "hover:opacity-90"
              )}
            >
              Open settings
            </PixelButton>
          </div>
        </div>
      )}
    </PixelDialog>
  );
}
