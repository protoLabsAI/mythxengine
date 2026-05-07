"use client";

import { useState, useCallback, useEffect } from "react";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { pixelSurface, typo } from "@/lib/styles";
import { Input } from "@/components/ui/input";

/**
 * Props for CharacterNameStep component
 */
export interface CharacterNameStepProps {
  /** Current character name */
  characterName: string;
  /** Callback when name changes */
  onNameChange: (name: string) => void;
  /** Selected world name for context */
  worldName: string | null;
  /** Selected archetype name for context */
  archetypeName: string | null;
  /** World ID for fetching name suggestions */
  worldId: string | null;
  /** Archetype ID for context-aware name suggestions */
  archetypeId: string | null;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Name validation
 */
function validateName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return null; // Empty is fine — auto-generated on submit
  }
  if (trimmed.length < 2) {
    return "Name must be at least 2 characters";
  }
  if (trimmed.length > 30) {
    return "Name must be 30 characters or less";
  }
  // Basic alphanumeric + spaces check
  if (!/^[a-zA-Z0-9\s'-]+$/.test(trimmed)) {
    return "Name can only contain letters, numbers, spaces, hyphens, and apostrophes";
  }
  return null;
}

/**
 * Fetch name suggestions from API
 */
async function fetchNameSuggestions(
  worldId: string,
  archetypeId?: string | null
): Promise<string[]> {
  try {
    const params = new URLSearchParams();
    if (archetypeId) params.set("archetypeId", archetypeId);
    const response = await fetch(`/api/worlds/${worldId}/name-suggestions?${params}`);
    if (!response.ok) {
      return [];
    }
    const data = await response.json();
    return data.suggestions || [];
  } catch {
    return [];
  }
}

/**
 * CharacterNameStep - Step 3 of the solo wizard
 *
 * Enter a name for your character with context about selected world and archetype.
 *
 * @example
 * ```tsx
 * <CharacterNameStep
 *   characterName={state.characterName}
 *   onNameChange={(name) => dispatch({ type: "SET_NAME", name })}
 *   worldName={state.worldName}
 *   archetypeName={state.archetypeName}
 * />
 * ```
 */
export function CharacterNameStep({
  characterName,
  onNameChange,
  worldName,
  archetypeName,
  worldId,
  archetypeId,
  className,
}: CharacterNameStepProps) {
  const [touched, setTouched] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Fetch suggestions from API based on world NPCs
  useEffect(() => {
    if (worldId) {
      setLoadingSuggestions(true);
      fetchNameSuggestions(worldId, archetypeId)
        .then((names) => setSuggestions(names.slice(0, 4)))
        .finally(() => setLoadingSuggestions(false));
    }
  }, [worldId]);

  const validationError = touched ? validateName(characterName) : null;
  const isValid = !validateName(characterName);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onNameChange(e.target.value);
    },
    [onNameChange]
  );

  const handleBlur = useCallback(() => {
    setTouched(true);
  }, []);

  const handleSuggestionClick = useCallback(
    (name: string) => {
      onNameChange(name);
      setTouched(true);
    },
    [onNameChange]
  );

  const handleRefreshSuggestions = useCallback(() => {
    if (worldId) {
      setLoadingSuggestions(true);
      fetchNameSuggestions(worldId, archetypeId)
        .then((names) => setSuggestions(names.slice(0, 4)))
        .finally(() => setLoadingSuggestions(false));
    }
  }, [worldId]);

  return (
    <div className={cn("space-y-4 max-w-md mx-auto", className)}>
      {/* Description */}
      <p className="text-[length:var(--typo-label)] text-(--foreground-muted) text-center">
        What shall your hero be called?
      </p>

      {/* Context badges */}
      {(worldName || archetypeName) && (
        <div className="flex items-center justify-center gap-3 flex-wrap">
          {worldName && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-2 py-1",
                "bg-(--surface) border border-(--foreground-muted)/30",
                typo.secondary,
                "text-(--foreground-muted)",
                "rounded-none"
              )}
            >
              <Icon name="ui-globe" size="xs" aria-hidden />
              {worldName}
            </span>
          )}
          {archetypeName && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-2 py-1",
                "bg-(--accent)/10 border border-(--accent)/30",
                typo.secondary,
                "text-(--accent)",
                "rounded-none"
              )}
            >
              <Icon name="ui-star" size="xs" aria-hidden />
              {archetypeName}
            </span>
          )}
        </div>
      )}

      {/* Name input */}
      <div className="space-y-2">
        <label
          htmlFor="character-name"
          className={cn("block", typo.bodyPixel, "text-(--foreground-muted)")}
        >
          Character Name
        </label>
        <div className="relative">
          <Input
            id="character-name"
            type="text"
            value={characterName}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="Leave blank to auto-generate..."
            variant="pixel"
            pixelFont
            className={cn(
              "w-full text-[length:var(--typo-title)]",
              validationError && "border-(--destructive) focus-visible:ring-(--destructive)"
            )}
            aria-invalid={!!validationError}
            aria-describedby={validationError ? "name-error" : undefined}
            autoComplete="off"
            autoFocus
          />
          {isValid && characterName.trim() && (
            <Icon
              name="ui-check"
              size="sm"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-(--success)"
              aria-hidden
            />
          )}
        </div>
        {validationError && (
          <p id="name-error" className={cn(typo.bodyPixel, "text-(--destructive)")} role="alert">
            {validationError}
          </p>
        )}
      </div>

      {/* Name suggestions - only show if we have suggestions or are loading */}
      {(suggestions.length > 0 || loadingSuggestions) && (
        <div className={cn(pixelSurface, "rounded-none p-4")}>
          <div className="flex items-center justify-between mb-3">
            <span className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
              Need inspiration?
            </span>
            <PixelButton
              onClick={handleRefreshSuggestions}
              disabled={loadingSuggestions}
              className={cn(
                "text-(--foreground-muted) hover:text-(--foreground) bg-transparent border-none p-0",
                loadingSuggestions && "animate-pixel-spin"
              )}
              aria-label="Refresh suggestions"
            >
              <Icon name="ui-refresh" size="sm" />
            </PixelButton>
          </div>
          <div className="flex flex-wrap gap-2">
            {loadingSuggestions ? (
              <span className={cn(typo.body, "text-(--foreground-muted)")}>
                Loading suggestions...
              </span>
            ) : (
              suggestions.map((name) => (
                <PixelButton
                  key={name}
                  onClick={() => handleSuggestionClick(name)}
                  className={cn(
                    "px-3 py-1.5 rounded-none",
                    typo.bodyPixel,
                    "bg-(--surface-elevated) border border-(--foreground-muted)/30",
                    "text-(--foreground-muted) hover:text-(--foreground)",
                    "hover:border-(--primary)/50",
                    "transition-none"
                  )}
                >
                  {name}
                </PixelButton>
              ))
            )}
          </div>
        </div>
      )}

      {/* Character preview */}
      {isValid && characterName.trim() && archetypeName && (
        <div className={cn(pixelSurface, "rounded-none p-4 text-center")}>
          <div className="flex items-center justify-center gap-2 mb-2">
            <Icon name="ui-user" size="md" className="text-(--primary)" />
            <span className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
              {characterName.trim()}
            </span>
          </div>
          <p className={cn(typo.body, "text-(--foreground-muted)")}>
            {archetypeName} of {worldName}
          </p>
        </div>
      )}
    </div>
  );
}
