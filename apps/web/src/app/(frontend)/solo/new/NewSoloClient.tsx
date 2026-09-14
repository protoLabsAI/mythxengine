"use client";

import { sessionPlayHref } from "@/lib/flags";
import { useReducer, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PixelButton } from "@mythxengine/glyphkit/motion";
import { Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { AppShell, AppBar } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { ScrollArea } from "@/components/ui";
import { ConfigSetupGate } from "@/components/settings";
import {
  WizardProgress,
  WorldSelectionStep,
  ArchetypeSelectionStep,
  CharacterNameStep,
  PartyConfigStep,
  wizardReducer,
  initialWizardState,
  canProceed,
  useNameSuggestions,
  type WizardStep,
  type PlaystyleOption,
} from "@/components/solo-wizard";

const LOCAL_COMPANION_NAMES = ["Rook", "Jinx", "Dutch", "Vex", "Sparks", "Thorn"];

/**
 * NewSoloClient - Multi-step wizard for creating solo play sessions
 *
 * Steps:
 * 1. World Selection - Choose a world pack
 * 2. Archetype Selection - Choose a character class
 * 3. Character Name - Name your character (with name suggestions)
 * 4. Party Configuration - Optional AI companions
 *
 * Name suggestions are a model call each, so the wizard owns the one
 * request per (world, archetype) and step 3 only renders it; the submit
 * fills blank names from that same request instead of asking again.
 */
export default function NewSoloClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, dispatch] = useReducer(wizardReducer, initialWizardState);
  const {
    suggestions: nameSuggestions,
    refresh: refreshNameSuggestions,
    settled: settledNameSuggestions,
  } = useNameSuggestions({
    worldId: state.worldId,
    archetypeId: state.archetypeId,
    enabled: state.step === 3,
  });

  // Pre-select world from query param (e.g., /solo/new?worldId=abc)
  const preselectedRef = useRef(false);
  useEffect(() => {
    if (preselectedRef.current) return;
    const worldId = searchParams.get("worldId");
    if (worldId && !state.worldId) {
      preselectedRef.current = true;
      // Fetch world name for display
      fetch(`/api/worlds/${worldId}/archetypes`)
        .then((r) => (r.ok ? fetch(`/api/worlds`).then((r2) => r2.json()) : null))
        .then((data) => {
          if (!data?.worlds) return;
          const world = data.worlds.find((w: { id: string }) => w.id === worldId);
          if (world) {
            dispatch({ type: "SELECT_WORLD", worldId, worldName: world.name });
            dispatch({ type: "NEXT" });
          }
        })
        .catch(() => {});
    }
  }, [searchParams, state.worldId]);

  // Navigation handlers
  const handleNext = useCallback(() => {
    if (canProceed(state)) {
      dispatch({ type: "NEXT" });
    }
  }, [state]);

  const handleBack = useCallback(() => {
    dispatch({ type: "BACK" });
  }, []);

  const handleStepClick = useCallback(
    (step: WizardStep) => {
      if (state.isSubmitting) return;
      dispatch({ type: "GO_TO_STEP", step });
    },
    [state.isSubmitting]
  );

  // Selection handlers
  const handleWorldSelect = useCallback((worldId: string, worldName: string) => {
    dispatch({ type: "SELECT_WORLD", worldId, worldName });
  }, []);

  const handleArchetypeSelect = useCallback((archetypeId: string, archetypeName: string) => {
    dispatch({ type: "SELECT_ARCHETYPE", archetypeId, archetypeName });
  }, []);

  const handleNameChange = useCallback((name: string) => {
    dispatch({ type: "SET_NAME", name });
  }, []);

  const handleToggleParty = useCallback((enabled: boolean) => {
    dispatch({ type: "TOGGLE_PARTY", enabled });
  }, []);

  const handleAddPartyMember = useCallback((archetypeId: string, archetypeName: string) => {
    dispatch({ type: "ADD_PARTY_MEMBER", archetypeId, archetypeName });
  }, []);

  const handleRemovePartyMember = useCallback((archetypeId: string) => {
    dispatch({ type: "REMOVE_PARTY_MEMBER", archetypeId });
  }, []);

  const handleSetPartyMemberName = useCallback((archetypeId: string, name: string) => {
    dispatch({ type: "SET_PARTY_MEMBER_NAME", archetypeId, name });
  }, []);

  const handleSetPartyMemberPlaystyle = useCallback(
    (archetypeId: string, playstyle: PlaystyleOption) => {
      dispatch({ type: "SET_PARTY_MEMBER_PLAYSTYLE", archetypeId, playstyle });
    },
    []
  );

  // Submit handler
  const handleSubmit = useCallback(async () => {
    if (!state.worldId || !state.archetypeId) {
      return;
    }

    dispatch({ type: "SUBMIT_START" });

    try {
      // Fill blank names from the name step's suggestions. This waits for
      // a request still in flight but never starts one — every request is
      // a model call, and the name step already made it (#722).
      let playerName = state.characterName.trim();
      const partyNamesNeeded = state.aiParty.enabled
        ? state.aiParty.members.filter((m) => !m.customName?.trim()).length
        : 0;
      const totalNamesNeeded = (playerName ? 0 : 1) + partyNamesNeeded;
      const takenNames = new Set<string>();
      if (playerName) takenNames.add(playerName.toLowerCase());
      for (const member of state.aiParty.members) {
        const customName = member.customName?.trim();
        if (customName) takenNames.add(customName.toLowerCase());
      }
      let names: string[] = [];

      if (totalNamesNeeded > 0) {
        const settledNames = await settledNameSuggestions();
        // The suggestion owner cancels when this wizard unmounts or the
        // selected world/archetype is abandoned. Do not let an interrupted
        // submit resume into mutating session requests with fallback names.
        if (settledNames === null) return;
        // Skip suggestions the player already used for someone else
        names = settledNames.filter((name) => !takenNames.has(name.toLowerCase()));
        if (!playerName && names[0]) {
          playerName = names.shift() ?? "";
          takenNames.add(playerName.toLowerCase());
        }
        // The player's documented blank-name fallback remains their class.
        if (!playerName) {
          playerName = state.archetypeName ?? "Adventurer";
          takenNames.add(playerName.toLowerCase());
        }
      }

      // Resolve companion names without mutating reducer state. Suggestions
      // are preferred, followed by stable local names; a player who changes
      // class and jumps straight to Party must not create a companion whose
      // display name is merely that companion's class name (#739).
      const partyNames = new Map<string, string>();
      for (const [index, member] of state.aiParty.members.entries()) {
        let name = member.customName?.trim() ?? "";
        while (!name && names.length > 0) {
          const candidate = names.shift()?.trim() ?? "";
          if (candidate && !takenNames.has(candidate.toLowerCase())) name = candidate;
        }
        if (!name) {
          name =
            LOCAL_COMPANION_NAMES.find((candidate) => !takenNames.has(candidate.toLowerCase())) ??
            `Companion ${index + 1}`;
        }
        takenNames.add(name.toLowerCase());
        partyNames.set(member.archetypeId, name);
      }
      // Generate session ID with fallback for older browsers
      let sessionId: string;
      try {
        sessionId = crypto.randomUUID();
      } catch {
        // Fallback: generate a simple UUID v4
        sessionId = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
      }

      // Create session (skip if already exists from world gen)
      const sessionResponse = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          name: `${playerName}'s Adventure`,
          worldPackId: state.worldId,
        }),
      });

      if (!sessionResponse.ok) {
        const errorData = await sessionResponse.json().catch(() => ({}));
        // Session may already exist from world gen — that's fine
        if (!errorData.error?.includes("already exists")) {
          throw new Error(errorData.error || "Failed to create session");
        }
      }

      // Character creates MUST be serial. The /characters POST handler
      // does read-modify-write on session.characters, and concurrent
      // requests would last-write-wins each other's records — the
      // wizard would silently land in the session with only one of N
      // characters present.
      const playerResult = await fetch(`/api/sessions/${sessionId}/characters`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: playerName,
          archetypeId: state.archetypeId,
          isPlayer: true,
        }),
      });
      if (!playerResult.ok) {
        const errorData = await playerResult.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to create character");
      }

      const partyResults: Array<{ ok: boolean; member: { archetypeName: string } }> = [];
      if (state.aiParty.enabled && state.aiParty.members.length > 0) {
        for (const member of state.aiParty.members) {
          const aiName = partyNames.get(member.archetypeId) ?? "Companion";
          const res = await fetch(`/api/sessions/${sessionId}/characters`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: aiName,
              archetypeId: member.archetypeId,
              isPlayer: false,
              playstyle: member.playstyle || "tactical",
            }),
          });
          partyResults.push({ ok: res.ok, member });
        }
      }

      // Mint a session cookie so the session page knows we're the host
      const playerData = await playerResult.json().catch(() => null);
      if (playerData?.characterId) {
        // Issue server-side session token (httpOnly cookie)
        await fetch(`/api/sessions/${sessionId}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId: playerData.characterId }),
        });
        // Keep sessionStorage as non-critical display cache
        sessionStorage.setItem(`session:${sessionId}:displayName`, playerName || "Adventurer");
      }

      for (const r of partyResults) {
        if (!r.ok) {
          console.error(`Failed to create party member ${r.member.archetypeName}`);
        }
      }

      dispatch({ type: "SUBMIT_SUCCESS" });

      // Redirect to the new session
      // Frame loop flag on → the wizard lands on the new play surface.
      router.push(sessionPlayHref(sessionId));
    } catch (err) {
      console.error("[NewSoloClient] Submit error:", err);
      dispatch({
        type: "SUBMIT_ERROR",
        error: err instanceof Error ? err.message : "Failed to start session",
      });
    }
  }, [state, router, settledNameSuggestions]);

  // Determine if we can proceed
  const canContinue = canProceed(state);
  const isLastStep = state.step === 4;

  return (
    <AppShell withSettings>
      <AppBar
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Play", href: "/play" },
          { label: "New Solo Adventure" },
        ]}
      />
      <ConfigSetupGate requires="llm">
        <main className="flex-1 min-h-0 overflow-hidden p-3 flex flex-col gap-3">
          {/* Wizard progress — slim inline strip rather than a full
            PixelWindow. The step content is the focus of this view;
            the progress indicator just orients the user without
            stealing vertical real-estate. */}
          <div
            className={cn("flex-shrink-0 px-3 py-2", "border-b-2 border-(--foreground-muted)/20")}
            aria-label="Wizard progress"
          >
            <WizardProgress
              state={state}
              onStepClick={state.isSubmitting ? undefined : handleStepClick}
            />
          </div>

          {/* Main Content */}
          <PixelWindow
            title={
              state.step === 1
                ? "CHOOSE WORLD"
                : state.step === 2
                  ? "SELECT CLASS"
                  : state.step === 3
                    ? "NAME CHARACTER"
                    : "CONFIGURE PARTY"
            }
            variant="simple"
            className="flex-1 min-h-0"
            fillContent
          >
            <ScrollArea variant="pixel" className="h-full -m-4">
              <div className="p-4 pb-6">
                {/* Error display */}
                {state.error && (
                  <div
                    className={cn(
                      pixelSurface,
                      "rounded-none p-4 mb-4",
                      "border-(--destructive) bg-(--destructive)/10"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <Icon name="ui-close" size="md" className="text-(--destructive)" />
                      <div className="flex-1">
                        <p className="font-pixel text-[length:var(--typo-heading)] text-(--destructive)">
                          {state.error}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => dispatch({ type: "CLEAR_ERROR" })}
                        className="text-(--destructive) hover:text-(--destructive)/70"
                        aria-label="Dismiss error"
                      >
                        <Icon name="ui-close" size="sm" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Step content */}
                {state.step === 1 && (
                  <WorldSelectionStep
                    selectedWorldId={state.worldId}
                    onSelect={handleWorldSelect}
                  />
                )}

                {state.step === 2 && state.worldId && (
                  <ArchetypeSelectionStep
                    worldId={state.worldId}
                    selectedArchetypeId={state.archetypeId}
                    onSelect={handleArchetypeSelect}
                  />
                )}

                {state.step === 3 && (
                  <CharacterNameStep
                    characterName={state.characterName}
                    onNameChange={handleNameChange}
                    worldName={state.worldName}
                    archetypeName={state.archetypeName}
                    suggestions={nameSuggestions}
                    onRefreshSuggestions={refreshNameSuggestions}
                  />
                )}

                {state.step === 4 && state.worldId && state.archetypeId && (
                  <PartyConfigStep
                    worldId={state.worldId}
                    playerArchetypeId={state.archetypeId}
                    partyEnabled={state.aiParty.enabled}
                    partyMembers={state.aiParty.members}
                    onToggleParty={handleToggleParty}
                    onAddMember={handleAddPartyMember}
                    onRemoveMember={handleRemovePartyMember}
                    onSetMemberName={handleSetPartyMemberName}
                    onSetMemberPlaystyle={handleSetPartyMemberPlaystyle}
                  />
                )}
              </div>
            </ScrollArea>
          </PixelWindow>

          {/* Navigation Footer */}
          <PixelWindow variant="simple" className="flex-shrink-0">
            <div className="flex items-center justify-between p-2">
              <PixelButton
                onClick={handleBack}
                disabled={state.step === 1 || state.isSubmitting}
                className={cn(
                  "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                  "border-2 rounded-none",
                  "inline-flex items-center gap-2",
                  state.step === 1
                    ? "bg-(--surface) text-(--foreground-muted) border-(--foreground-muted)/30 cursor-not-allowed"
                    : "bg-(--surface) text-(--foreground) border-(--foreground-muted)/30 hover:border-(--foreground-muted)"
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
                    "bg-(--success) text-(--success-foreground)",
                    "border-2 border-(--success)",
                    "rounded-none",
                    "inline-flex items-center gap-2",
                    state.isSubmitting && "opacity-70 cursor-not-allowed"
                  )}
                >
                  {state.isSubmitting ? (
                    <>
                      <div className="w-3 h-3 border-2 border-(--success-foreground) border-t-transparent rounded-none animate-pixel-spin" />
                      Starting...
                    </>
                  ) : (
                    <>
                      <Icon name="ui-play" size="xs" aria-hidden />
                      Start Adventure
                    </>
                  )}
                </PixelButton>
              ) : (
                <PixelButton
                  onClick={handleNext}
                  disabled={!canContinue}
                  className={cn(
                    "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                    "border-2 rounded-none",
                    "inline-flex items-center gap-2",
                    canContinue
                      ? "bg-(--primary) text-(--primary-foreground) border-(--primary)"
                      : "bg-(--surface) text-(--foreground-muted) border-(--foreground-muted)/30 cursor-not-allowed"
                  )}
                >
                  Next
                  <Icon name="ui-arrow-right" size="xs" aria-hidden />
                </PixelButton>
              )}
            </div>
          </PixelWindow>
        </main>
      </ConfigSetupGate>
    </AppShell>
  );
}
