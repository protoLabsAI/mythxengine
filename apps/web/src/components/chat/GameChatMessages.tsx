"use client";

import React, { useRef, useEffect, useCallback, useState } from "react";
import type { UIMessage } from "ai";
import { isToolUIPart, isTextUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";

// Display card components
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { TestOutcomeCard } from "@/components/game-events/TestOutcomeCard";
import type { TestOutcomeCardProps } from "@/components/game-events/TestOutcomeCard";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";
import type { AttackResultCardProps } from "@/components/game-events/AttackResultCard";
import { CharacterUpdateCard } from "@/components/game-events/CharacterUpdateCard";
import { StressChangeCard } from "@/components/game-events/StressChangeCard";
import { ClockTickCard } from "@/components/game-events/ClockTickCard";
import { RestResultCard, type CharacterRestDisplay } from "@/components/game-events/RestResultCard";
import type { RestResultCardProps } from "@/components/game-events/RestResultCard";
import { InventoryChangeCard } from "@/components/game-events/InventoryChangeCard";
import { ImageCard } from "@/components/game-events/ImageCard";
import { PrivateRevealCard } from "@/components/game-events/PrivateRevealCard";
import { LeadRevealCard } from "@/components/game-events/LeadRevealCard";
import { TimePassCard } from "@/components/game-events/TimePassCard";
import { LocationChangeCard } from "@/components/game-events/LocationChangeCard";
import { RelationshipChangeCard } from "@/components/game-events/RelationshipChangeCard";
import { SceneFrameCard } from "@/components/game-events/SceneFrameCard";
import type { SceneFrameCardProps } from "@/components/game-events/SceneFrameCard";

// Interactive stage/form components
import { DialogueStage } from "@/components/stage/DialogueStage";
import { ShopStage } from "@/components/stage/ShopStage";
import { CombatActionForm } from "@/components/interrupts/forms/CombatActionForm";
import { PlayerActionForm } from "@/components/interrupts/forms/PlayerActionForm";
import { ConfirmationForm } from "@/components/interrupts/forms/ConfirmationForm";
import type {
  DialogueContent,
  ShopItemDisplay,
  PlayerInventoryItem,
  ShopContent,
} from "@/components/stage/types";
import type { InterruptRequest } from "@/components/interrupts/types";
import { ActionRound } from "@/components/multiplayer/ActionRound";
import { useGameState } from "@/contexts/GameStateContext";
import { useNpcPortrait } from "@/hooks/useNpcPortrait";
import { useSessionNpcPortrait } from "@/hooks/useSessionNpcPortrait";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface GameChatMessagesProps {
  /** AI SDK messages to render */
  messages: UIMessage[];
  /** Whether the agent is currently streaming */
  isStreaming: boolean;
  /** Provide tool output for interactive tools (dialogue, shop, etc.) */
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** Whether the input should be disabled (active interactive tool) */
  onInteractiveStateChange?: (hasActiveInteraction: boolean) => void;
  /** Session ID — enables EventBus-driven PLAYER_INPUT_REQUESTED inline forms */
  sessionId?: string;
  /** When true, interactive tool cards are suppressed (for multiplayer joiners) */
  readOnly?: boolean;
}

// ─── Player Input Request State ─────────────────────────────────────────────

interface PendingInputRequest {
  /** Player ID the request targets */
  playerId: string;
  /** Player display name */
  playerName: string;
  /** Prompt text shown to the player */
  prompt: string;
  /** Optional preset choices */
  choices?: string[];
}

// Payload shape emitted by the request_player_input tool
interface PlayerInputRequestedPayload {
  player: { id: string; name: string };
  pendingAction: { prompt: string; choices?: string[]; context?: string; requestedAt: string };
}

// Type for the args on tool parts (they come as unknown from AI SDK)
type ToolArgs = Record<string, unknown>;

// ─── Tool State Helpers ─────────────────────────────────────────────────────

/** Check if a tool part is still loading (input not yet fully available) */
function isToolLoading(state: string): boolean {
  return state === "input-streaming";
}

/** Check if a tool part has completed execution (output available) */
function isToolComplete(state: string): boolean {
  return state === "output-available" || state === "output-error" || state === "output-denied";
}

/** Map tool invocation state to card status */
function toCardStatus(state: string): "executing" | "complete" {
  if (isToolLoading(state)) return "executing";
  return "complete";
}

// ─── User Message ───────────────────────────────────────────────────────────

function UserBubble({ content }: { content: string }) {
  if (!content.trim()) return null;

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-end"
    >
      <div className="max-w-[85%] border-2 border-[var(--primary)]/40 bg-[var(--primary)]/15 rounded-none">
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--primary)]/20 tracking-wider text-[var(--primary)]"
          )}
        >
          You
        </div>
        <div className="px-3 py-2">
          <p className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">
            {content}
          </p>
        </div>
      </div>
    </PixelMotion>
  );
}

// ─── Assistant Text ─────────────────────────────────────────────────────────

/**
 * Thumbs widget for rating a narrator response. Posts to /api/training/rate
 * which emits PLAYER_RATED → the gameplay-event sink → reward attacher
 * back-fills `was_thumbed` on the matching row. Only renders when we have
 * the message id + sessionId to attribute the rating to.
 *
 * UX: hover-reveal so it doesn't clutter the chat. Re-clicking the active
 * thumb clears it (score=0). Clicking the opposite thumb flips. Network
 * call is fire-and-forget — we don't block the UI on the response.
 */
function ThumbsWidget({ messageId, sessionId }: { messageId: string; sessionId: string }) {
  const [score, setScore] = React.useState<-1 | 0 | 1>(0);

  const rate = React.useCallback(
    (next: -1 | 1) => {
      const newScore: -1 | 0 | 1 = score === next ? 0 : next;
      setScore(newScore);
      void fetch("/api/training/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rated_event_id: messageId,
          score: newScore,
          sessionId,
        }),
      }).catch(() => {
        // Best-effort — training signals should never break the UX.
      });
    },
    [score, messageId, sessionId]
  );

  return (
    <div className="flex gap-1 mt-2 justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
      <button
        type="button"
        onClick={() => rate(1)}
        title="Good response"
        aria-label="Thumbs up"
        aria-pressed={score === 1}
        className={cn(
          "font-pixel text-[length:var(--typo-label)] px-1.5 py-0.5 border-2 rounded-none transition-colors",
          score === 1
            ? "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success)]"
            : "bg-transparent text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 hover:border-[var(--success)] hover:text-[var(--success)]"
        )}
      >
        ▲
      </button>
      <button
        type="button"
        onClick={() => rate(-1)}
        title="Poor response"
        aria-label="Thumbs down"
        aria-pressed={score === -1}
        className={cn(
          "font-pixel text-[length:var(--typo-label)] px-1.5 py-0.5 border-2 rounded-none transition-colors",
          score === -1
            ? "bg-[var(--destructive)] text-[var(--destructive-foreground)] border-[var(--destructive)]"
            : "bg-transparent text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 hover:border-[var(--destructive)] hover:text-[var(--destructive)]"
        )}
      >
        ▼
      </button>
    </div>
  );
}

