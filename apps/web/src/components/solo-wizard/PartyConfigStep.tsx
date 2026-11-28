"use client";

import { useState, useEffect, useCallback, useId } from "react";
import { Button, Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurface, typo } from "@/lib/styles";
import { Input } from "@mythxengine/glyphkit";
import type { ArchetypeData, PartyMember, PlaystyleOption } from "./types";
import { ArchetypesResponseSchema } from "./archetype-schema";

/**
 * Props for PartyConfigStep component
 */
export interface PartyConfigStepProps {
  /** World ID to fetch archetypes from */
  worldId: string;
  /** Player's selected archetype ID (excluded from party options) */
  playerArchetypeId: string;
  /** Whether AI party is enabled */
  partyEnabled: boolean;
  /** Selected party members */
  partyMembers: PartyMember[];
  /** Callback when party toggle changes */
  onToggleParty: (enabled: boolean) => void;
  /** Callback when a party member is added */
  onAddMember: (archetypeId: string, archetypeName: string) => void;
  /** Callback when a party member is removed */
  onRemoveMember: (archetypeId: string) => void;
  /** Callback when a party member's custom name changes */
  onSetMemberName: (archetypeId: string, name: string) => void;
  /** Callback when a party member's playstyle changes */
  onSetMemberPlaystyle: (archetypeId: string, playstyle: PlaystyleOption) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Toggle Switch component
 *
 * The switch is a real `<button role="switch">` (Enter/Space handled
 * natively), labelled and described by the text beside it. Clicking that
 * text toggles the switch too — a `<label>` can't forward clicks to a
 * non-labelable element (#1092).
 */
function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const toggle = () => onChange(!checked);

  return (
    <div className="flex items-start gap-4">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        onClick={toggle}
        className={cn(
          "relative flex-shrink-0 w-12 h-6 cursor-pointer",
          "border-2 rounded-none transition-none",
          checked
            ? "bg-(--accent) border-(--accent)"
            : "bg-(--surface-elevated) border-(--foreground-muted)/30"
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute top-0.5 w-4 h-4 rounded-none transition-none",
            checked
              ? "left-[calc(100%-1.25rem)] bg-(--accent-foreground)"
              : "left-0.5 bg-(--foreground-muted)"
          )}
        />
      </button>
      {/* The switch is keyboard-reachable on its own; this text is a
          pointer-only enlargement of its hit area, like a <label>. */}
      <div className="flex-1 cursor-pointer" onClick={toggle}>
        <span
          id={labelId}
          className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) block"
        >
          {label}
        </span>
        {description && (
          <span
            id={descriptionId}
            className={cn(typo.body, "text-(--foreground-muted) block mt-0.5")}
          >
            {description}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Mini archetype card for party selection
 */
function MiniArchetypeCard({
  archetype,
  selected,
  disabled,
  onClick,
}: {
  archetype: ArchetypeData;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={cn(
        pixelSurface,
        "rounded-none p-3 w-full text-left",
        "transition-none",
        disabled && "opacity-50 cursor-not-allowed",
        !disabled && "cursor-pointer hover:border-(--primary)/50",
        selected && "ring-2 ring-(--accent) border-(--accent)"
      )}
    >
      <div className="flex items-center gap-2">
        <Icon
          name="ui-star"
          size="sm"
          className={selected ? "text-(--accent)" : "text-(--primary)"}
        />
        <div className="flex-1 min-w-0">
          <h4 className={cn(typo.bodyPixel, "text-(--foreground) truncate")}>{archetype.name}</h4>
          <p className="text-[8px] text-(--foreground-muted) truncate">{archetype.tagline}</p>
        </div>
        {selected && (
          <Icon
            name="ui-check"
            size="xs"
            className="text-(--accent) flex-shrink-0"
            aria-label="Selected"
          />
        )}
      </div>
    </button>
  );
}

/**
 * Playstyle definitions with labels and short descriptions
 */
const PLAYSTYLE_OPTIONS: {
  value: PlaystyleOption;
  label: string;
  description: string;
}[] = [
  {
    value: "tactical",
    label: "Tactical",
    description: "Strategic, calculated decisions focused on optimal outcomes",
  },
  {
    value: "roleplay",
    label: "Roleplay",
    description: "Deep character immersion and narrative-driven choices",
  },
  {
    value: "cautious",
    label: "Cautious",
    description: "Careful, risk-averse, methodical approach",
  },
  {
    value: "reckless",
    label: "Reckless",
    description: "Bold, high-risk actions and improvised solutions",
  },
];

/**
 * Party member preview card with inline name input and playstyle selector
 */
function PartyMemberPreview({
  member,
  onRemove,
  onNameChange,
  onPlaystyleChange,
}: {
  member: PartyMember;
  onRemove: () => void;
  onNameChange: (name: string) => void;
  onPlaystyleChange: (playstyle: PlaystyleOption) => void;
}) {
  const activePlaystyle = member.playstyle ?? "tactical";

  return (
    <div
      className={cn(
        "flex flex-col gap-2 px-3 py-2",
        "bg-(--accent)/10 border border-(--accent)/30",
        "rounded-none"
      )}
    >
      {/* Archetype label + remove button */}
      <div className="flex items-center gap-2">
        <Icon name="ui-users" size="xs" className="text-(--accent)" />
        <span className={cn(typo.secondary, "text-(--accent) flex-1 truncate")}>
          {member.archetypeName}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="text-(--accent) hover:text-(--destructive)"
          aria-label={`Remove ${member.archetypeName} from party`}
        >
          <Icon name="ui-close" size="xs" />
        </button>
      </div>

      {/* Inline name input */}
      <Input
        type="text"
        value={member.customName || ""}
        onChange={(e) => onNameChange(e.target.value)}
        placeholder={member.archetypeName}
        variant="pixel"
        pixelFont
        className="h-7 text-[10px]"
        aria-label={`Name for ${member.archetypeName}`}
      />

      {/* Playstyle selector */}
      <div className="flex flex-col gap-1">
        <span className={cn(typo.label, "tracking-wide")}>Playstyle</span>
        <div className="grid grid-cols-2 gap-1">
          {PLAYSTYLE_OPTIONS.map(({ value, label, description }) => (
            <button
              key={value}
              type="button"
              onClick={() => onPlaystyleChange(value)}
              title={description}
              aria-label={`${label}: ${description}`}
              aria-pressed={activePlaystyle === value}
              className={cn(
                "px-2 py-1 rounded-none border text-left transition-none",
                typo.secondary,
                "leading-tight",
                activePlaystyle === value
                  ? "bg-(--accent) border-(--accent) text-(--accent-foreground)"
                  : "bg-(--surface-elevated) border-(--foreground-muted)/30 text-(--foreground-muted) hover:border-(--primary)/50"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * PartyConfigStep - Step 4 of the solo wizard
 *
 * Optionally configure AI party members to accompany the player.
 *
 * @example
 * ```tsx
 * <PartyConfigStep
 *   worldId={state.worldId}
 *   playerArchetypeId={state.archetypeId}
 *   partyEnabled={state.aiParty.enabled}
 *   partyMembers={state.aiParty.members}
 *   onToggleParty={(enabled) => dispatch({ type: "TOGGLE_PARTY", enabled })}
 *   onAddMember={(id, name) => dispatch({ type: "ADD_PARTY_MEMBER", archetypeId: id, archetypeName: name })}
 *   onRemoveMember={(id) => dispatch({ type: "REMOVE_PARTY_MEMBER", archetypeId: id })}
 * />
 * ```
 */
export function PartyConfigStep({
  worldId,
  playerArchetypeId,
  partyEnabled,
  partyMembers,
  onToggleParty,
  onAddMember,
  onRemoveMember,
  onSetMemberName,
  onSetMemberPlaystyle,
  className,
}: PartyConfigStepProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [archetypes, setArchetypes] = useState<ArchetypeData[]>([]);
  // Bumped by Retry so the fetch effect re-runs in place (never a page
  // reload, which would throw away the wizard's progress).
  const [reloadKey, setReloadKey] = useState(0);

  const maxPartySize = 3;
  const canAddMore = partyMembers.length < maxPartySize;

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
          console.error("[PartyConfig] Validation failed:", result.error.issues);
          throw new Error("Invalid response from server");
        }

        if (!controller.signal.aborted) {
          setArchetypes(result.data.archetypes);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("[PartyConfig] Error:", err);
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
  }, [worldId, reloadKey]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setArchetypes([]);
    // Re-run the fetch effect in place
    setReloadKey((key) => key + 1);
  }, []);

  // Filter out player's archetype from options
  const availableArchetypes = archetypes.filter((a) => a.id !== playerArchetypeId);

  const handleArchetypeClick = useCallback(
    (archetype: ArchetypeData) => {
      const isSelected = partyMembers.some((m) => m.archetypeId === archetype.id);
      if (isSelected) {
        onRemoveMember(archetype.id);
      } else if (canAddMore) {
        onAddMember(archetype.id, archetype.name);
      }
    },
    [partyMembers, canAddMore, onAddMember, onRemoveMember]
  );

  return (
    <div className={cn("space-y-4", className)}>
      {/* Description */}
      <p className="text-[length:var(--typo-label)] text-(--foreground-muted) text-center">
        Add AI companions to join your adventure (optional)
      </p>

      {/* Party toggle */}
      <div className={cn(pixelSurface, "rounded-none p-4")}>
        <ToggleSwitch
          checked={partyEnabled}
          onChange={onToggleParty}
          label="Enable AI Party"
          description="AI-controlled characters will accompany you on your adventure"
        />
      </div>

      {/* Party configuration */}
      {partyEnabled && (
        <>
          {/* Selected party members */}
          {partyMembers.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
                  Party Members ({partyMembers.length}/{maxPartySize})
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {partyMembers.map((member) => (
                  <PartyMemberPreview
                    key={member.archetypeId}
                    member={member}
                    onRemove={() => onRemoveMember(member.archetypeId)}
                    onNameChange={(name) => onSetMemberName(member.archetypeId, name)}
                    onPlaystyleChange={(playstyle) =>
                      onSetMemberPlaystyle(member.archetypeId, playstyle)
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* Available archetypes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
                {canAddMore ? "Select party members" : "Maximum party size reached"}
              </span>
              {loading && (
                <span className={cn(typo.body, "text-(--foreground-muted)")}>Loading...</span>
              )}
            </div>

            {/* Error state */}
            {error && (
              <div className={cn(pixelSurface, "rounded-none p-4 text-center")}>
                <Icon name="ui-close" size="md" className="mx-auto mb-2 text-(--destructive)" />
                <p className={cn(typo.bodyPixel, "text-(--destructive) mb-3")}>{error}</p>
                <Button variant="default" pixelFont onClick={handleRetry}>
                  Retry
                </Button>
              </div>
            )}

            {/* Loading skeletons */}
            {loading && !error && (
              <div className="grid gap-2 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className={cn(pixelSurface, "rounded-none p-3 animate-pixel-pulse")}>
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 bg-(--foreground-muted)/20 rounded-none" />
                      <div className="flex-1">
                        <div className="h-3 bg-(--foreground-muted)/20 rounded-none w-2/3 mb-1" />
                        <div className="h-2 bg-(--foreground-muted)/10 rounded-none w-full" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Archetype selection grid */}
            {!loading && !error && availableArchetypes.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {availableArchetypes.map((archetype) => {
                  const isSelected = partyMembers.some((m) => m.archetypeId === archetype.id);
                  const isDisabled = !isSelected && !canAddMore;

                  return (
                    <MiniArchetypeCard
                      key={archetype.id}
                      archetype={archetype}
                      selected={isSelected}
                      disabled={isDisabled}
                      onClick={() => handleArchetypeClick(archetype)}
                    />
                  );
                })}
              </div>
            )}

            {/* Empty state */}
            {!loading && !error && availableArchetypes.length === 0 && (
              <div className={cn(pixelSurface, "rounded-none p-4 text-center")}>
                <Icon
                  name="ui-users"
                  size="md"
                  className="mx-auto mb-2 text-(--foreground-muted)/50"
                />
                <p className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
                  No other archetypes available
                </p>
              </div>
            )}
          </div>
        </>
      )}

      {/* Solo play info */}
      {!partyEnabled && (
        <div className={cn(pixelSurface, "rounded-none p-4 text-center")}>
          <Icon name="ui-user" size="lg" className="mx-auto mb-3 text-(--primary)" />
          <p className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) mb-1">
            Solo Adventure
          </p>
          <p className={cn(typo.body, "text-(--foreground-muted)")}>
            You&apos;ll face the world alone. You can always add companions later.
          </p>
        </div>
      )}
    </div>
  );
}
