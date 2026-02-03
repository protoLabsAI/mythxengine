"use client";

import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Extended character snapshot with optional display fields
 */
interface ExtendedCharacterSnapshot extends CharacterSnapshot {
  class?: string;
  level?: number;
  stress?: {
    current: number;
    max: number;
    traumas?: string[];
  };
}
import { PixelTabs, PixelTabPanel } from "@/components/ui/pixel-tabs";
import { HPBar } from "@/components/game/HPBar";
import { StressBar } from "@/components/game/StressBar";
import { ConditionList } from "@/components/game/ConditionBadge";

/**
 * AttributeBar - Simple progress bar for character attributes (STR, DEX, etc.)
 * Different from StatBar in fantasy/ which is for HP/MP/Stamina with segments.
 */
interface AttributeBarProps {
  label: string;
  value: number;
  max?: number;
  showDiff?: { current: number; base: number };
}

function AttributeBar({ label, value, max = 20, showDiff }: AttributeBarProps) {
  const percentage = Math.min((value / max) * 100, 100);
  const diffValue = showDiff ? showDiff.current - showDiff.base : 0;

  return (
    <div className="flex items-center gap-3">
      <span className="w-12 font-pixel text-xs text-[var(--foreground-muted)] uppercase">
        {label}
      </span>
      <div className="flex-1 h-4 bg-[var(--background-tertiary)] border border-[var(--foreground-muted)]/30 relative">
        <div
          className="h-full bg-[var(--primary)] transition-none"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="w-8 font-mono text-sm text-[var(--foreground)]">
        {value}
      </span>
      {showDiff && diffValue !== 0 && (
        <span
          className={cn(
            "font-pixel text-xs",
            diffValue > 0 ? "text-green-400" : "text-red-400"
          )}
        >
          {diffValue > 0 ? `+${diffValue}` : diffValue}
        </span>
      )}
    </div>
  );
}

/**
 * Skill entry display
 */
interface SkillEntryProps {
  name: string;
  rank: number;
  maxRank?: number;
  modifier?: number;
}