function AssistantTextBubble({
  content,
  messageId,
  sessionId,
}: {
  content: string;
  messageId?: string;
  sessionId?: string;
}) {
  if (!content.trim()) return null;

  const showThumbs = Boolean(messageId && sessionId);

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-start"
    >
      <div className="max-w-[85%] border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] rounded-none group">
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--accent)]/15 tracking-wider text-[var(--accent)]"
          )}
        >
          Game Master
        </div>
        <div className="px-3 py-2">
          <div
            className={cn(
              // Body text — respects the user's font scale.
              "text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)]",
              // Paragraph spacing.
              "[&_p]:mb-2 [&_p:last-child]:mb-0",
              // Inline emphasis.
              "[&_strong]:text-[var(--accent)] [&_em]:text-[var(--foreground-secondary)]",
              // Heading scale — `text-[length:var(--typo-X)]` so each heading
              // size also reacts to the S/M/L picker. Headings stay
              // mixed-case (no `typo.heading` helper, which would
              // uppercase agent-written titles like "Outside the Tavern").
              "[&_h1]:text-[length:var(--typo-title)] [&_h1]:font-pixel [&_h1]:text-[var(--accent)] [&_h1]:mb-2",
              "[&_h2]:text-[length:var(--typo-heading)] [&_h2]:font-pixel [&_h2]:text-[var(--accent)] [&_h2]:mb-1",
              "[&_h3]:text-[length:var(--typo-label)] [&_h3]:font-pixel [&_h3]:text-[var(--accent)]",
              // Block elements.
              "[&_hr]:border-[var(--primary)]/30 [&_hr]:my-3",
              "[&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:mb-1",
              "[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent)]/40 [&_blockquote]:pl-3 [&_blockquote]:italic",
              "[&_code]:bg-[var(--surface)]/50 [&_code]:px-1 [&_code]:font-pixel [&_code]:text-[length:var(--typo-label)]"
            )}
          >
            <ReactMarkdown>{content}</ReactMarkdown>
          </div>
          {showThumbs && <ThumbsWidget messageId={messageId!} sessionId={sessionId!} />}
        </div>
      </div>
    </PixelMotion>
  );
}

// ─── Typing Indicator ───────────────────────────────────────────────────────

function TypingIndicator() {
  return (
    <PixelMotion initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
      <div className="bg-[var(--surface-elevated)] border-2 border-[var(--accent)]/30 rounded-none px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className={cn(typo.label, "text-[var(--accent)] mr-1")}>GM</span>
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "250ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "500ms" }}
          />
        </div>
      </div>
    </PixelMotion>
  );
}

// ─── Generic Tool Loading ───────────────────────────────────────────────────

function GenericToolLoading({ name }: { name: string }) {
  return (
    <PixelMotion
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none"
    >
      <div className="flex items-center gap-2">
        <div className="w-4 h-4 border-2 border-[var(--accent)] border-t-transparent rounded-none animate-pixel-spin" />
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
          {name}...
        </span>
      </div>
    </PixelMotion>
  );
}

// ─── Display Tool Renderers ─────────────────────────────────────────────────

function renderDisplayTool(
  toolName: string,
  args: ToolArgs,
  status: "executing" | "complete",
  sessionId?: string,
  output?: ToolArgs
): React.ReactNode {
  switch (toolName) {
    case "showDiceRoll":
      return (
        <DiceRollCard
          expression={args.expression as string}
          rolls={((args.rolls as string[] | number[]) ?? []).map(Number)}
          total={args.total as number}
          critical={args.critical as "success" | "failure" | null | undefined}
          status={status}
        />
      );

    case "showTestOutcome":
      return (
        <TestOutcomeCard
          characterName={args.characterName as string}
          skill={args.skill as string}
          outcome={args.outcome as TestOutcomeCardProps["outcome"]}
          margin={args.margin as number}
          position={args.position as TestOutcomeCardProps["position"]}
          effect={args.effect as TestOutcomeCardProps["effect"]}
          suggestedMoves={args.suggestedMoves as string[] | undefined}
          roll={args.roll as number | undefined}
          expression={args.expression as string | undefined}
          difficulty={args.difficulty as number | undefined}
          isGM={args.isGM as boolean | undefined}
          status={status}
        />
      );

    // showAttackResult removed — `attack` server-tool output renders
    // the AttackResultCard via SERVER_DISPLAY_TOOLS instead. The
    // import of AttackResultCardProps stays since `attack`'s case
    // (in renderServerDisplayTool below) still uses it.

    // The five show* cases for showCharacterUpdate, showStressChange,
    // showClockTick, showRestResult, showInventoryChange were removed
    // in PR #318. Their server tools (update_character / push_roll /
    // resist_consequence / tick_clock / take_rest / buy_item / sell_item)
    // now auto-render via SERVER_DISPLAY_TOOLS + renderServerDisplayTool
    // below. The agent calls one tool instead of two.

    // The three image tools differ only in their imageType literal —
    // share the rendering. The output?.imageUrl fallback is preserved
    // for tools whose execute() returns the URL rather than echoing args.
    case "showSceneImage":
    case "showPortrait":
    case "showItemArt": {
      const imageType =
        toolName === "showSceneImage" ? "scene" : toolName === "showPortrait" ? "portrait" : "item";
      return (
        <ImageCard
          imageUrl={(args.imageUrl ?? output?.imageUrl) as string}
          caption={(args.caption ?? output?.caption) as string | undefined}
          entityName={(args.entityName ?? output?.entityName) as string | undefined}
          imageType={imageType}
          status={status}
        />
      );
    }

    case "revealPrivateInfo":
      return (
        <PrivateRevealCard
          targetPlayerId={args.targetPlayerId as string}
          targetCharacterName={args.targetCharacterName as string}
          info={args.info as string}
          category={args.category as "observation" | "whisper" | "memory" | "intuition"}
          sessionId={sessionId ?? ""}
        />
      );

    default:
      return null;
  }
}

// ─── Set of known display tools ─────────────────────────────────────────────

// Display tools the agent calls explicitly via show*. Five entries
// (showCharacterUpdate, showStressChange, showClockTick, showRestResult,
// showInventoryChange) were removed in PR #318 — their cards are now
// auto-rendered from the underlying server tool's output (see
// SERVER_DISPLAY_TOOLS + renderServerDisplayTool below).
const DISPLAY_TOOLS = new Set([
  "showDiceRoll",
  "showTestOutcome",
  "showSceneImage",
  "showPortrait",
  "showItemArt",
  "revealPrivateInfo",
]);

