"use client";

/**
 * ArtifactPanel — Visual artifact display panel for the split-pane game view
 *
 * Shows:
 * - Character portrait (latest showPortrait tool call)
 * - Scene image (latest showSceneImage tool call)
 * - Recent dice roll visualizations (last 3)
 * - Expandable inventory change list (last 5)
 * - Mini-map placeholder
 *
 * Wrapped in a PixelWindow frame for consistent pixel-art styling.
 */

import React, { useState } from "react";
import type { UIMessage } from "ai";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { ImageCard } from "@/components/game-events/ImageCard";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useArtifactState } from "@/hooks/useArtifactState";
import { cn } from "@/lib/utils";

export interface ArtifactPanelProps {
  /** AI SDK messages — scanned for image/dice/inventory tool calls */
  messages: UIMessage[];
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
        <div className="text-2xl mb-1">👤</div>
        <div className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-muted)]">
          Portrait
        </div>
      </div>
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────

function SectionHeader({
  label,
  action,
}: {
  label: string;
  action?: React.ReactNode;
}) {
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
              className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)] hover:text-[var(--accent)] transition-colors"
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
            <span className="text-xs text-[var(--foreground)] truncate max-w-[70%]">
              {change.itemName}
            </span>
            <span
              className={cn(
                "font-pixel text-[8px] uppercase",
                change.acquired ? "text-[var(--success,#4ade80)]" : "text-[var(--error,#f87171)]"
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
 * Extracts and displays the latest portrait, scene image, recent dice rolls,
 * inventory changes, and a mini-map placeholder from the message history.
 *
 * Defaults to showing portrait + last scene image when available.
 */
export function ArtifactPanel({ messages, className }: ArtifactPanelProps) {
  const { portrait, sceneImage, recentDiceRolls, recentInventoryChanges } =
    useArtifactState(messages);

  const hasAnyContent =
    portrait || sceneImage || recentDiceRolls.length > 0 || recentInventoryChanges.length > 0;

  return (
    <PixelWindow
      title="Artifacts"
      fillContent
      className={cn("h-full", className)}
    >
      {/* Inner flex-col wrapper for proper layout within PixelWindow fillContent */}
      <div className="flex flex-col h-full min-h-0">
        <ScrollArea variant="pixel" className="flex-1 min-h-0">
          <div className="space-y-4 pb-2">
            {!hasAnyContent ? (
              // Empty state — show portrait placeholder + mini-map
              <>
                <div>
                  <SectionHeader label="Character" />
                  <PortraitPlaceholder />
                </div>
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
                {sceneImage && (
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
                )}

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
        </ScrollArea>
      </div>
    </PixelWindow>
  );
}
