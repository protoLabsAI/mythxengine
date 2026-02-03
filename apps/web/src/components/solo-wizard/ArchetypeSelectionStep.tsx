"use client";

import { useState, useEffect, useCallback } from "react";
import { z } from "zod";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import type { ArchetypeData } from "./types";

/**
 * Pixel-perfect container styles
 */
const pixelSurface = "bg-(--surface) border-2 border-(--foreground-muted)/30";

/**
 * API response validation schema
 */
const ArchetypeApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  playstyle: z.string(),
  starting: z.object({
    abilities: z.object({
      STR: z.number(),
      AGI: z.number(),
      WIT: z.number(),
      CON: z.number(),
    }),
    hp: z.number(),
    maxHp: z.number(),
  }),
  startingItems: z.array(z.string()),
  features: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
    })
  ),
});

const ArchetypesResponseSchema = z.object({
  archetypes: z.array(ArchetypeApiSchema),
});

/**
 * Props for ArchetypeSelectionStep component
 */
export interface ArchetypeSelectionStepProps {
  /** World ID to fetch archetypes from */
  worldId: string;
  /** Currently selected archetype ID */
  selectedArchetypeId: string | null;
  /** Callback when an archetype is selected */
  onSelect: (archetypeId: string, archetypeName: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Props for ArchetypeCard component
 */
export interface ArchetypeCardProps {
  archetype: ArchetypeData;
  selected: boolean;
  onClick: () => void;
}

/**
 * Format ability modifier for display
 */
function formatModifier(value: number): string {
  if (value > 0) return `+${value}`;
  return `${value}`;
}

/**
 * Get color class for ability modifier
 */
function getModifierColor(value: number): string {
  if (value > 0) return "text-(--success)";
  if (value < 0) return "text-(--destructive)";
  return "text-(--foreground-muted)";
}

/**
 * ArchetypeCard - Card displaying archetype details with selection state
 */
export function ArchetypeCard({
  archetype,
  selected,
  onClick,
}: ArchetypeCardProps) {
  const [expanded, setExpanded] = useState(false);
  const { starting } = archetype;
  const hpPercent = (starting.hp / starting.maxHp) * 100;

  const handleToggleExpand = useCallback(
    (e: React.MouseEvent | React.KeyboardEvent) => {
      e.stopPropagation();
      if ("key" in e && e.key !== "Enter" && e.key !== " ") {
        return;
      }
      if ("key" in e) {
        e.preventDefault();
      }
      setExpanded((prev) => !prev);
    },
    []
  );

  return (
    <PixelButton
      onClick={onClick}
      className={cn(
        pixelSurface,
        "rounded-none p-4 w-full text-left",
        "cursor-pointer transition-none",
        "hover:border-(--primary)/50",
        selected && "ring-2 ring-(--accent) border-(--accent)"
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          <Icon
            name="ui-star"
            size="md"
            className={selected ? "text-(--accent)" : "text-(--primary)"}
          />
          <div>
            <h3 className="font-pixel text-sm text-(--foreground)">
              {archetype.name}
            </h3>
            <p className="text-[10px] text-(--foreground-muted)">
              {archetype.tagline}
            </p>
          </div>
        </div>
        {selected && (
          <Icon
            name="ui-check"
            size="sm"
            className="text-(--accent) flex-shrink-0"
            aria-label="Selected"
          />
        )}
      </div>

      {/* Ability scores */}
      <div className="flex gap-2 mb-3 flex-wrap">
        {(["STR", "AGI", "WIT", "CON"] as const).map((ability) => (
          <span
            key={ability}
            className={cn(
              "font-pixel text-[9px] px-1.5 py-0.5",
              "bg-(--surface-elevated) border border-(--foreground-muted)/20",
              "rounded-none"
            )}
          >
            <span className="text-(--foreground-muted)">{ability}</span>{" "}
            <span className={getModifierColor(starting.abilities[ability])}>
              {formatModifier(starting.abilities[ability])}
            </span>
          </span>
        ))}
      </div>

      {/* HP bar */}
      <div className="mb-3">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-pixel text-[9px] text-(--foreground-muted)">HP</span>
          <span className="font-pixel text-[9px] text-(--foreground)">
            {starting.hp}
          </span>
        </div>
        <div className="h-2 bg-(--surface-elevated) border border-(--foreground-muted)/20 rounded-none overflow-hidden">
          <div
            className="h-full bg-(--success) transition-none"
            style={{ width: `${hpPercent}%` }}
          />
        </div>
      </div>

      {/* Features (collapsible) */}
      {archetype.features.length > 0 && (
        <div className="border-t border-(--foreground-muted)/20 pt-2 mt-2">
          <div
            role="button"
            tabIndex={0}
            onClick={handleToggleExpand}
            onKeyDown={handleToggleExpand}
            className="flex items-center gap-1 text-[10px] font-pixel text-(--foreground-muted) hover:text-(--foreground) w-full cursor-pointer"
            aria-expanded={expanded}
          >
            <Icon
              name={expanded ? "ui-arrow-down" : "ui-arrow-right"}
              size="xs"
              aria-hidden
            />
            {archetype.features.length} Feature{archetype.features.length !== 1 ? "s" : ""}
          </div>

          {expanded && (
            <ul className="mt-2 space-y-1">
              {archetype.features.map((feature) => (
                <li
                  key={feature.id}
                  className="text-[9px] text-(--foreground-secondary) pl-3"
                >
                  <span className="text-(--foreground)">{feature.name}</span>
                  {" - "}
                  {feature.description}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </PixelButton>
  );
}

/**
 * ArchetypeCardSkeleton - Loading placeholder for ArchetypeCard
 */
export function ArchetypeCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(pixelSurface, "rounded-none p-4 animate-pixel-pulse", className)}>
      <div className="flex items-start gap-2 mb-3">
        <div className="w-6 h-6 bg-(--foreground-muted)/20 rounded-none" />
        <div className="flex-1">
          <div className="h-4 bg-(--foreground-muted)/20 rounded-none w-2/3 mb-2" />
          <div className="h-3 bg-(--foreground-muted)/10 rounded-none w-full" />
        </div>
      </div>
      <div className="flex gap-2 mb-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-5 w-12 bg-(--foreground-muted)/10 rounded-none" />
        ))}
      </div>
      <div className="h-2 bg-(--foreground-muted)/10 rounded-none w-full" />
    </div>
  );
}

/**
 * ArchetypeSelectionStep - Step 2 of the solo wizard
 *
 * Select a character class/archetype from the chosen world.
 *
 * @example
 * ```tsx
 * <ArchetypeSelectionStep
 *   worldId={state.worldId}
 *   selectedArchetypeId={state.archetypeId}
 *   onSelect={(id, name) => dispatch({ type: "SELECT_ARCHETYPE", archetypeId: id, archetypeName: name })}
 * />
 * ```
 */
export function ArchetypeSelectionStep({
  worldId,
  selectedArchetypeId,
  onSelect,
  className,
}: ArchetypeSelectionStepProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [archetypes, setArchetypes] = useState<ArchetypeData[]>([]);

  // Fetch archetypes from API
  useEffect(() => {
    const controller = new AbortController();

    const fetchArchetypes = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch(`/api/worlds/${worldId}/archetypes`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Failed to fetch archetypes: ${response.statusText}`);
        }

        const json = await response.json();
        const result = ArchetypesResponseSchema.safeParse(json);

        if (!result.success) {
          console.error("[ArchetypeSelection] Validation failed:", result.error.issues);
          throw new Error("Invalid response from server");
        }

        if (!controller.signal.aborted) {
          setArchetypes(result.data.archetypes);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("[ArchetypeSelection] Error:", err);
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load archetypes");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchArchetypes();

    return () => {
      controller.abort();
    };
  }, [worldId]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setArchetypes([]);
    // Trigger re-fetch by re-running effect
    window.location.reload();
  }, []);

  return (
    <div className={cn("space-y-6", className)}>
      {/* Header */}
      <div className="text-center">
        <h2 className="font-pixel text-lg text-(--foreground) mb-2">
          Choose Your Class
        </h2>
        <p className="text-xs text-(--foreground-muted)">
          Select an archetype for your character
        </p>
      </div>

      {/* Error state */}
      {error && (
        <div className={cn(pixelSurface, "rounded-none p-6 text-center")}>
          <Icon
            name="ui-close"
            size="lg"
            className="mx-auto mb-3 text-(--destructive)"
          />
          <p className="font-pixel text-sm text-(--destructive) mb-4">
            {error}
          </p>
          <PixelButton
            onClick={handleRetry}
            className={cn(
              "px-4 py-2 font-pixel text-xs",
              "bg-(--primary) text-(--primary-foreground)",
              "border-2 border-(--primary)",
              "rounded-none"
            )}
          >
            Retry
          </PixelButton>
        </div>
      )}

      {/* Loading state */}
      {loading && !error && (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <ArchetypeCardSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Archetypes grid */}
      {!loading && !error && archetypes.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {archetypes.map((archetype) => (
            <ArchetypeCard
              key={archetype.id}
              archetype={archetype}
              selected={archetype.id === selectedArchetypeId}
              onClick={() => onSelect(archetype.id, archetype.name)}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && archetypes.length === 0 && (
        <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
          <Icon
            name="ui-star"
            size="lg"
            className="mx-auto mb-3 text-(--foreground-muted)/50"
          />
          <p className="font-pixel text-sm text-(--foreground-muted)">
            No archetypes found for this world
          </p>
        </div>
      )}
    </div>
  );
}