// ─── Server tools that auto-render cards from their output ─────────────────
//
// Promoting a server tool here removes the need for a paired `show*` client
// tool — the agent calls one tool instead of two, and the "agent forgot to
// call show*" failure mode disappears. Add a mapping in
// `renderServerDisplayTool()` below when you add a new entry.

const SERVER_DISPLAY_TOOLS = new Set([
  "roll_test",
  "attack",
  "tick_clock",
  // Intent-named character mutators (replaced `update_character`).
  "heal_character",
  "damage_character",
  "apply_condition",
  "remove_condition",
  "buy_item",
  "sell_item",
  "take_rest",
  "push_roll",
  "resist_consequence",
  "reveal_lead",
  "advance_time",
  "set_party_location",
  "update_relationship",
  "frame_scene",
  "generate_portrait",
  "generate_item_art",
]);

// ─── Server Tool Auto-Display (render card from tool output) ───────────────

function renderServerDisplayTool(
  toolName: string,
  output: ToolArgs,
  worldPackId?: string | null
): React.ReactNode {
  switch (toolName) {
    case "roll_dice": {
      // Auto-render the dice card from roll_dice's output. The agent
      // used to call `showDiceRoll` after `roll_dice` to get a card;
      // mirroring the auto-render pattern of every other render-tool
      // collapses that to one call.
      const expression = output.expression as string | undefined;
      const rolls = output.rolls as number[] | undefined;
      const total = output.total as number | undefined;
      if (!expression || !rolls || total === undefined) return null;
      return <DiceRollCard expression={expression} rolls={rolls} total={total} status="complete" />;
    }
    case "roll_test": {
      // roll_test returns the v2 envelope: headline `outcome` at the top,
      // mechanical detail in `result`, gm moves in `suggested_next`.
      const result = output.result as Record<string, unknown> | undefined;
      const suggested = output.suggested_next as Record<string, unknown> | undefined;
      if (!result) return null;
      const roll = result.roll as { natural: number } | undefined;
      const skill = result.skill as string | null;
      const ability = result.ability as string;
      return (
        <TestOutcomeCard
          characterName={result.character as string}
          skill={skill ? `${skill} (${ability})` : ability}
          outcome={output.outcome as TestOutcomeCardProps["outcome"]}
          margin={result.margin as number}
          position={result.position as TestOutcomeCardProps["position"]}
          effect={result.effectLevel as TestOutcomeCardProps["effect"]}
          suggestedMoves={suggested?.gm_moves as string[] | undefined}
          roll={roll?.natural}
          difficulty={result.difficulty as number}
          status="complete"
        />
      );
    }
    case "attack": {
      // attack returns the v2 envelope: headline `outcome` at the top,
      // mechanical detail in `result`.
      const result = output.result as Record<string, unknown> | undefined;
      if (!result) return null;
      const defenderHp = result.defenderHp as { current: number; max: number } | undefined;
      const damage = (result.damage ?? result.grazeDamage ?? 0) as number;
      return (
        <AttackResultCard
          attackerName={result.attacker as string}
          defenderName={result.defender as string}
          hit={result.hit as boolean}
          damage={damage}
          outcome={output.outcome as AttackResultCardProps["outcome"]}
          defenderHp={defenderHp?.current ?? 0}
          defenderMaxHp={defenderHp?.max ?? 0}
          defeated={result.defeated as boolean}
          status="complete"
        />
      );
    }
    case "tick_clock": {
      // tick_clock returns either an "advanced" payload (previousStage +
      // currentStage) or a "doom" payload (clockRemoved). Render only the
      // common advanced case here — doom carries its own narrative the
      // agent prose handles.
      const previousStage = output.previousStage as { index: number; name: string } | undefined;
      const currentStage = output.currentStage as
        | { index: number; name: string; description?: string; narrative?: string }
        | undefined;
      const stagesRemaining = output.stagesRemaining as number | undefined;
      if (!previousStage || !currentStage) return null;
      const totalSegments = currentStage.index + 1 + (stagesRemaining ?? 0);
      return (
        <ClockTickCard
          clockName={currentStage.name}
          previousFilled={previousStage.index + 1}
          newFilled={currentStage.index + 1}
          totalSegments={totalSegments}
          type="countdown"
          reason={currentStage.narrative ?? currentStage.description}
        />
      );
    }
    case "heal_character": {
      const hp = output.hp as { previous?: number; current?: number; max?: number } | undefined;
      const amountHealed = (output.amountHealed as number | undefined) ?? 0;
      return (
        <CharacterUpdateCard
          characterName={output.character as string}
          changes={
            amountHealed > 0 ? [`Healed ${amountHealed} HP`] : ["No effect (already at max)"]
          }
          hpChange={amountHealed}
          currentHp={hp?.current}
          maxHp={hp?.max}
        />
      );
    }
    case "damage_character": {
      const hp = output.hp as { previous?: number; current?: number; max?: number } | undefined;
      const amount = (output.amount as number | undefined) ?? 0;
      return (
        <CharacterUpdateCard
          characterName={output.character as string}
          changes={[`Took ${amount} damage`]}
          hpChange={-amount}
          currentHp={hp?.current}
          maxHp={hp?.max}
        />
      );
    }
    case "apply_condition": {
      return (
        <CharacterUpdateCard
          characterName={output.character as string}
          changes={[`Gained ${output.condition as string}`]}
          conditionsAdded={[output.condition as string]}
        />
      );
    }
    case "remove_condition": {
      const removed = output.removed as string | null;
      return (
        <CharacterUpdateCard
          characterName={output.character as string}
          changes={removed ? [`Lost ${removed}`] : ["Condition not present (no-op)"]}
          conditionsRemoved={removed ? [removed] : []}
        />
      );
    }
    case "buy_item":
    case "sell_item": {
      // Both share the same output shape: `purchased`/`sold` slot + `gold`
      // delta. Direction toggles the `acquired` flag on the card.
      const acquired = toolName === "buy_item";
      const item = (output.purchased ?? output.sold) as
        | { name: string; quantity: number; totalCost?: number; totalEarned?: number }
        | undefined;
      const gold = output.gold as { current: number; spent?: number; earned?: number } | undefined;
      if (!item) return null;
      const goldChange = acquired ? -(item.totalCost ?? 0) : (item.totalEarned ?? 0);
      return (
        <InventoryChangeCard
          characterName={(output.character ?? "") as string}
          itemName={item.name}
          acquired={acquired}
          quantity={item.quantity}
          goldChange={goldChange}
          currentGold={gold?.current}
        />
      );
    }
    case "take_rest": {
      // take_rest returns the v2 envelope: mechanical detail in `result`,
      // total time advanced in `state_delta.time_advanced_minutes`.
      const result = output.result as Record<string, unknown> | undefined;
      const stateDelta = output.state_delta as Record<string, unknown> | undefined;
      if (!result) return null;
      const results = (result.results ?? []) as CharacterRestDisplay[];
      return (
        <RestResultCard
          restType={result.restType as RestResultCardProps["restType"]}
          durationHours={result.durationHours as number}
          timeAdvanced={(stateDelta?.time_advanced_minutes ?? 0) as number}
          results={results}
          message={result.message as string | undefined}
        />
      );
    }
    case "reveal_lead": {
      const lead = output.lead as
        | {
            information: string;
            targetSituation?: { name?: string };
          }
        | undefined;
      if (!lead) return null;
      return (
        <LeadRevealCard
          information={lead.information}
          targetSituationName={lead.targetSituation?.name ?? "Unknown situation"}
          discoveryMethod={output.discoveryMethod as string | undefined}
          discoveredAt={output.discoveredAt as string | undefined}
          totalDiscovered={output.totalDiscovered as number | undefined}
        />
      );
    }
    case "advance_time": {
      const previous = output.previous as { formatted?: string } | undefined;
      const current = output.current as { formatted?: string } | undefined;
      const advanced = output.advanced as number | undefined;
      if (!previous?.formatted || !current?.formatted || advanced === undefined) return null;
      return (
        <TimePassCard
          previousFormatted={previous.formatted}
          currentFormatted={current.formatted}
          minutesAdvanced={advanced}
          expiredDeadlines={output.expiredDeadlines as Array<{ name: string }> | undefined}
          approachingDeadlines={
            output.approachingDeadlines as
              | Array<{ name: string; minutesRemaining?: number }>
              | undefined
          }
          expiredConditions={
            output.expiredConditions as
              | Array<{ characterName: string; conditionName: string }>
              | undefined
          }
        />
      );
    }
    case "set_party_location": {
      const locationName = output.locationName as string | undefined;
      const previousLocationId = output.previousLocationId as string | undefined;
      const currentLocationId = output.currentLocationId as string | undefined;
      // The tool returns previousLocationId but not previousLocationName —
      // when omitted the card just shows the new location without the
      // line-through "from X" portion.
      if (!locationName) return null;
      return (
        <LocationChangeCard
          locationName={locationName}
          // No previousLocationName field on the tool output; drop the
          // "from X →" prefix when only the id is available.
          previousLocationName={previousLocationId ? undefined : undefined}
          // Pass world-pack + location ids so the card can pull the
          // pack-bundled scene image and render it inline. Both come
          // from the tool output / current chat context — no extra
          // round-trip to the agent.
          worldPackId={worldPackId ?? null}
          locationId={currentLocationId ?? null}
        />
      );
    }
    case "frame_scene": {
      const framing = output.framing as Record<string, unknown> | undefined;
      const description = output.description as Record<string, unknown> | undefined;
      const locationName = framing?.location as string | undefined;
      if (!locationName) return null;
      return (
        <SceneFrameCard
          locationName={locationName}
          timeContext={framing?.timeContext as string | undefined}
          opening={description?.opening as string | undefined}
          layout={output.layout as SceneFrameCardProps["layout"] | undefined}
          imageUrl={output.imageUrl as string | undefined}
        />
      );
    }
    case "generate_portrait": {
      const imageUrl = output.imageUrl as string | undefined;
      if (!imageUrl) return null;
      return (
        <ImageCard
          imageUrl={imageUrl}
          imageType="portrait"
          entityName={output.entityName as string | undefined}
        />
      );
    }
    case "generate_scene_image": {
      // Same auto-render shape as generate_portrait / generate_item_art —
      // collapses the prior `generate_scene_image` → `showSceneImage`
      // two-call dance to one call. Output already carries imageUrl
      // and an entity hint.
      const imageUrl = output.imageUrl as string | undefined;
      if (!imageUrl) return null;
      return (
        <ImageCard
          imageUrl={imageUrl}
          imageType="scene"
          entityName={output.entityName as string | undefined}
        />
      );
    }
    case "generate_item_art": {
      const imageUrl = output.imageUrl as string | undefined;
      if (!imageUrl) return null;
      const rarity = output.rarity as string | undefined;
      return (
        <ImageCard
          imageUrl={imageUrl}
          imageType="item"
          entityName={output.entityName as string | undefined}
          caption={rarity ? `${rarity[0].toUpperCase()}${rarity.slice(1)}` : undefined}
        />
      );
    }
    case "update_relationship": {
      const npcName = output.npcName as string | undefined;
      const interaction = output.interaction as string | undefined;
      const impact = output.impact as string | undefined;
      if (!npcName || !interaction || !impact) return null;
      return (
        <RelationshipChangeCard
          npcName={npcName}
          interaction={interaction}
          impact={impact}
          attitudeChange={
            output.attitudeChange as
              | { from: string; to: string; summary: string }
              | null
              | undefined
          }
          currentAttitude={output.currentAttitude as { level: string; summary: string } | undefined}
          totalInteractions={output.totalInteractions as number | undefined}
        />
      );
    }
    case "push_roll":
    case "resist_consequence": {
      // Both return the v2 envelope: `state_delta.stress` carries the
      // before/after/max/cost, `state_delta.trauma_gained` (if present)
      // names the trauma. `result` has the per-tool mechanical block.
      const stateDelta = output.state_delta as Record<string, unknown> | undefined;
      const result = output.result as Record<string, unknown> | undefined;
      const stress = stateDelta?.stress as
        | { previous?: number; current?: number; max?: number; cost?: number }
        | undefined;
      if (!stress || stress.current === undefined || stress.max === undefined) return null;
      const previousStress = stress.previous ?? Math.max(0, stress.current - (stress.cost ?? 0));
      const characterName = (result?.characterName ?? result?.character ?? "") as string;
      const reason =
        toolName === "push_roll"
          ? `Pushed: +${(result?.bonus as number) ?? 0} bonus`
          : `Resisted: ${(result?.consequence as string) ?? ""}`;
      const traumaGained = stateDelta?.trauma_gained as { name?: string } | undefined;
      return (
        <StressChangeCard
          characterName={characterName}
          previousStress={previousStress}
          newStress={stress.current}
          maxStress={stress.max}
          reason={reason}
          traumaTriggered={Boolean(traumaGained)}
          traumaType={traumaGained?.name}
        />
      );
    }
    default:
      return null;
  }
}

