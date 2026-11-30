"use client";

/**
 * ConfigSetupGate — wrap pages that require an LLM or image-gen
 * connection. When the required slot is missing, renders a
 * setup-prompt dialog with an "Open settings" deep-link into the
 * right tab. Page content stays unmounted while the gate is open
 * so half-broken state doesn't slip through.
 *
 * Required gates currently:
 *   - `/new-game`, `/multiplayer/new`, `/frame/[sessionId]`, `/generate` → llm
 *     (every tier must have a model assigned — see `useConfigReady`)
 *   - `/image-gen` → imagegen
 *
 * Image gen failures inside play (frame_scene's auto-image, etc.)
 * stay fail-soft; we don't gate the play surface on imagegen.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { useConfigReady } from "@/hooks/use-config-ready";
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
  { title: string; body: string; settingsTab: "assignment" | "imagegen" }
> = {
  llm: {
    title: "Assign a model",
    body: "A model must be assigned to every tier (fast, smart, creative) to play or generate a world. Open Settings → Assignment to pick one — add a connection first (OpenAI, Anthropic, a local Ollama / LM Studio endpoint, etc.) if you have none.",
    settingsTab: "assignment",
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

  const isReady = requires === "llm" ? ready.llmReady : ready.imagegenReady;

  if (isReady) {
    return <>{children}</>;
  }

  const copy = COPY[requires];

  return (
    <Dialog
      open
      aria-label={copy.title}
      size="md"
      variant="primary"
      motion="scale"
      // Don't allow overlay-click to dismiss — the page underneath
      // is unmounted so dismissing would just leave the user
      // staring at an empty viewport. Force them to choose.
      closeOnOverlayClick={false}
      // A no-op close keeps Escape owned by this dialog (the trap
      // consumes it) without dismissing — same forced choice. Dialog
      // centres itself, so no consumer positioning is needed.
      onClose={() => {}}
      className="p-6"
    >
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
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
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => openSettings(copy.settingsTab)}
            className={cn(
              "px-3 py-1.5 font-pixel text-[length:var(--typo-label)] uppercase tracking-wider",
              "border-2 border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]",
              "hover:opacity-90"
            )}
          >
            Open settings
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
