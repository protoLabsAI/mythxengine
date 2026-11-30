"use client";

/**
 * MultiplayerWizardClient — create a multiplayer game session.
 *
 * Single step: pick a world pack, then create the session and redirect
 * to the lobby. Character selection happens in the lobby for ALL players
 * (host + joiners) through the same flow.
 *
 * Gated on `<ConfigSetupGate requires="llm">` like the solo wizard: the
 * game can't start until every tier has a model assigned (#1351).
 */

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { GameViewport, ScreenFrame } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { ScrollArea } from "@mythxengine/glyphkit";
import { WorldSelectionStep } from "@/components/solo-wizard";
import { ConfigSetupGate } from "@/components/settings";

export default function MultiplayerWizardClient() {
  const router = useRouter();
  const [worldId, setWorldId] = useState<string | null>(null);
  const [worldName, setWorldName] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(async () => {
    if (!worldId) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const displayName = "Host";

      const createRes = await fetch("/api/sessions/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${worldName ?? "New"} Multiplayer Game`,
          displayName,
          worldPackId: worldId,
        }),
      });

      if (!createRes.ok) {
        const data = await createRes.json().catch(() => ({}));
        throw new Error(data.error || "Failed to create session");
      }

      const { sessionId } = await createRes.json();
      router.push(`/lobby/${sessionId}`);
    } catch (err) {
      setIsSubmitting(false);
      setError(err instanceof Error ? err.message : "Failed to create game");
    }
  }, [worldId, worldName, router]);

  return (
    <ConfigSetupGate requires="llm">
      <GameViewport maxWidth={1024} maxHeight={768} aspectRatio="4:3" frameVariant="simple">
        <ScreenFrame scanlines className="p-4">
          <div className="h-full flex flex-col gap-4">
            <PixelWindow
              title="NEW MULTIPLAYER GAME"
              variant="default"
              className="flex-shrink-0"
              headerAction={
                <Link
                  href="/play"
                  className="text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                  aria-label="Back to Play Hub"
                >
                  <Icon name="ui-arrow-left" size="sm" />
                </Link>
              }
            >
              <p className="font-pixel text-[9px] text-[var(--foreground-muted)]">
                Pick a world, then invite friends to the lobby.
              </p>
            </PixelWindow>

            <PixelWindow
              title="CHOOSE WORLD"
              variant="simple"
              className="flex-1 min-h-0"
              fillContent
            >
              <ScrollArea variant="pixel" className="h-full -m-4">
                <div className="p-4 pb-6">
                  {error && (
                    <div
                      className={cn(
                        pixelSurface,
                        "rounded-none p-4 mb-4 border-[var(--destructive)] bg-[var(--destructive)]/10"
                      )}
                    >
                      <p className="font-pixel text-[length:var(--typo-heading)] text-[var(--destructive)]">
                        {error}
                      </p>
                    </div>
                  )}
                  <WorldSelectionStep
                    selectedWorldId={worldId}
                    onSelect={(id, name) => {
                      setWorldId(id);
                      setWorldName(name);
                    }}
                  />
                </div>
              </ScrollArea>
            </PixelWindow>

            <PixelWindow variant="simple" className="flex-shrink-0">
              <div className="flex items-center justify-end p-2">
                <Button
                  onClick={handleSubmit}
                  disabled={!worldId || isSubmitting}
                  pixelFont
                  className="gap-2 bg-[var(--success)] text-[var(--success-foreground)]"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-3 h-3 border-2 border-[var(--success-foreground)] border-t-transparent rounded-none animate-pixel-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Icon name="ui-users" size="xs" aria-hidden />
                      Create Lobby
                    </>
                  )}
                </Button>
              </div>
            </PixelWindow>
          </div>
        </ScreenFrame>
      </GameViewport>
    </ConfigSetupGate>
  );
}
