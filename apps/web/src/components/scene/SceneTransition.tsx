"use client";

/**
 * SceneTransition — SNES-authentic animated wrapper for scene changes.
 *
 * Uses AnimatePresence (mode='wait') so the exiting scene fully leaves before
 * the entering scene appears. Each scene type maps to a CSS keyframe animation
 * defined in globals.css:
 *
 *   splash     → scanline  (CRT boot wipe from top)
 *   combat     → flash     (white-flash hard cut)
 *   transition → dissolve  (pixelate atmospheric blend)
 *   dialogue   → slide-up  (character entrance rise)
 *   exploration → fade     (gentle crossfade)
 *
 * A fade-to-black overlay fires on "dramatic" transitions (combat, transition)
 * before the new scene enters, giving a classic SNES scene-change feel.
 *
 * Multiplayer note: the transition class is driven by PAGE_TRANSITION events
 * from the server-side event bus (same event for all players), so both host
 * and joiner see identical transitions.
 */

import { useRef, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { SceneLayoutType } from "@/components/scene/ScenePage";
import type { TransitionAnimationType } from "@/server/eventBus/types";

// ─── Transition map ────────────────────────────────────────────────────────────

/**
 * Maps SceneLayoutType → TransitionAnimationType.
 * Used when no server-provided transitionType is available (e.g. first load).
 */
export function sceneTypeToTransition(
  layout: SceneLayoutType
): TransitionAnimationType {
  switch (layout) {
    case "splash":
      return "scanline";
    case "combat":
      return "flash";
    case "transition":
      return "dissolve";
    case "dialogue":
      return "slide-up";
    case "exploration":
    default:
      return "fade";
  }
}

// ─── Dramatic scene types ──────────────────────────────────────────────────────

/**
 * Scene layouts that warrant a full fade-to-black overlay before the new scene
 * appears. These are "dramatic" transitions in SNES parlance.
 */
const DRAMATIC_TRANSITIONS = new Set<TransitionAnimationType>(["flash", "dissolve"]);

// ─── CSS class map ────────────────────────────────────────────────────────────

/**
 * Maps TransitionAnimationType → the CSS class from globals.css that drives
 * the enter animation on the new scene page.
 */
const TRANSITION_CSS_CLASS: Record<TransitionAnimationType, string> = {
  scanline: "page-transition-scanline",
  flash: "page-transition-flash",
  fade: "page-transition-fade",
  "slide-up": "page-transition-slide-up",
  dissolve: "page-transition-dissolve",
};

// ─── Animation durations (ms) — match globals.css ─────────────────────────────

const TRANSITION_DURATION: Record<TransitionAnimationType, number> = {
  scanline: 200,
  flash: 150,
  fade: 300,
  "slide-up": 250,
  dissolve: 300,
};

/** Duration of the fade-to-black overlay (ms) */
const FADE_TO_BLACK_DURATION_MS = 150;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface SceneTransitionProps {
  /**
   * Key that changes when the scene changes. AnimatePresence uses this to
   * detect enter/exit. Typically the act number or scene ID.
   */
  sceneKey: string | number;
  /**
   * The transition animation to play. When undefined the component falls back
   * to a plain fade.
   */
  transitionType?: TransitionAnimationType;
  /** Children — the ScenePage content to animate */
  children: React.ReactNode;
  /** Additional CSS classes applied to the motion wrapper */
  className?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * SceneTransition wraps a ScenePage with framer-motion AnimatePresence so
 * scene changes animate in and out cleanly. The exit variant fades out fast
 * while the enter variant delegates to the matching CSS keyframe class.
 */
export function SceneTransition({
  sceneKey,
  transitionType = "fade",
  children,
  className,
}: SceneTransitionProps) {
  const isDramatic = DRAMATIC_TRANSITIONS.has(transitionType);
  const enterCssClass = TRANSITION_CSS_CLASS[transitionType];
  const enterDuration = TRANSITION_DURATION[transitionType];

  // We use a ref to hold the overlay element so we can imperatively drive the
  // fade-to-black without a React state re-render (avoids layout thrash).
  const overlayRef = useRef<HTMLDivElement>(null);

  /**
   * Called by framer-motion's onAnimationStart when the enter animation begins.
   * For dramatic scenes we briefly show a black overlay that fades out, giving
   * the classic SNES "screen goes black → new scene appears" effect.
   */
  const handleEnterStart = useCallback(() => {
    if (!isDramatic || !overlayRef.current) return;
    const el = overlayRef.current;
    // Instantly opaque
    el.style.opacity = "1";
    el.style.transition = "none";
    // Kick off the fade-out on next frame so the browser paints black first
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transition = `opacity ${FADE_TO_BLACK_DURATION_MS}ms steps(4, end)`;
        el.style.opacity = "0";
      });
    });
  }, [isDramatic]);

  return (
    // Relative container so the overlay can be positioned correctly
    <div className="relative" style={{ isolation: "isolate" }}>
      {/* Fade-to-black overlay — only meaningful for dramatic transitions */}
      {isDramatic && (
        <div
          ref={overlayRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "#000",
            opacity: 0,
            pointerEvents: "none",
            zIndex: 50,
          }}
        />
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={sceneKey}
          className={`${enterCssClass}${className ? ` ${className}` : ""}`}
          // framer-motion initial/animate/exit variants
          // The CSS keyframe handles the enter animation via the class above.
          // We only need framer-motion to manage the EXIT (fade-out fast) so
          // the old page disappears before the new one starts its CSS animation.
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          // Keep framer-motion transitions minimal — the visual work is done by
          // the CSS keyframe. We just need a fast fade-out on exit.
          transition={{
            enter: { duration: enterDuration / 1000 },
            exit: { duration: 0.1 },
          }}
          onAnimationStart={handleEnterStart}
          // Ensure the CSS animation starts from the correct initial state
          style={{ willChange: "opacity, transform, clip-path, filter" }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default SceneTransition;
