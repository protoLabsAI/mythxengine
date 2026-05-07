"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { typo, pixelSurface } from "@/lib/styles";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EventTypes } from "@/server/eventBus/types";
import type { BusEvent } from "@/server/eventBus/types";

// ── Types ────────────────────────────────────────────────────────────────────

interface ActionOption {
  id: string;
  label: string;
  description?: string;
}

interface PlayerStatus {
  id: string;
  name: string;
  characterId?: string;
  controlType: string;
}

interface PlayerPromptData {
  prompt: string;
  options?: ActionOption[];
}

interface ActionRoundState {
  roundId: string;
  prompt: string;
  playerPrompts: Record<string, PlayerPromptData>;
  allowFreeText: boolean;
  timeoutSeconds: number;
  players: PlayerStatus[];
}

interface SubmissionStatus {
  playerId: string;
  characterName: string;
  controlType: string;
}

export interface ActionRoundProps {
  sessionId: string;
  playerId: string;
  characterName: string;
  /** Called when the round completes with all actions */
  onComplete: (
    actions: Array<{
      playerId: string;
      characterName: string;
      controlType: string;
      action: string;
      optionId?: string;
      reasoning?: string;
    }>
  ) => void;
  /** Called when the round starts (to disable other input) */
  onStart?: () => void;
  /**
   * Whether to show the countdown timer bar and {N}s text.
   * Default true (multiplayer). Pass false for solo play to remove artificial urgency.
   */
  showTimer?: boolean;
}

// ── Component ────────────────────────────────────────────────────────────────

