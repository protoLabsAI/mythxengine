"use client";

/**
 * ScenePanel — Persistent scene display showing current location
 *
 * Replaces the ArtifactPanel with a focused view of where the party is:
 * - Location image (from showSceneImage tool call) or styled placeholder
 * - Location name and description (extracted from messages)
 * - Connected locations as navigation buttons (sends move action via game loop)
 * - Active NPCs present at the location (from GameStateContext characters)
 * - Environmental atmosphere/details
 *
 * Driven by current AI message history; updates in real-time as new tool
 * calls arrive and game state changes.
 */

import React, { useMemo } from "react";
import type { UIMessage } from "ai";
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useGameState } from "@/contexts/GameStateContext";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SceneLocation {
  /** Location display name */
  name: string;
  /** Scene atmosphere or description */
  description?: string;
  /** Scene image URL */
  imageUrl?: string;
  /** Connected location names for navigation */
  connections?: string[];
  /** Environmental atmosphere details */
  atmosphere?: string;
}

export interface ScenePanelProps {
  /** AI SDK messages — scanned for scene tool calls */
  messages: UIMessage[];
  /** Callback to send a message to the game loop */
  sendMessage: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Additional CSS classes */
  className?: string;
}

// ─── Scene State Extraction ───────────────────────────────────────────────────

interface ExtractedSceneState {
  locationName: string | null;
  imageUrl: string | null;
  description: string | null;
  atmosphere: string | null;
  connections: string[];
}

type ToolArgs = Record<string, unknown>;

/**
 * Extracts the current scene state from message history.
 * Scans for showSceneImage, frame_scene, and suggest_scene_cut tool calls.
 * Returns the most recent values for each field.
 */
function useSceneState(messages: UIMessage[]): ExtractedSceneState {
  return useMemo(() => {
    let locationName: string | null = null;
    let imageUrl: string | null = null;
    let description: string | null = null;
    let atmosphere: string | null = null;
    let connections: string[] = [];

    for (const message of messages) {
      if (message.role !== "assistant") continue;

      for (const part of message.parts) {
        if (!isToolUIPart(part)) continue;

        const toolName = getToolName(part);
        const dynamicPart = part as DynamicToolUIPart;
        const state = dynamicPart.state;

        // Only use completed tool calls
        if (state !== "output-available") continue;

        const args = (dynamicPart.input ?? {}) as ToolArgs;
        const output = (dynamicPart.output ?? {}) as Record<string, unknown>;

        switch (toolName) {
          case "showSceneImage": {
            // showSceneImage: { imageUrl, caption, entityName }
            // entityName often contains the location name
            if (typeof args.imageUrl === "string") {
              imageUrl = args.imageUrl;
            }
            if (typeof args.entityName === "string") {
              locationName = args.entityName;
            } else if (typeof args.caption === "string") {
              locationName = args.caption;
            }
            break;
          }

          case "frame_scene": {
            // frame_scene output: { framing: { location, atmosphere }, description: { opening, atmosphere } }
            const framing = output.framing as Record<string, unknown> | undefined;
            const descOutput = output.description as Record<string, unknown> | undefined;

            if (framing) {
              if (typeof framing.location === "string") {
                locationName = framing.location;
              }
              if (typeof framing.atmosphere === "string") {
                atmosphere = framing.atmosphere;
              }
            }
            if (descOutput) {
              if (typeof descOutput.opening === "string") {
                description = descOutput.opening;
              }
              if (typeof descOutput.atmosphere === "string" && !atmosphere) {
                atmosphere = descOutput.atmosphere;
              }
            }
            // Extract location from input args if output doesn't have it
            if (!locationName && typeof args.locationName === "string") {
              locationName = args.locationName;
            }
            break;
          }

          case "suggest_scene_cut": {
            // suggest_scene_cut: { currentLocation, ... }
            if (typeof args.currentLocation === "string" && !locationName) {
              locationName = args.currentLocation;
            }
            break;
          }
        }
      }
    }

    return { locationName, imageUrl, description, atmosphere, connections };
  }, [messages]);
}

// ─── Scene Image Placeholder ──────────────────────────────────────────────────

function ScenePlaceholder({ locationName }: { locationName?: string | null }) {
  return (
    <div
      className="w-full flex items-center justify-center"
      style={{
        background: "var(--surface-elevated)",
        minHeight: 120,
        aspectRatio: "16/9",
        borderBottom: "2px solid var(--foreground-muted)",
        opacity: 0.6,
      }}
    >
      <div className="text-center px-4">
        <div className="text-3xl mb-2 opacity-40">&#127759;</div>
        <div className="font-pixel text-[9px] uppercase tracking-wider text-[var(--foreground-muted)]">
          {locationName ?? "Unknown Location"}
        </div>
        <div className="font-pixel text-[7px] text-[var(--foreground-muted)]/50 mt-1">
          Scene image not yet generated
        </div>
      </div>
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  return (
    <span
      className="font-pixel text-[8px] uppercase tracking-wider block mb-1"
      style={{ color: "var(--accent)" }}
    >
      {label}
    </span>
  );
}

// ─── Navigation Button ────────────────────────────────────────────────────────

function NavButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left px-3 py-2",
        "font-pixel text-[9px] text-[var(--foreground)]",
        "border border-[var(--foreground-muted)]/30",
        "hover:border-[var(--primary)]/60 hover:bg-[var(--primary)]/10",
        "transition-colors duration-100",
        "flex items-center gap-2"
      )}
      style={{ background: "var(--surface)" }}
    >
      <span style={{ color: "var(--primary)", fontSize: "10px" }}>&#8594;</span>
      {label}
    </button>
  );
}