// ─── Set of known interactive tools ─────────────────────────────────────────

const INTERACTIVE_TOOLS = new Set([
  "showDialogue",
  "showShop",
  "requestCombatAction",
  "requestConfirmation",
  "requestPartyActions",
]);

// ─── Interactive Tool Part Components ───────────────────────────────────────

function DialogueToolPart({
  args,
  toolCallId,
  state,
  output,
  addToolOutput,
  readOnly,
  sessionId,
}: {
  args: ToolArgs;
  toolCallId: string;
  state: string;
  output: unknown;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
  readOnly?: boolean;
  sessionId?: string;
}) {
  const [selectedResponse, setSelectedResponse] = useState<string | null>(null);

  // Per-player targeting: if targetPlayerId is set, only that PC can respond
  const targetPlayerId = args.targetPlayerId as string | undefined;
  const currentPlayerId =
    typeof window !== "undefined" && sessionId
      ? sessionStorage.getItem(`session:${sessionId}:playerId`)
      : null;
  const isTargeted = !targetPlayerId || targetPlayerId === currentPlayerId;
  const canRespond = isTargeted && !readOnly;

  // When tool is complete, show the selected response from the output
  const completedResponse =
    selectedResponse ??
    (isToolComplete(state) && output && typeof output === "object"
      ? (((output as Record<string, unknown>).selectedResponse as string) ?? null)
      : null);

  // Pull the NPC's portrait. The agent's `args.portrait` takes
  // precedence (it can override per-line for cinematic poses); after
  // that we fall back through pack → session-runtime so dialogue cards
  // get a face without forcing the agent to plumb the URL on every
  // invocation. Pack lookup wins for canonical NPCs; session lookup
  // covers fabricated NPCs registered via `add_npc`.
  const { state: gameStateForDialogue } = useGameState();
  const argsPortrait = args.portrait as string | undefined;
  const { imageUrl: npcPackPortrait } = useNpcPortrait(
    gameStateForDialogue.worldPackId,
    args.npcId as string | undefined
  );
  const { imageUrl: npcSessionPortrait } = useSessionNpcPortrait(
    gameStateForDialogue.sessionId,
    args.npcId as string | undefined
  );
  const resolvedPortrait =
    argsPortrait && (argsPortrait.startsWith("http") || argsPortrait.startsWith("/"))
      ? argsPortrait
      : (npcPackPortrait ?? npcSessionPortrait ?? undefined);

  const content: DialogueContent = {
    npcId: args.npcId as string,
    npcName: args.npcName as string,
    portrait: resolvedPortrait,
    text: args.text as string,
    // Show choices only if this PC is the target and hasn't responded yet
    responses:
      !canRespond || isToolComplete(state) || completedResponse
        ? undefined
        : (args.responses as string[]),
  };

  return (
    <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <DialogueStage
        content={content}
        playerName={args.playerName as string | undefined}
        playerPortrait={args.playerPortrait as string | undefined}
        selectedResponse={completedResponse ?? undefined}
        onSelectResponse={
          canRespond
            ? (response: string) => {
                setSelectedResponse(response);
                addToolOutput({
                  tool: "showDialogue",
                  toolCallId,
                  output: { selectedResponse: response },
                });
              }
            : undefined
        }
      />
    </PixelMotion>
  );
}

