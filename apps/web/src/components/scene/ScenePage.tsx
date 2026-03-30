"use client";

/**
 * ScenePage — Full-viewport page for a single act/scene.
 *
 * Selects the appropriate layout based on the `layout` prop (derived from
 * the frame_scene tool output), passes through image, narrative text, and
 * interactive tool cards. Supports streaming cursor and read-only history mode.
 *
 * Layout types:
 *  - splash       → SplashLayout (full-bleed image + overlay text)
 *  - exploration  → ExplorationLayout (image top + narrative below)
 *  - dialogue     → DialogueLayout (portrait left + speech right)
 *  - combat       → CombatLayout (initiative bar + battle scene + action tiers)
 *  - transition   → TransitionLayout (atmospheric image + centered text)
 */

import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SplashLayout } from "./layouts/SplashLayout";
import { ExplorationLayout } from "./layouts/ExplorationLayout";
import { DialogueLayout } from "./layouts/DialogueLayout";
import { CombatLayout } from "./layouts/CombatLayout";
import { TransitionLayout } from "./layouts/TransitionLayout";

// ─── Layout type ──────────────────────────────────────────────────────────────

export type SceneLayoutType =
  | "splash"
  | "exploration"
  | "dialogue"
  | "combat"
  | "transition";

// ─── Props ────────────────────────────────────────────────────────────────────

export interface ScenePageProps {
  /** Which layout to render */
  layout?: SceneLayoutType;

  // ── Image slot ─────────────────────────────────────────────────────────────
  /** Scene / background image URL */
  image?: string;

  // ── Text slots ─────────────────────────────────────────────────────────────
  /** Primary title text (location name, act title, NPC name) */
  title?: string;
  /** Narrative / description text (markdown supported) */
  narrative?: string;

  // ── Dialogue-specific slots ────────────────────────────────────────────────
  /** NPC portrait image URL or emoji — used by DialogueLayout */
  portrait?: string;
  /** NPC name — used by DialogueLayout */
  npcName?: string;

  // ── Combat-specific slots ──────────────────────────────────────────────────
  /** Initiative bar node — used by CombatLayout */
  initiativeBar?: ReactNode;
  /** Primary action tier tools — used by CombatLayout */
  primaryActions?: ReactNode;
  /** Secondary action tier tools — used by CombatLayout */
  secondaryActions?: ReactNode;

  // ── Generic tool slot ──────────────────────────────────────────────────────
  /** Tool cards: dice rolls, dialogue choices, action buttons, etc. */
  tools?: ReactNode;

  // ── Streaming / history ────────────────────────────────────────────────────
  /**
   * Whether the AI is currently streaming into this page.
   * When true and isReadOnly is false, a blinking cursor is shown at the
   * end of the narrative text.
   */
  isStreaming?: boolean;

  /**
   * Whether this is a historical page (already-completed act).
   * When true: interactive elements are hidden, streaming cursor is suppressed.
   */
  isReadOnly?: boolean;

  /** Additional CSS classes applied to the page root */
  className?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * ScenePage — renders one act as a full-viewport page.
 *
 * Delegates to one of five layout components based on the `layout` prop.
 * Defaults to ExplorationLayout when no layout is specified.
 */
export function ScenePage({
  layout = "exploration",
  image,
  title,
  narrative,
  portrait,
  npcName,
  initiativeBar,
  primaryActions,
  secondaryActions,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: ScenePageProps) {
  const sharedProps = {
    isStreaming,
    isReadOnly,
    className: cn("scene-page", className),
  };

  switch (layout) {
    case "splash":
      return (
        <SplashLayout
          {...sharedProps}
          image={image}
          title={title}
          subtitle={narrative}
          tools={tools}
        />
      );

    case "dialogue":
      return (
        <DialogueLayout
          {...sharedProps}
          portrait={portrait}
          npcName={npcName ?? title}
          narrative={narrative}
          tools={tools}
        />
      );

    case "combat":
      return (
        <CombatLayout
          {...sharedProps}
          initiativeBar={initiativeBar}
          image={image}
          title={title}
          narrative={narrative}
          primaryActions={primaryActions}
          secondaryActions={secondaryActions}
          tools={tools}
        />
      );

    case "transition":
      return (
        <TransitionLayout
          {...sharedProps}
          image={image}
          title={title}
          text={narrative}
          tools={tools}
        />
      );

    case "exploration":
    default:
      return (
        <ExplorationLayout
          {...sharedProps}
          image={image}
          title={title}
          narrative={narrative}
          tools={tools}
        />
      );
  }
}

export default ScenePage;