// ─── NPC Badge ────────────────────────────────────────────────────────────────

function NPCBadge({ name }: { name: string }) {
  return (
    <div
      className="inline-flex items-center gap-1.5 px-2 py-1"
      style={{
        background: "var(--surface-elevated)",
        border: "1px solid var(--foreground-muted)",
        opacity: 0.9,
      }}
    >
      <span className="text-[10px]">&#129489;</span>
      <span className="font-pixel text-[8px] text-[var(--foreground)]">{name}</span>
    </div>
  );
}

// ─── Empty Scene State ────────────────────────────────────────────────────────

function EmptySceneState() {
  return (
    <div className="flex flex-col h-full items-center justify-center gap-3 py-8">
      <div className="text-4xl opacity-20">&#127760;</div>
      <div className="text-center">
        <div className="font-pixel text-[9px] uppercase tracking-wider text-[var(--foreground-muted)]">
          Scene Unset
        </div>
        <div className="font-pixel text-[7px] text-[var(--foreground-muted)]/60 mt-1 max-w-[160px] leading-relaxed">
          Begin your adventure to reveal the current scene
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * ScenePanel - Persistent scene display driven by game state and message history
 *
 * Shows the current location with image or placeholder, location name/description,
 * active NPCs, and navigation options. Navigation clicks send move actions via
 * the game loop sendMessage callback.
 */
export function ScenePanel({ messages, sendMessage, className }: ScenePanelProps) {
  const { state } = useGameState();
  const { locationName, imageUrl, description, atmosphere, connections } = useSceneState(messages);

  // Collect NPC characters (non-player characters from game state)
  const npcs = state.characters.filter((c) => !c.isPlayer);

  // Determine whether we have any content to show
  const hasContent = locationName || imageUrl || npcs.length > 0;

  // Handle navigation: send a move action as a player message
  const handleNavigate = async (destination: string) => {
    await sendMessage({ text: `Travel to ${destination}.` });
  };

  return (
    <PixelWindow
      title="Scene"
      fillContent
      className={cn("h-full", className)}
    >
      <div className="flex flex-col h-full min-h-0">
        <ScrollArea variant="pixel" className="flex-1 min-h-0">
          <div className="flex flex-col pb-2">
            {!hasContent ? (
              <EmptySceneState />
            ) : (
              <>
                {/* Scene Image or Placeholder */}
                {imageUrl ? (
                  <div className="w-full" style={{ borderBottom: "2px solid var(--foreground-muted)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt={locationName ?? "Scene"}
                      className="w-full object-cover"
                      style={{ display: "block", maxHeight: 180 }}
                    />
                  </div>
                ) : (
                  <ScenePlaceholder locationName={locationName} />
                )}

                {/* Location Info */}
                <div className="px-2 pt-3 space-y-3">
                  {/* Location Name */}
                  {locationName && (
                    <div>
                      <SectionHeader label="Location" />
                      <div
                        className="px-2 py-1.5"
                        style={{
                          background: "var(--surface-elevated)",
                          border: "1px solid var(--foreground-muted)",
                        }}
                      >
                        <span className="font-pixel text-[10px] text-[var(--foreground)]">
                          {locationName}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Description */}
                  {description && (
                    <div>
                      <SectionHeader label="Scene" />
                      <p
                        className="text-[10px] leading-relaxed px-1"
                        style={{ color: "var(--foreground-secondary)" }}
                      >
                        {description}
                      </p>
                    </div>
                  )}

                  {/* Atmosphere */}
                  {atmosphere && atmosphere !== description && (
                    <div>
                      <SectionHeader label="Atmosphere" />
                      <p
                        className="text-[9px] leading-relaxed px-1 italic"
                        style={{ color: "var(--foreground-muted)" }}
                      >
                        {atmosphere}
                      </p>
                    </div>
                  )}

                  {/* Present NPCs */}
                  {npcs.length > 0 && (
                    <div>
                      <SectionHeader label="Present" />
                      <div className="flex flex-wrap gap-1">
                        {npcs.map((npc) => (
                          <NPCBadge key={npc.id} name={npc.name} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Navigation Options */}
                  {connections.length > 0 && (
                    <div>
                      <SectionHeader label="Go To" />
                      <div className="space-y-1">
                        {connections.map((dest) => (
                          <NavButton
                            key={dest}
                            label={dest}
                            onClick={() => handleNavigate(dest)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </ScrollArea>
      </div>
    </PixelWindow>
  );
}