export function ActionRound({
  sessionId,
  playerId,
  characterName,
  onComplete,
  onStart,
  showTimer = true,
}: ActionRoundProps) {
  const [roundState, setRoundState] = useState<ActionRoundState | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissions, setSubmissions] = useState<SubmissionStatus[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);
  const [timeExpired, setTimeExpired] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Track the current round ID to guard against stale events from prior rounds
  const currentRoundIdRef = useRef<string | null>(null);
  const { subscribe } = useEventBusContext();
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;

  // ── Resync on mount (catch rounds started before component mounted) ─────

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;

    fetch(`/api/sessions/${sessionId}/action-round`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.active || data.complete) return;
        // A round is already in progress — initialize state
        currentRoundIdRef.current = data.roundId;
        setRoundState({
          roundId: data.roundId,
          prompt: data.prompt,
          playerPrompts: data.playerPrompts ?? {},
          allowFreeText: data.allowFreeText,
          timeoutSeconds: data.timeoutSeconds,
          players: [
            ...(data.submittedPlayers ?? []).map(
              (p: { playerId: string; characterName: string; controlType: string }) => ({
                id: p.playerId,
                name: p.characterName,
                controlType: p.controlType,
              })
            ),
            ...(data.pendingPlayers ?? []).map(
              (p: { playerId: string; characterName: string; controlType: string }) => ({
                id: p.playerId,
                name: p.characterName,
                controlType: p.controlType,
              })
            ),
          ],
        });
        setSubmitted(false);
        // Populate already-submitted players from GET response
        setSubmissions(data.submittedPlayers ?? []);
        setSelectedOptionId(null);
        setCustomText("");
        setShowCustom(false);
        // Estimate remaining time from server startedAt (only when timer is enabled)
        if (showTimer) {
          const elapsed = Math.floor((Date.now() - data.startedAt) / 1000);
          const remaining = Math.max(0, data.timeoutSeconds - elapsed);
          setTimeRemaining(remaining);
          setTimeExpired(remaining <= 0);
        }
        onStartRef.current?.();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [sessionId, showTimer]);

  // ── Subscribe to action round events ─────────────────────────────────────

  useEffect(() => {
    if (!sessionId) return;

    const channel = `session:${sessionId}:interrupt`;
    const unsubscribe = subscribe(channel, (event: BusEvent) => {
      if (event.type === EventTypes.ACTION_ROUND_STARTED) {
        const payload = event.payload as ActionRoundState;
        // Update the tracked round ID whenever a new round starts
        currentRoundIdRef.current = payload.roundId;
        setRoundState(payload);
        setSubmitted(false);
        setSubmissions([]);
        setSelectedOptionId(null);
        setCustomText("");
        setShowCustom(false);
        if (showTimer) {
          setTimeRemaining(payload.timeoutSeconds);
        }
        setTimeExpired(false);
        onStartRef.current?.();
      } else if (event.type === EventTypes.ACTION_SUBMITTED) {
        const payload = event.payload as SubmissionStatus & { roundId: string };
        // Ignore events from a different round (stale or out-of-order)
        if (payload.roundId !== currentRoundIdRef.current) return;
        setSubmissions((prev) => {
          // Avoid duplicates
          if (prev.some((s) => s.playerId === payload.playerId)) return prev;
          return [...prev, payload];
        });
      } else if (event.type === EventTypes.ACTION_ROUND_COMPLETE) {
        const payload = event.payload as {
          roundId: string;
          actions: Array<{
            playerId: string;
            characterName: string;
            controlType: string;
            action: string;
            optionId?: string;
            reasoning?: string;
          }>;
        };
        // Ignore completion events from a different round
        if (payload.roundId !== currentRoundIdRef.current) return;
        currentRoundIdRef.current = null;
        onCompleteRef.current(payload.actions);
        setRoundState(null);
        setSubmitted(false);
        setSubmissions([]);
        setTimeRemaining(null);
        setTimeExpired(false);
      }
    });

    return unsubscribe;
  }, [sessionId, subscribe, showTimer]);

  // ── Countdown timer ──────────────────────────────────────────────────────

  const timerActive = timeRemaining !== null && timeRemaining > 0;
  useEffect(() => {
    if (!timerActive) return;

    timerRef.current = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev === null || prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          setTimeExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerActive]);

  // ── Submit handler ───────────────────────────────────────────────────────

  const handleSubmit = useCallback(async () => {
    if (!roundState || submitted || submitting || timeExpired) return;

    const response = showCustom ? customText.trim() : undefined;
    const optionId = selectedOptionId ?? undefined;

    if (!response && !optionId) return;

    const actionText =
      response ?? displayOptions?.find((o) => o.id === optionId)?.label ?? "Takes action";

    setSubmitting(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/action-round`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          playerId,
          characterName,
          response: actionText,
          optionId,
        }),
      });

      if (res.ok) {
        setSubmitted(true);
      } else {
        console.error("[ActionRound] Submit failed:", await res.text());
      }
    } catch (err) {
      console.error("[ActionRound] Submit error:", err);
    } finally {
      setSubmitting(false);
    }
  }, [
    roundState,
    submitted,
    submitting,
    timeExpired,
    showCustom,
    customText,
    selectedOptionId,
    sessionId,
    playerId,
    characterName,
  ]);

  // ── Nothing to render if no active round ─────────────────────────────────

  if (!roundState) return null;

  const totalPlayers = roundState.players.length;
  const submittedCount = submissions.length;
  const timerPercent =
    timeRemaining !== null && roundState.timeoutSeconds > 0
      ? (timeRemaining / roundState.timeoutSeconds) * 100
      : 100;

  // Per-player prompt resolution
  const myPromptData = roundState.playerPrompts[playerId];
  const isParticipant = !!myPromptData;
  const displayPrompt = myPromptData?.prompt ?? roundState.prompt;
  const displayOptions = myPromptData?.options;

  // Non-participant view — show scene context + waiting state
  if (!isParticipant) {
    return (
      <PixelMotion initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="my-3">
        <div className={cn(pixelSurface, "border-[var(--foreground-muted)]/40 p-4")}>
          <span className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
            {roundState.prompt}
          </span>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[length:var(--typo-title)]">{"\u23F3"}</span>
            <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
              Waiting for other party members to act...
            </span>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {roundState.players.map((player) => {
              const hasSubmitted = submissions.some((s) => s.playerId === player.id);
              return (
                <span
                  key={player.id}
                  className={cn(typo.secondary, "text-[var(--foreground-muted)]")}
                >
                  {hasSubmitted ? "\u2713" : "\u23F3"} {player.name}
                </span>
              );
            })}
          </div>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="my-3">
      <div className={cn(pixelSurface, "border-[var(--primary)]/60 overflow-hidden")}>
        {/* Timer bar — hidden in solo mode */}
        {showTimer && (
          <div className="h-1 bg-[var(--surface-elevated)]">
            <div
              className={cn(
                "h-full transition-all duration-1000 ease-linear",
                timerPercent > 30
                  ? "bg-[var(--primary)]"
                  : timerPercent > 10
                    ? "bg-[var(--warning)]"
                    : "bg-[var(--error)]"
              )}
              style={{ width: `${timerPercent}%` }}
            />
          </div>
        )}

        <div className="p-4">
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <span className={cn(typo.label, "tracking-wider text-[var(--primary)]")}>
              Party Action
            </span>
            {showTimer && timeRemaining !== null && (
              <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
                {timeRemaining}s
              </span>
            )}
          </div>

          {/* Scene context + personal prompt */}
          <div className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground-muted)] mb-2 italic">
            {roundState.prompt}
          </div>
          <div className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] mb-4">
            {displayPrompt}
          </div>

          {/* Player status indicators */}
          <div className="flex flex-wrap gap-2 mb-4">
            {roundState.players.map((player) => {
              const hasSubmitted = submissions.some((s) => s.playerId === player.id);
              const isMe = player.id === playerId;
              return (
                <div
                  key={player.id}
                  className={cn(
                    "flex items-center gap-1 px-2 py-0.5 border",
                    hasSubmitted
                      ? "border-[var(--success)]/50 bg-[var(--success)]/10"
                      : "border-[var(--foreground-muted)]/20 bg-[var(--surface)]"
                  )}
                >
                  <span className="text-[length:var(--typo-label)]">
                    {hasSubmitted ? "\u2713" : "\u23F3"}
                  </span>
                  <span
                    className={cn(
                      typo.secondary,
                      isMe ? "text-[var(--primary)]" : "text-[var(--foreground-muted)]"
                    )}
                  >
                    {player.name}
                    {player.controlType === "ai" && " (AI)"}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Submission count */}
          <div className={cn(typo.secondary, "text-[var(--foreground-muted)] mb-3")}>
            {submittedCount} / {totalPlayers} decided
          </div>

          {/* Input area — only show for current player if not yet submitted */}
          {!submitted ? (
            <div className="space-y-3">
              {/* Option buttons */}
              {displayOptions && displayOptions.length > 0 && (
                <div className="flex flex-col gap-1">
                  {displayOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setSelectedOptionId(option.id);
                        setShowCustom(false);
                        setCustomText("");
                      }}
                      disabled={submitting || timeExpired}
                      className={cn(
                        "w-full text-left px-3 py-2 border rounded-none transition-colors",
                        "flex items-start gap-2",
                        selectedOptionId === option.id
                          ? "border-[var(--accent)] bg-[var(--accent)]/10"
                          : "border-[var(--foreground-muted)]/20 bg-[var(--surface)] hover:border-[var(--accent)]/40"
                      )}
                    >
                      <div
                        className={cn(
                          "w-3 h-3 rounded-none border flex-shrink-0 mt-0.5 flex items-center justify-center",
                          selectedOptionId === option.id
                            ? "border-[var(--accent)] bg-[var(--accent)]"
                            : "border-[var(--foreground-muted)]/40"
                        )}
                      >
                        {selectedOptionId === option.id && (
                          <div className="w-1.5 h-1.5 rounded-none bg-white" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-snug">
                          {option.label}
                        </div>
                        {option.description && (
                          <p className="text-[11px] text-[var(--foreground-muted)] mt-0.5 leading-tight">
                            {option.description}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Free text input */}
              {roundState.allowFreeText && (
                <div className="space-y-1">
                  <div className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-snug px-1">
                    Type your own action
                  </div>
                  <Input
                    variant="pixel"
                    value={customText}
                    onChange={(e) => {
                      setCustomText(e.target.value);
                      if (e.target.value) {
                        setShowCustom(true);
                        setSelectedOptionId(null);
                      } else {
                        setShowCustom(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && customText.trim()) {
                        e.preventDefault();
                        handleSubmit();
                      }
                    }}
                    onFocus={() => {
                      setShowCustom(true);
                      setSelectedOptionId(null);
                    }}
                    placeholder="What does your character do?"
                    className="flex-1 text-[length:var(--typo-label)] h-7"
                    disabled={submitting || timeExpired}
                  />
                </div>
              )}

              {/* Submit button */}
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="pixel"
                  size="sm"
                  pixelFont
                  disabled={
                    timeExpired ||
                    submitting ||
                    (!selectedOptionId && !(showCustom && customText.trim()))
                  }
                  onClick={handleSubmit}
                  className="h-7 text-[10px] px-4"
                >
                  {timeExpired ? "Time's up" : submitting ? "Submitting..." : "Act"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-2">
              <span className={cn(typo.bodyPixel, "text-[var(--success)]")}>
                Action submitted. Waiting for others...
              </span>
            </div>
          )}
        </div>
      </div>
    </PixelMotion>
  );
}