function ShopToolPart({
  args,
  toolCallId,
  state,
  addToolOutput,
}: {
  args: ToolArgs;
  toolCallId: string;
  state: string;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
}) {
  if (isToolComplete(state)) {
    return (
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60">
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          Left {args.shopName as string}
        </span>
      </div>
    );
  }

  const content: ShopContent = {
    shopName: args.shopName as string,
    shopkeeperName: args.shopkeeperName as string | undefined,
    shopkeeperPortrait: args.shopkeeperPortrait as string | undefined,
    items: args.items as ShopItemDisplay[],
    playerGold: args.playerGold as number,
    flavor: args.flavor as string | undefined,
    playerInventory: args.playerInventory as PlayerInventoryItem[] | undefined,
  };

  return (
    <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <ShopStage
        content={content}
        onBuy={(item: ShopItemDisplay) => {
          addToolOutput({
            tool: "showShop",
            toolCallId,
            output: { action: "buy", itemId: item.itemId, itemName: item.name, price: item.price },
          });
        }}
        onSell={(item: PlayerInventoryItem) => {
          addToolOutput({
            tool: "showShop",
            toolCallId,
            output: {
              action: "sell",
              inventoryItemId: item.inventoryItemId,
              itemName: item.name,
              sellPrice: item.sellPrice,
            },
          });
        }}
        onLeave={() => {
          addToolOutput({
            tool: "showShop",
            toolCallId,
            output: { action: "leave" },
          });
        }}
      />
    </PixelMotion>
  );
}

function CombatActionToolPart({
  args,
  toolCallId,
  state,
  addToolOutput,
}: {
  args: ToolArgs;
  toolCallId: string;
  state: string;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
}) {
  if (isToolComplete(state)) {
    return (
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60">
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          Combat action selected
        </span>
      </div>
    );
  }

  const interrupt: InterruptRequest = {
    id: `tool-${toolCallId}`,
    type: "CHOOSE_COMBAT_ACTION" as const,
    prompt: args.prompt as string,
    timestamp: Date.now(),
    context: {
      actions: args.actions as string[] | undefined,
    },
  };

  return (
    <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="my-2 p-4 bg-[var(--surface)] border-2 border-[var(--error)]/30 rounded-none">
        <div className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3">
          {args.prompt as string}
        </div>
        <CombatActionForm
          interrupt={interrupt}
          onSubmit={(response: unknown) => {
            addToolOutput({
              tool: "requestCombatAction",
              toolCallId,
              output: response,
            });
          }}
          onCancel={() => {
            addToolOutput({
              tool: "requestCombatAction",
              toolCallId,
              output: { cancelled: true },
            });
          }}
        />
      </div>
    </PixelMotion>
  );
}

function ConfirmationToolPart({
  args,
  toolCallId,
  state,
  addToolOutput,
}: {
  args: ToolArgs;
  toolCallId: string;
  state: string;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
}) {
  if (isToolComplete(state)) {
    return (
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60">
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          Confirmation responded
        </span>
      </div>
    );
  }

  const interrupt: InterruptRequest = {
    id: `tool-${toolCallId}`,
    type: "CONFIRMATION" as const,
    prompt: args.prompt as string,
    timestamp: Date.now(),
    context: {
      defaultAnswer: args.defaultAnswer as boolean | undefined,
    },
  };

  return (
    <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="my-2 p-4 bg-[var(--surface)] border-2 border-[var(--warning)]/30 rounded-none">
        <div className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3">
          {args.prompt as string}
        </div>
        <ConfirmationForm
          interrupt={interrupt}
          onSubmit={(response: unknown) => {
            addToolOutput({
              tool: "requestConfirmation",
              toolCallId,
              output: response,
            });
          }}
          onCancel={() => {
            addToolOutput({
              tool: "requestConfirmation",
              toolCallId,
              output: { cancelled: true },
            });
          }}
        />
      </div>
    </PixelMotion>
  );
}

// ─── Party Actions Tool Part ─────────────────────────────────────────────────

