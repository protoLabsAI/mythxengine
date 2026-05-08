"use client";

/**
 * ArtifactPanel — Visual artifact display panel for the split-pane game view
 *
 * Shows:
 * - Character portrait (latest showPortrait tool call, or from GameStateContext)
 * - Scene image (pack-bundled location image when worldPackId + currentLocationId
 *   are set; falls back to currentSceneImage / message-derived showSceneImage)
 * - Recent dice roll visualizations (last 3)
 * - Expandable inventory change list (last 5)
 * - Mini-map placeholder
 *
 * Wrapped in a PixelWindow frame for consistent pixel-art styling.
 *
 * Scene image precedence (highest first):
 * 1. Pack-bundled location image — looked up from the world pack via the
 *    party's currentLocationId. Persistent across messages — answers
 *    "where are we" with a stable image.
 * 2. currentSceneImage from GameStateContext (gameStateMode only) — set
 *    by the game loop or the showSceneImage tool. Only used when the
 *    location lookup yields nothing.
 * 3. Message-derived scene image (default mode) — last resort, scanned
 *    from the UIMessage[] tool-call stream.
 *
 * The split here mirrors the project's scene image strategy: location
 * images are pack-bundled and persistent; on-demand narrative scenes
 * stay inline in chat as ImageCards rather than taking over this panel.
 */

import React, { useState } from "react";
import type { UIMessage } from "ai";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { ImageCard } from "@/components/game-events/ImageCard";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useArtifactState } from "@/hooks/useArtifactState";
import { useGameState } from "@/contexts/GameStateContext";
import { useLocationScene } from "@/hooks/useLocationScene";
import { cn } from "@/lib/utils";

export interface ArtifactPanelProps {
  /**
   * AI SDK messages — scanned for image/dice/inventory tool calls.
   * Required when gameStateMode is false (default).
   * Optional when gameStateMode is true (dice/inventory still read from messages if provided).
   */
  messages?: UIMessage[];
  /**
   * When true, portrait and scene image are read from GameStateContext
   * (state.currentPortrait / state.currentSceneImage) instead of parsing messages.
   * Used by GameLoopView.
   */
  gameStateMode?: boolean;
  /**
   * When true, render only the inner content (no PixelWindow wrapper). For
   * embedding inside an already-framed container — e.g. the
   * GameLogDrawer's VISUAL tab, which wraps its content in its own
   * PixelWindow and would otherwise nest two frames.
   */
  bare?: boolean;
  /** Additional CSS classes */
  className?: string;
}

// ─── Mini-map Placeholder ────────────────────────────────────────────────────

function MiniMapPlaceholder() {
  return (
    <div
      className="w-full aspect-square border-2 border-dashed border-[var(--foreground-muted)]/30 flex items-center justify-center"
      style={{ background: "var(--surface-elevated)", minHeight: 80, maxHeight: 120 }}
    >
      <div className="text-center">
        <div className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-muted)]">
          Map
        </div>
        <div className="font-pixel text-[8px] text-[var(--foreground-muted)]/50 mt-1">
          Coming Soon
        </div>
      </div>
    </div>
  );
}

// ─── Portrait Placeholder ─────────────────────────────────────────────────────

function PortraitPlaceholder() {
  return (
    <div
      className="w-full aspect-square border-2 border-dashed border-[var(--foreground-muted)]/30 flex items-center justify-center"
      style={{ background: "var(--surface-elevated)", minHeight: 100, maxHeight: 160 }}
    >
      <div className="text-center">
        <div className="text-[length:var(--typo-title)] mb-1">👤</div>
        <div className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-muted)]">
          Portrait
        </div>
      </div>
    </div>
  );
}

// ─── Scene Placeholder ────────────────────────────────────────────────────────

function ScenePlaceholder() {
  return (
    <div
      className="w-full border-2 border-dashed border-[var(--foreground-muted)]/30 flex items-center justify-center"
      style={{
        background: "var(--surface-elevated)",
        minHeight: 100,
        maxHeight: 160,
        aspectRatio: "16/9",
      }}
    >
      <div className="text-center">
        <div className="text-[length:var(--typo-title)] mb-1">🏔</div>
        <div className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-muted)]">
          Scene
        </div>
      </div>
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────

function SectionHeader({ label, action }: { label: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-1">
      <span
        className="font-pixel text-[8px] uppercase tracking-wider"
        style={{ color: "var(--accent)" }}
      >
        {label}
      </span>
      {action}
    </div>
  );
}

// ─── Inventory Section ────────────────────────────────────────────────────────