function SkillEntry({ name, rank, maxRank = 5, modifier }: SkillEntryProps) {
  return (
    <div className="flex items-center justify-between py-1 border-b border-[var(--foreground-muted)]/10">
      <span className="font-pixel text-xs text-[var(--foreground)]">{name}</span>
      <div className="flex items-center gap-2">
        <div className="flex gap-0.5">
          {Array.from({ length: maxRank }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "w-2 h-2",
                i < rank
                  ? "bg-[var(--accent)]"
                  : "bg-[var(--foreground-muted)]/20"
              )}
            />
          ))}
        </div>
        {modifier !== undefined && modifier !== 0 && (
          <span
            className={cn(
              "font-mono text-xs",
              modifier > 0 ? "text-green-400" : "text-red-400"
            )}
          >
            {modifier > 0 ? `+${modifier}` : modifier}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Tab definitions for character screen
 */
const TABS = [
  { id: "stats", label: "STATS" },
  { id: "equipment", label: "EQUIPMENT" },
  { id: "skills", label: "SKILLS" },
  { id: "background", label: "BACKGROUND" },
];

/**
 * Props for CharacterStatusScreen component
 */
export interface CharacterStatusScreenProps {
  /** Character data */
  character: ExtendedCharacterSnapshot;
  /** Character abilities/stats */
  abilities?: Record<string, number>;
  /** Character skills */
  skills?: { name: string; rank: number; modifier?: number }[];
  /** Character backstory/notes */
  backstory?: string;
  /** Equipment summary (if not showing full equipment) */
  equipmentSummary?: string[];
  /** Currently active tab */
  activeTab?: string;
  /** Callback for tab change */
  onTabChange?: (tabId: string) => void;
  /** Callback for back/close action */
  onBack?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Pixel-perfect container styles
 */
const pixelSurface =
  "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * CharacterStatusScreen - Full character status display
 *
 * Layout:
 * ```
 * ┌────────────────┬─────────────────────────┐
 * │  CHARACTER     │     STATS & ABILITIES   │
 * │  (portrait)    │  STR: ████████░░  14    │
 * │                │  DEX: ██████░░░░  12    │
 * ├────────────────┼─────────────────────────┤
 * │  CONDITIONS    │  [Stats][Equipment][Skills][BG]
 * └────────────────┴─────────────────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <CharacterStatusScreen
 *   character={selectedCharacter}
 *   abilities={{ str: 14, dex: 12, con: 13 }}
 *   skills={characterSkills}
 *   onBack={() => closeScreen()}
 * />
 * ```
 */
export function CharacterStatusScreen({
  character,
  abilities = {},
  skills = [],
  backstory,
  equipmentSummary = [],
  activeTab: controlledTab,
  onTabChange,
  onBack: _onBack,
  className,
}: CharacterStatusScreenProps) {
  const [internalTab, setInternalTab] = useState("stats");
  const activeTab = controlledTab ?? internalTab;

  const handleTabChange = (tabId: string) => {
    setInternalTab(tabId);
    onTabChange?.(tabId);
  };

  // Default abilities if not provided
  const defaultAbilities = useMemo(
    () => ({
      STR: abilities.str ?? abilities.STR ?? abilities.strength ?? 10,
      DEX: abilities.dex ?? abilities.DEX ?? abilities.dexterity ?? 10,
      CON: abilities.con ?? abilities.CON ?? abilities.constitution ?? 10,
      INT: abilities.int ?? abilities.INT ?? abilities.intelligence ?? 10,
      WIS: abilities.wis ?? abilities.WIS ?? abilities.wisdom ?? 10,
      CHA: abilities.cha ?? abilities.CHA ?? abilities.charisma ?? 10,
    }),
    [abilities]
  );

  return (
    <div
      className={cn(
        "grid gap-4 h-full",
        "grid-cols-[240px_1fr]",
        "grid-rows-[1fr_auto]",
        className
      )}
    >
      {/* Character Portrait & Info (left column) */}
      <section
        className={cn(pixelSurface, "p-4 flex flex-col")}
        aria-label="Character info"
      >
        {/* Portrait placeholder */}
        <div className="w-full aspect-square bg-[var(--background-tertiary)] border border-[var(--foreground-muted)]/30 mb-4 flex items-center justify-center">
          <span className="text-6xl">🧙</span>
        </div>

        {/* Name & Class */}
        <h2 className="font-pixel text-lg text-[var(--foreground)] mb-1">
          {character.name}
        </h2>
        {character.class && (
          <p className="font-pixel text-xs text-[var(--primary)] mb-4">
            {character.class}
            {character.level && ` Lv.${character.level}`}
          </p>
        )}

        {/* HP Bar */}
        <div className="mb-3">
          <HPBar
            current={character.hp}
            max={character.maxHp}
            variant="default"
          />
        </div>

        {/* Stress Bar (if applicable) */}
        {character.stress && (
          <div className="mb-3">
            <StressBar
              current={character.stress.current}
              max={character.stress.max}
            />
          </div>
        )}

        {/* Conditions */}
        {character.conditions.length > 0 && (
          <div className="mt-auto">
            <h3 className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
              CONDITIONS
            </h3>
            <ConditionList conditions={character.conditions} variant="compact" />
          </div>
        )}
      </section>

      {/* Main Content Area (right column) */}
      <section className={cn(pixelSurface, "p-0 flex flex-col overflow-hidden")}>
        {/* Tab Bar */}
        <PixelTabs
          tabs={TABS}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          pixelFont
        />

        {/* Tab Content */}
        <div className="flex-1 overflow-auto p-4">
          {/* Stats Tab */}
          <PixelTabPanel id="stats" activeTab={activeTab}>
            <h3 className="font-pixel text-sm text-[var(--foreground)] mb-4">
              ABILITIES
            </h3>
            <div className="space-y-3">
              {Object.entries(defaultAbilities).map(([key, value]) => (
                <AttributeBar key={key} label={key} value={value} max={20} />
              ))}
            </div>
          </PixelTabPanel>

          {/* Equipment Tab */}
          <PixelTabPanel id="equipment" activeTab={activeTab}>
            <h3 className="font-pixel text-sm text-[var(--foreground)] mb-4">
              EQUIPPED ITEMS
            </h3>
            {equipmentSummary.length > 0 ? (
              <ul className="space-y-2">
                {equipmentSummary.map((item, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 p-2 bg-[var(--background-tertiary)]"
                  >
                    <span className="text-lg">⚔️</span>
                    <span className="font-pixel text-xs text-[var(--foreground)]">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
                No equipment to display
              </p>
            )}
          </PixelTabPanel>

          {/* Skills Tab */}
          <PixelTabPanel id="skills" activeTab={activeTab}>
            <h3 className="font-pixel text-sm text-[var(--foreground)] mb-4">
              SKILLS
            </h3>
            {skills.length > 0 ? (
              <div className="space-y-1">
                {skills.map((skill, i) => (
                  <SkillEntry
                    key={i}
                    name={skill.name}
                    rank={skill.rank}
                    modifier={skill.modifier}
                  />
                ))}
              </div>
            ) : (
              <p className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
                No skills to display
              </p>
            )}
          </PixelTabPanel>

          {/* Background Tab */}
          <PixelTabPanel id="background" activeTab={activeTab}>
            <h3 className="font-pixel text-sm text-[var(--foreground)] mb-4">
              BACKSTORY
            </h3>
            {backstory ? (
              <p className="text-sm text-[var(--foreground-secondary)] leading-relaxed whitespace-pre-wrap">
                {backstory}
              </p>
            ) : (
              <p className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
                No backstory written yet
              </p>
            )}
          </PixelTabPanel>
        </div>
      </section>

      {/* Navigation hint */}
      <div className="col-span-2 text-center">
        <p className="font-pixel text-xs text-[var(--foreground-muted)]">
          ←→ to switch tabs • Esc to back
        </p>
      </div>
    </div>
  );
}

export default CharacterStatusScreen;