function PartyActionsToolPart({
  args,
  toolCallId,
  state,
  addToolOutput,
  sessionId,
}: {
  args: ToolArgs;
  toolCallId: string;
  state: string;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
  sessionId?: string;
}) {
  const [roundStarted, setRoundStarted] = useState(false);
  const [roundError, setRoundError] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Solo detection: solo when fewer than 2 human-role participants
  const { state: gameState } = useGameState();
  const isSolo = gameState.participants.filter((p) => p.role === "player").length < 2;

  // Read playerId + characterName from session storage.
  // JoinSession writes `session:<id>:playerId` and `session:<id>:displayName`.
  const playerId =
    typeof window !== "undefined" && sessionId
      ? (sessionStorage.getItem(`session:${sessionId}:playerId`) ?? "")
      : "";
  const characterName =
    typeof window !== "undefined" && sessionId
      ? (sessionStorage.getItem(`session:${sessionId}:displayName`) ?? "Adventurer")
      : "Adventurer";

  // Auto-start the action round when tool appears with input available.
  // On rehydrate after Stop was pressed: if the round was recently cancelled,
  // submit a synthetic cancelled output to free the message thread instead of
  // starting a new round.
  useEffect(() => {
    if (!sessionId || startedRef.current || isToolComplete(state) || isToolLoading(state)) return;
    startedRef.current = true;

    const startOrRecover = async () => {
      // Check if this session had a round recently cancelled (rehydration recovery)
      try {
        const checkRes = await fetch(`/api/sessions/${sessionId}/action-round`);
        if (checkRes.ok) {
          const checkData = (await checkRes.json()) as { wasCancelled?: boolean };
          if (checkData.wasCancelled) {
            // Round was cancelled — resolve the tool call silently so the chat unblocks
            await addToolOutput({
              tool: "requestPartyActions",
              toolCallId,
              output: { actions: [], cancelled: true },
            });
            return;
          }
        }
      } catch {
        // GET failed — proceed with normal start
      }

      // Normal start: post to begin a new action round
      try {
        const res = await fetch(`/api/sessions/${sessionId}/action-round`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "start",
            prompt: args.prompt as string,
            playerPrompts: args.playerPrompts as
              | Array<{
                  playerId: string;
                  prompt: string;
                  options?: Array<{ id: string; label: string; description?: string }>;
                }>
              | undefined,
            allowFreeText: (args.allowFreeText as boolean) ?? true,
            timeoutSeconds: isSolo ? 0 : ((args.timeoutSeconds as number) ?? 60),
          }),
        });
        if (res.ok || res.status === 409) {
          // Round started by us, or already started (re-render / host beat us)
          setRoundStarted(true);
        } else if (res.status === 403) {
          // Not the host — the host started the round, we just participate
          setRoundStarted(true);
        } else {
          const text = await res.text();
          setRoundError(text);
        }
      } catch (err) {
        setRoundError(err instanceof Error ? err.message : "Failed to start action round");
      }
    };

    void startOrRecover();
    // `args.playerPrompts` rather than the older `args.options` —
    // requestPartyActions schema (client-tools.ts) doesn't expose
    // `options`. The previous dep was a copy-paste leftover; the value
    // was always undefined so the effect didn't actually misbehave, but
    // it papered over real schema drift.
  }, [
    sessionId,
    state,
    args.prompt,
    args.playerPrompts,
    args.allowFreeText,
    args.timeoutSeconds,
    isSolo,
    addToolOutput,
    toolCallId,
  ]);

  // If already complete, show summary
  if (isToolComplete(state)) {
    return (
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60">
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          Party actions resolved
        </span>
      </div>
    );
  }

  if (roundError) {
    return (
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--error)]/30 rounded-none">
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--error)]">
          Action round error: {roundError}
        </span>
      </div>
    );
  }

  if (!roundStarted || !sessionId) {
    return <GenericToolLoading name="requestPartyActions" />;
  }

  return (
    <ActionRound
      sessionId={sessionId}
      playerId={playerId}
      characterName={characterName}
      showTimer={!isSolo}
      onComplete={(actions) => {
        addToolOutput({
          tool: "requestPartyActions",
          toolCallId,
          output: {
            actions: actions.map((a) => ({
              characterName: a.characterName,
              action: a.action,
              controlType: a.controlType,
              ...(a.optionId ? { optionId: a.optionId } : {}),
              ...(a.reasoning ? { reasoning: a.reasoning } : {}),
            })),
          },
        });
      }}
    />
  );
}

// ─── Tool Part Router ───────────────────────────────────────────────────────

function ToolPartRenderer({
  toolName,
  toolCallId,
  state,
  input,
  output,
  addToolOutput,
  readOnly,
  sessionId,
}: {
  toolName: string;
  toolCallId: string;
  state: string;
  input: unknown;
  output: unknown;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
  readOnly?: boolean;
  sessionId?: string;
}) {
  const args = (input ?? {}) as ToolArgs;
  const outputArgs = (output ?? undefined) as ToolArgs | undefined;
  const status = toCardStatus(state);
  // Pulled here (not just in the set_party_location branch) because
  // hooks must be called unconditionally — same reason useGameState
  // already runs above for the solo-detection branch.
  const { state: gameStateForCard } = useGameState();
  const worldPackId = gameStateForCard.worldPackId;

  // Display tools -- render card component
  if (DISPLAY_TOOLS.has(toolName)) {
    const card = renderDisplayTool(toolName, args, status, sessionId, outputArgs);
    if (card) return <>{card}</>;
  }

  // Action rounds are participatory — ALL players (including joiners) interact
  if (toolName === "requestPartyActions") {
    return (
      <PartyActionsToolPart
        args={args}
        toolCallId={toolCallId}
        state={state}
        addToolOutput={addToolOutput}
        sessionId={sessionId}
      />
    );
  }

  // Per-player routing: check if this tool targets a specific PC
  const targetPlayerId = args.targetPlayerId as string | undefined;
  const currentPlayerId =
    typeof window !== "undefined" && sessionId
      ? sessionStorage.getItem(`session:${sessionId}:playerId`)
      : null;
  const isTargetedPC = !targetPlayerId || targetPlayerId === currentPlayerId;

  // Dialogue — all PCs see NPC speech, only the targeted PC can respond
  if (toolName === "showDialogue") {
    return (
      <DialogueToolPart
        args={args}
        toolCallId={toolCallId}
        state={state}
        output={output}
        addToolOutput={addToolOutput}
        readOnly={readOnly || !isTargetedPC}
        sessionId={sessionId}
      />
    );
  }

  // Non-targeted PCs see a waiting indicator for other interactive tools
  if (INTERACTIVE_TOOLS.has(toolName) && !isTargetedPC && !isToolComplete(state)) {
    return (
      <div className="my-2 px-3 py-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/20 rounded-none">
        <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] italic">
          Waiting for another player...
        </span>
      </div>
    );
  }

  // Targeted PC (or no targeting) — render the full interactive tool
  if (INTERACTIVE_TOOLS.has(toolName) && !readOnly) {
    switch (toolName) {
      case "showShop":
        return (
          <ShopToolPart
            args={args}
            toolCallId={toolCallId}
            state={state}
            addToolOutput={addToolOutput}
          />
        );
      case "requestCombatAction":
        return (
          <CombatActionToolPart
            args={args}
            toolCallId={toolCallId}
            state={state}
            addToolOutput={addToolOutput}
          />
        );
      case "requestConfirmation":
        return (
          <ConfirmationToolPart
            args={args}
            toolCallId={toolCallId}
            state={state}
            addToolOutput={addToolOutput}
          />
        );
    }
  }

  // Server tools with auto-display — render card from output when complete
  if (SERVER_DISPLAY_TOOLS.has(toolName)) {
    if (state === "output-error" || state === "output-denied") {
      // Terminal failure — show a compact error chip rather than the
      // spinner that would otherwise sit forever (isToolComplete is
      // true so the loading branch wouldn't catch this either).
      return (
        <div className="my-2 px-3 py-1.5 inline-flex items-center gap-2 border-2 border-(--destructive)/40 bg-(--destructive)/5 text-(--destructive) font-pixel text-[length:var(--typo-secondary)] uppercase tracking-wider">
          {toolName} {state === "output-denied" ? "denied" : "failed"}
        </div>
      );
    }
    if (!isToolComplete(state) || !outputArgs) {
      return <GenericToolLoading name={toolName} />;
    }
    const card = renderServerDisplayTool(toolName, outputArgs, worldPackId);
    if (card) return <>{card}</>;
  }

  // Unknown tool -- show loading only while in progress, hide when complete
  if (isToolLoading(state)) {
    return <GenericToolLoading name={toolName} />;
  }

  // Server-executed tools don't need UI
  return null;
}

