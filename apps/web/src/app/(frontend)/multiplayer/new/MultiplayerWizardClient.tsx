"use client";

/**
 * MultiplayerWizardClient — wizard for creating a multiplayer game session.
 *
 * Steps:
 * 1. World Selection — reuses WorldSelectionStep from solo wizard
 * 2. Host Character — pick archetype + name
 * 3. Create → issues cookie, creates session + character, redirects to lobby
 */

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { GameViewport, ScreenFrame } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { ScrollArea } from "@/components/ui";
import {
  WorldSelectionStep,
  ArchetypeSelectionStep,
  CharacterNameStep,
} from "@/components/solo-wizard";

type Step = 1 | 2 | 3;

interface WizardState {
  step: Step;
  worldId: string | null;
  worldName: string | null;
  archetypeId: string | null;
  archetypeName: string | null;
  characterName: string;
  isSubmitting: boolean;
  error: string | null;
}

const initialState: WizardState = {
  step: 1,
  worldId: null,
  worldName: null,
  archetypeId: null,
  archetypeName: null,
  characterName: "",
  isSubmitting: false,
  error: null,
};

export default function MultiplayerWizardClient() {
  const router = useRouter();
  const [state, setState] = useState<WizardState>(initialState);

  const canProceed =
    (state.step === 1 && !!state.worldId) ||
    (state.step === 2 && !!state.archetypeId) ||
    state.step === 3;

  const handleNext = useCallback(() => {
    if (!canProceed) return;
    setState((s) => ({ ...s, step: Math.min(s.step + 1, 3) as Step }));
  }, [canProceed]);

  const handleBack = useCallback(() => {
    setState((s) => ({ ...s, step: Math.max(s.step - 1, 1) as Step }));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!state.worldId || !state.archetypeId) return;

    setState((s) => ({ ...s, isSubmitting: true, error: null }));

    try {
      const playerName = state.characterName.trim() || state.archetypeName || "Host";

      // 1. Create multiplayer session (sets cookie for GM)
      const createRes = await fetch("/api/sessions/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${playerName}'s Multiplayer Game`,
          displayName: playerName,
          worldPackId: state.worldId,
        }),
      });

      if (!createRes.ok) {
        const data = await createRes.json().catch(() => ({}));
        throw new Error(data.error || "Failed to create session");
      }

      const { sessionId } = await createRes.json();

      // 2. Create the host's character (isPlayer=false to avoid duplicate
      //    player record — the GM player already exists from step 1)
      const charRes = await fetch(`/api/sessions/${sessionId}/characters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: playerName,
          archetypeId: state.archetypeId,
          isPlayer: false,
        }),
      });

      if (!charRes.ok) {
        const data = await charRes.json().catch(() => ({}));
        throw new Error(data.error || "Failed to create character");
      }

      // 3. Link character to the GM player record and re-issue cookie
      const charData = await charRes.json().catch(() => null);
      if (charData?.characterId) {
        const identityRes = await fetch("/api/session-identity");
        if (identityRes.ok) {
          const identity = await identityRes.json();
          // Retry once on 404 (dev server may need to compile the route)
          for (let attempt = 0; attempt < 2; attempt++) {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 1000));
            const assignRes = await fetch(`/api/sessions/${sessionId}/assign-character`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                playerId: identity.playerId,
                characterId: charData.characterId,
              }),
            });
            if (assignRes.ok) break;
          }
        }
      }

      // 4. Redirect to lobby
      router.push(`/lobby/${sessionId}`);
    } catch (err) {
      setState((s) => ({
        ...s,
        isSubmitting: false,
        error: err instanceof Error ? err.message : "Failed to create game",
      }));
    }
  }, [state, router]);

  const isLastStep = state.step === 3;
  const stepTitle =
    state.step === 1 ? "CHOOSE WORLD" : state.step === 2 ? "SELECT CLASS" : "NAME CHARACTER";

  return (
    <GameViewport maxWidth={1024} maxHeight={768} aspectRatio="4:3" frameVariant="simple">
      <ScreenFrame scanlines className="p-4">
        <div className="h-full flex flex-col gap-4">
          {/* Header */}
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
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((s) => (
                <div
                  key={s}
                  className={cn(
                    "h-1.5 flex-1 rounded-none",
                    s <= state.step ? "bg-[var(--primary)]" : "bg-[var(--foreground-muted)]/20"
                  )}
                />
              ))}
            </div>
          </PixelWindow>

          {/* Content */}
          <PixelWindow title={stepTitle} variant="simple" className="flex-1 min-h-0" fillContent>
            <ScrollArea variant="pixel" className="h-full -m-4">
              <div className="p-4 pb-6">
                {state.error && (
                  <div
                    className={cn(
                      pixelSurface,
                      "rounded-none p-4 mb-4 border-[var(--destructive)] bg-[var(--destructive)]/10"
                    )}
                  >
                    <p className="font-pixel text-[length:var(--typo-heading)] text-[var(--destructive)]">
                      {state.error}
                    </p>
                  </div>
                )}

                {state.step === 1 && (
                  <WorldSelectionStep
                    selectedWorldId={state.worldId}
                    onSelect={(worldId, worldName) =>
                      setState((s) => ({ ...s, worldId, worldName }))
                    }
                  />
                )}

                {state.step === 2 && state.worldId && (
                  <ArchetypeSelectionStep
                    worldId={state.worldId}
                    selectedArchetypeId={state.archetypeId}
                    onSelect={(archetypeId, archetypeName) =>
                      setState((s) => ({ ...s, archetypeId, archetypeName }))
                    }
                  />
                )}

                {state.step === 3 && (
                  <CharacterNameStep
                    characterName={state.characterName}
                    onNameChange={(name) => setState((s) => ({ ...s, characterName: name }))}
                    worldName={state.worldName}
                    archetypeName={state.archetypeName}
                    worldId={state.worldId}
                    archetypeId={state.archetypeId}
                  />
                )}
              </div>
            </ScrollArea>
          </PixelWindow>

          {/* Footer */}
          <PixelWindow variant="simple" className="flex-shrink-0">
            <div className="flex items-center justify-between p-2">
              <PixelButton
                onClick={handleBack}
                disabled={state.step === 1 || state.isSubmitting}
                className={cn(
                  "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                  "border-2 rounded-none inline-flex items-center gap-2",
                  state.step === 1
                    ? "bg-[var(--surface)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 cursor-not-allowed"
                    : "bg-[var(--surface)] text-[var(--foreground)] border-[var(--foreground-muted)]/30 hover:border-[var(--foreground-muted)]"
                )}
              >
                <Icon name="ui-arrow-left" size="xs" aria-hidden />
                Back
              </PixelButton>

              {isLastStep ? (
                <PixelButton
                  onClick={handleSubmit}
                  disabled={state.isSubmitting}
                  className={cn(
                    "px-6 py-2 font-pixel text-[length:var(--typo-body)]",
                    "bg-[var(--success)] text-[var(--success-foreground)]",
                    "border-2 border-[var(--success)] rounded-none",
                    "inline-flex items-center gap-2",
                    state.isSubmitting && "opacity-70 cursor-not-allowed"
                  )}
                >
                  {state.isSubmitting ? (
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
                </PixelButton>
              ) : (
                <PixelButton
                  onClick={handleNext}
                  disabled={!canProceed}
                  className={cn(
                    "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                    "border-2 rounded-none inline-flex items-center gap-2",
                    canProceed
                      ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]"
                      : "bg-[var(--surface)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 cursor-not-allowed"
                  )}
                >
                  Next
                  <Icon name="ui-arrow-right" size="xs" aria-hidden />
                </PixelButton>
              )}
            </div>
          </PixelWindow>
        </div>
      </ScreenFrame>
    </GameViewport>
  );
}