function InventorySection({
  changes,
}: {
  changes: ReturnType<typeof useArtifactState>["recentInventoryChanges"];
}) {
  const [expanded, setExpanded] = useState(false);

  if (changes.length === 0) return null;

  const displayChanges = expanded ? changes : changes.slice(-2);

  return (
    <div>
      <SectionHeader
        label="Inventory"
        action={
          changes.length > 2 ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)] hover:text-[var(--accent)]"
            >
              {expanded ? "▲ Less" : "▼ More"}
            </button>
          ) : undefined
        }
      />
      <div className="space-y-1">
        {displayChanges.map((change, i) => (
          <div
            key={i}
            className="flex items-center justify-between px-2 py-1 border border-[var(--foreground-muted)]/20"
            style={{ background: "var(--surface-elevated)" }}
          >
            <span className="text-[length:var(--typo-label)] text-[var(--foreground)] truncate max-w-[70%]">
              {change.itemName}
            </span>
            <span
              className={cn(
                "font-pixel text-[8px] uppercase",
                change.acquired ? "text-[var(--success)]" : "text-[var(--error)]"
              )}
            >
              {change.acquired ? `+${change.quantity}` : `-${change.quantity}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * ArtifactPanel - Visual artifacts from the game session
 *
 * In chat mode (default): extracts portrait/scene from UIMessage tool calls.
 * In gameStateMode: reads portrait/scene from GameStateContext directly.
 * Dice rolls and inventory changes always come from messages (when provided).
 */
export function ArtifactPanel({
  messages = [],
  gameStateMode = false,
  bare = false,
  className,
}: ArtifactPanelProps) {
  const { state } = useGameState();

  // Always run useArtifactState (Rules of Hooks — can't call conditionally).
  // When no messages are provided (game loop mode), this returns empty state.
  const {
    portrait: msgPortrait,
    sceneImage: msgSceneImage,
    recentDiceRolls,
    recentInventoryChanges,
  } = useArtifactState(messages);

  // Pack-bundled location scene — the persistent "where you are" image.
  // The hook is no-op when either id is null, so safe to call always.
  const { scene: packScene } = useLocationScene(state.worldPackId, state.currentLocationId);

  // In gameStateMode, use context images; otherwise use message-derived images
  const portrait = gameStateMode
    ? state.currentPortrait
      ? {
          imageUrl: state.currentPortrait.imageUrl,
          caption: state.currentPortrait.caption,
          entityName: state.currentPortrait.entityName,
          imageType: "portrait" as const,
        }
      : null
    : msgPortrait;

  // Scene image precedence: pack-bundled location → context → message stream.
  // Pack-bundled wins because it's persistent and authored — the in-message
  // override only applies when the world hasn't told us where we are yet.
  const sceneImage = packScene.imageUrl
    ? {
        imageUrl: packScene.imageUrl,
        caption: packScene.description ?? undefined,
        entityName: packScene.name ?? undefined,
        imageType: "scene" as const,
      }
    : gameStateMode
      ? state.currentSceneImage
        ? {
            imageUrl: state.currentSceneImage.imageUrl,
            caption: state.currentSceneImage.caption,
            entityName: state.currentSceneImage.entityName,
            imageType: "scene" as const,
          }
        : null
      : msgSceneImage;

  const hasAnyContent =
    portrait || sceneImage || recentDiceRolls.length > 0 || recentInventoryChanges.length > 0;

  // Inner content — used both inside the PixelWindow wrapper and bare.
  // ScrollArea + spacing layout stays the same; only the outer chrome
  // differs. `bare` callers (e.g. the GameLogDrawer VISUAL tab) supply
  // their own scroll container, so we drop the ScrollArea there.
  const inner = (
    <div className="flex flex-col h-full min-h-0">
      <div className="space-y-4 pb-2 px-2">
        {!hasAnyContent ? (
          // Empty state — show placeholders
          <>
            <div>
              <SectionHeader label="Character" />
              <PortraitPlaceholder />
            </div>
            {gameStateMode && (
              <div>
                <SectionHeader label="Scene" />
                <ScenePlaceholder />
              </div>
            )}
            <div>
              <SectionHeader label="Map" />
              <MiniMapPlaceholder />
            </div>
          </>
        ) : (
          <>
            {/* Portrait */}
            {portrait ? (
              <div>
                <SectionHeader label="Character" />
                <ImageCard
                  imageUrl={portrait.imageUrl}
                  caption={portrait.caption}
                  entityName={portrait.entityName}
                  imageType="portrait"
                  status="complete"
                  className="my-0"
                />
              </div>
            ) : (
              <div>
                <SectionHeader label="Character" />
                <PortraitPlaceholder />
              </div>
            )}

            {/* Scene Image */}
            {sceneImage ? (
              <div>
                <SectionHeader label="Scene" />
                <ImageCard
                  imageUrl={sceneImage.imageUrl}
                  caption={sceneImage.caption}
                  entityName={sceneImage.entityName}
                  imageType="scene"
                  status="complete"
                  className="my-0"
                />
              </div>
            ) : gameStateMode ? (
              <div>
                <SectionHeader label="Scene" />
                <ScenePlaceholder />
              </div>
            ) : null}

            {/* Recent Dice Rolls */}
            {recentDiceRolls.length > 0 && (
              <div>
                <SectionHeader label="Recent Rolls" />
                <div className="space-y-1">
                  {recentDiceRolls.map((roll, i) => (
                    <DiceRollCard
                      key={i}
                      expression={roll.expression}
                      rolls={roll.rolls}
                      total={roll.total}
                      critical={roll.critical}
                      status="complete"
                      className="my-0 w-full"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Inventory Changes */}
            <InventorySection changes={recentInventoryChanges} />

            {/* Mini-map placeholder */}
            <div>
              <SectionHeader label="Map" />
              <MiniMapPlaceholder />
            </div>
          </>
        )}
      </div>
    </div>
  );

  if (bare) {
    return (
      <ScrollArea variant="pixel" className={cn("h-full", className)}>
        {inner}
      </ScrollArea>
    );
  }

  return (
    <PixelWindow title="Artifacts" fillContent className={cn("h-full", className)}>
      <ScrollArea variant="pixel" className="flex-1 min-h-0">
        {inner}
      </ScrollArea>
    </PixelWindow>
  );
}