// ─── Message Renderer ───────────────────────────────────────────────────────

const MemoizedMessageRenderer = React.memo(MessageRenderer, (prev, next) => {
  // Only re-render if message content changed (by reference or parts length)
  if (prev.readOnly !== next.readOnly) return false;
  if (prev.sessionId !== next.sessionId) return false;
  if (prev.message === next.message) return true;
  if (prev.message.id !== next.message.id) return false;
  if (prev.message.parts.length !== next.message.parts.length) return false;
  // For the last part, check if text changed (streaming)
  const prevLast = prev.message.parts[prev.message.parts.length - 1];
  const nextLast = next.message.parts[next.message.parts.length - 1];
  if (prevLast && nextLast && "text" in prevLast && "text" in nextLast) {
    return prevLast.text === nextLast.text;
  }
  return prev.message.parts === next.message.parts;
});
MemoizedMessageRenderer.displayName = "MemoizedMessageRenderer";

function MessageRenderer({
  message,
  addToolOutput,
  readOnly,
  sessionId,
}: {
  message: UIMessage;
  addToolOutput: GameChatMessagesProps["addToolOutput"];
  readOnly?: boolean;
  sessionId?: string;
}) {
  if (message.role === "user") {
    const text = message.parts
      .filter(isTextUIPart)
      .map((p) => p.text)
      .join("");
    return <UserBubble content={text} />;
  }

  // System messages
  if (message.role === "system") {
    const text = message.parts
      .filter(isTextUIPart)
      .map((p) => p.text)
      .join("");
    if (!text.trim()) return null;
    return (
      <div className="my-2 px-3 py-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/20 rounded-none">
        <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] italic">
          {text}
        </span>
      </div>
    );
  }

  // Assistant message -- render each part
  const renderedParts: React.ReactNode[] = [];
  let hasVisibleContent = false;

  // Only show the thumbs widget on the LAST non-empty text part of an
  // assistant message — they all share the same message.id, so rendering
  // multiple widgets per message would diverge in visual state while only
  // posting one rating to the same rated_event_id.
  let lastNonEmptyTextIndex = -1;
  for (let i = 0; i < message.parts.length; i++) {
    const p = message.parts[i];
    if (isTextUIPart(p) && p.text.trim()) lastNonEmptyTextIndex = i;
  }

  for (let i = 0; i < message.parts.length; i++) {
    const part = message.parts[i];

    if (isTextUIPart(part)) {
      if (part.text.trim()) {
        hasVisibleContent = true;
        const showThumbs = i === lastNonEmptyTextIndex;
        renderedParts.push(
          <AssistantTextBubble
            key={`text-${i}`}
            content={part.text}
            messageId={showThumbs ? message.id : undefined}
            sessionId={showThumbs ? sessionId : undefined}
          />
        );
      }
    } else if (isToolUIPart(part)) {
      // Extract tool info from the part
      const toolName = getToolName(part);
      const dynamicPart = part as DynamicToolUIPart;
      const toolCallId = dynamicPart.toolCallId;
      const state = dynamicPart.state;
      const input = dynamicPart.input;
      const output =
        "output" in dynamicPart ? (dynamicPart as { output?: unknown }).output : undefined;

      // Render explicit display tools (agent calls show*), interactive
      // tools (stream-pausing forms), and server-display tools (server
      // tools whose output auto-renders a card via renderServerDisplayTool).
      // Without SERVER_DISPLAY_TOOLS in this condition the auto-render
      // branch in ToolPartRenderer below never gets reached.
      if (
        DISPLAY_TOOLS.has(toolName) ||
        INTERACTIVE_TOOLS.has(toolName) ||
        SERVER_DISPLAY_TOOLS.has(toolName)
      ) {
        hasVisibleContent = true;
        renderedParts.push(
          <ToolPartRenderer
            key={toolCallId}
            toolName={toolName}
            toolCallId={toolCallId}
            state={state}
            input={input}
            output={output}
            addToolOutput={addToolOutput}
            readOnly={readOnly}
            sessionId={sessionId}
          />
        );
      }
      // Other server-side tools (lookups, world-pack reads, etc.) are
      // intentionally not rendered — they're internal-only.
    }
    // Skip step-start, reasoning, source, and other non-visual parts
  }

  if (!hasVisibleContent) return null;

  return <div className="space-y-2">{renderedParts}</div>;
}

// ─── PlayerInputRequestBanner ────────────────────────────────────────────────

/**
 * Renders an inline action form for the targeted player, or a "Waiting for..."
 * indicator for other players, when a PLAYER_INPUT_REQUESTED event is received.
 */
function PlayerInputRequestBanner({
  pendingInput,
  isCurrentPlayer,
  onSubmit,
  onCancel,
  submitting,
}: {
  pendingInput: PendingInputRequest;
  isCurrentPlayer: boolean;
  onSubmit: (response: unknown) => void;
  onCancel: () => void;
  submitting: boolean;
}) {
  const interrupt: InterruptRequest = {
    id: `event-input-${Date.now()}`,
    type: "PROPOSE_ACTION" as const,
    prompt: pendingInput.prompt,
    timestamp: Date.now(),
  };

  if (isCurrentPlayer) {
    return (
      <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="my-2 p-4 bg-[var(--surface)] border-2 border-[var(--primary)]/50 rounded-none">
          <div className={cn(typo.label, "tracking-wider text-[var(--primary)] mb-2")}>
            Your Turn
          </div>
          <div className={cn(typo.bodyPixel, "text-[var(--foreground)] mb-3")}>
            {pendingInput.prompt}
          </div>
          {pendingInput.choices && pendingInput.choices.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {pendingInput.choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => !submitting && onSubmit({ action: choice })}
                  disabled={submitting}
                  className={cn(
                    typo.label,
                    "px-2 py-0.5 border border-[var(--primary)]/40 bg-[var(--surface-elevated)] text-[var(--foreground-secondary)] hover:border-[var(--primary)] hover:text-[var(--foreground)] disabled:opacity-50 rounded-none"
                  )}
                >
                  {choice}
                </button>
              ))}
            </div>
          )}
          <PlayerActionForm interrupt={interrupt} onSubmit={onSubmit} onCancel={onCancel} />
        </div>
      </PixelMotion>
    );
  }

  // Another player's turn — show waiting indicator
  return (
    <PixelMotion initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none">
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--foreground-muted)] animate-pixel-blink"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--foreground-muted)] animate-pixel-blink"
            style={{ animationDelay: "250ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--foreground-muted)] animate-pixel-blink"
            style={{ animationDelay: "500ms" }}
          />
          <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
            Waiting for {pendingInput.playerName} to act...
          </span>
        </div>
      </div>
    </PixelMotion>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

/**
 * GameChatMessages - Renders AI SDK UIMessage[] with game-specific tool parts
 *
 * Maps over message.parts to render:
 * - Text parts as styled chat bubbles (user/assistant)
 * - Tool invocation parts as game event cards (display) or interactive forms
 * - Typing indicator when streaming
 *
 * Interactive tools (dialogue, shop, combat action, etc.) call addToolOutput
 * when the player responds, allowing the agent to continue.
 */
export function GameChatMessages({
  messages,
  isStreaming,
  addToolOutput,
  onInteractiveStateChange,
  sessionId,
  readOnly,
}: GameChatMessagesProps) {
  // ─── EventBus-driven player input state ───────────────────────────────────
  const [pendingInput, setPendingInput] = useState<PendingInputRequest | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);
  const { subscribe } = useEventBusContext();

  // Subscribe to interrupt channel for PLAYER_INPUT_REQUESTED / PLAYER_ACTION_SUBMITTED
  useEffect(() => {
    if (!sessionId) return;

    const channel = `session:${sessionId}:interrupt`;
    const unsubscribe = subscribe(channel, (event: BusEvent) => {
      if (event.type === "PLAYER_INPUT_REQUESTED") {
        const payload = event.payload as PlayerInputRequestedPayload;
        setPendingInput({
          playerId: payload.player.id,
          playerName: payload.player.name,
          prompt: payload.pendingAction.prompt,
          choices: payload.pendingAction.choices,
        });
      } else if (event.type === "PLAYER_ACTION_SUBMITTED") {
        // Another path submitted the action — dismiss form
        setPendingInput(null);
        setSubmittingAction(false);
      }
    });

    return unsubscribe;
  }, [sessionId, subscribe]);

  // Handle player submitting the inline action form
  const handlePendingInputSubmit = useCallback(
    async (response: unknown) => {
      if (!sessionId || !pendingInput) return;

      const currentPlayerId =
        typeof window !== "undefined"
          ? sessionStorage.getItem(`session:${sessionId}:playerId`)
          : null;

      // Only the targeted player can submit
      if (pendingInput.playerId !== currentPlayerId) return;

      setSubmittingAction(true);
      try {
        const { action, target } = response as { action: string; target?: string };
        const res = await fetch(`/api/sessions/${sessionId}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            playerId: pendingInput.playerId,
            action,
            target,
          }),
        });

        if (!res.ok) {
          console.error("[GameChatMessages] Failed to submit player action:", await res.text());
        }

        // Auto-dismiss after submission regardless of API result
        setPendingInput(null);
      } catch (err) {
        console.error("[GameChatMessages] Failed to submit player action:", err);
        setPendingInput(null);
      } finally {
        setSubmittingAction(false);
      }
    },
    [sessionId, pendingInput]
  );

  // Handle cancelling the inline form
  const handlePendingInputCancel = useCallback(() => {
    setPendingInput(null);
  }, []);

  // ─── Scroll ────────────────────────────────────────────────────────────────

  const scrollRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    userScrolledUpRef.current = !nearBottom;
  }, []);

  useEffect(() => {
    if (scrollRef.current && !userScrolledUpRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isStreaming, pendingInput]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [handleScroll]);

  // Track whether there's an active interactive tool
  useEffect(() => {
    if (!onInteractiveStateChange) return;

    let hasActiveInteraction = false;
    for (const message of messages) {
      if (message.role !== "assistant") continue;
      for (const part of message.parts) {
        if (isToolUIPart(part)) {
          const toolName = getToolName(part);
          const dynamicPart = part as DynamicToolUIPart;
          if (INTERACTIVE_TOOLS.has(toolName) && !isToolComplete(dynamicPart.state)) {
            hasActiveInteraction = true;
            break;
          }
        }
      }
      if (hasActiveInteraction) break;
    }

    // Also block input while a pending input request is shown
    onInteractiveStateChange(hasActiveInteraction || pendingInput !== null);
  }, [messages, onInteractiveStateChange, pendingInput]);

  // ─── Determine current player for routing form vs. waiting indicator ───────
  const currentPlayerId =
    typeof window !== "undefined" && sessionId
      ? sessionStorage.getItem(`session:${sessionId}:playerId`)
      : null;

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto relative">
      <div className="p-3 space-y-3">
        {messages.length === 0 && !pendingInput ? (
          <EmptyState />
        ) : (
          messages.map((message, index) => (
            <div
              key={message.id}
              style={
                index < messages.length - 1
                  ? { contentVisibility: "auto", containIntrinsicSize: "auto 120px" }
                  : undefined
              }
            >
              <MemoizedMessageRenderer
                message={message}
                addToolOutput={addToolOutput}
                readOnly={readOnly}
                sessionId={sessionId}
              />
            </div>
          ))
        )}

        {/* EventBus-driven player input request */}
        {pendingInput && (
          <PlayerInputRequestBanner
            pendingInput={pendingInput}
            isCurrentPlayer={pendingInput.playerId === currentPlayerId}
            onSubmit={handlePendingInputSubmit}
            onCancel={handlePendingInputCancel}
            submitting={submittingAction}
          />
        )}

        {isStreaming && <TypingIndicator />}
      </div>
    </div>
  );
}

// ─── Empty State ────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center">
        <div className={cn(typo.heading, "mb-3")} style={{ color: "var(--accent)" }}>
          Adventure Awaits
        </div>
        <p
          className="text-[length:var(--typo-body)] max-w-[300px]"
          style={{ color: "var(--foreground-muted)" }}
        >
          The adventure awaits...
        </p>
      </div>
    </div>
  );
}
