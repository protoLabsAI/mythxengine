/**
 * Motion runtime context — the seam that keeps the top-level chunk motion-free.
 *
 * Core components (Button, Card, Dialog, Drawer, Icon, PixelToast) never import
 * framer-motion. Instead they ask this context for a {@link GlyphMotionRuntime}:
 *
 * - **No runtime provided** (default): components render static DOM. The
 *   `motion` prop and any passthrough animation props are accepted but
 *   silently dropped, so the API never breaks.
 * - **Runtime provided** (wrap the app in `GlyphMotionProvider` from
 *   `@mythxengine/glyphkit/motion`): components render through the injected
 *   framer-motion elements and animate exactly as before.
 *
 * The types here are deliberately loose structural stand-ins so neither the
 * runtime JS nor the emitted `.d.ts` of the top-level entry references
 * framer-motion. The `/motion` subpath owns the one cast from framer-motion's
 * precise types into this contract.
 */

"use client";

import * as React from "react";

/**
 * Opaque animation value handed to the motion runtime — a framer-motion
 * `Variants` map, animation target, transition config, etc. Typed as
 * `unknown` on purpose: the core chunk must not name framer-motion types,
 * and without a runtime these values are stripped before reaching the DOM.
 */
export type MotionAnimationValue = unknown;

/**
 * Animation passthrough props accepted by motion-capable core components
 * (Button, Card). With a motion runtime mounted they are forwarded to the
 * underlying framer-motion element; without one they are stripped.
 */
export interface GlyphMotionPassthroughProps {
  variants?: MotionAnimationValue;
  initial?: MotionAnimationValue;
  animate?: MotionAnimationValue;
  exit?: MotionAnimationValue;
  whileHover?: MotionAnimationValue;
  whileTap?: MotionAnimationValue;
  whileFocus?: MotionAnimationValue;
  whileDrag?: MotionAnimationValue;
  whileInView?: MotionAnimationValue;
  transition?: MotionAnimationValue;
  custom?: unknown;
  layout?: boolean | "position" | "size" | "preserve-aspect";
  layoutId?: string;
}

const MOTION_PASSTHROUGH_KEYS = [
  "variants",
  "initial",
  "animate",
  "exit",
  "whileHover",
  "whileTap",
  "whileFocus",
  "whileDrag",
  "whileInView",
  "transition",
  "custom",
  "layout",
  "layoutId",
] as const satisfies ReadonlyArray<keyof GlyphMotionPassthroughProps>;

/**
 * Remove all {@link GlyphMotionPassthroughProps} keys from a props object so
 * the remainder is safe to spread onto a plain DOM element.
 */
export function stripMotionProps<P extends GlyphMotionPassthroughProps>(
  props: P
): Omit<P, keyof GlyphMotionPassthroughProps> {
  const rest = { ...props } as Record<string, unknown>;
  for (const key of MOTION_PASSTHROUGH_KEYS) {
    delete rest[key];
  }
  return rest as unknown as Omit<P, keyof GlyphMotionPassthroughProps>;
}

/**
 * A motion-capable element component (structurally compatible with
 * framer-motion's `motion.div` / `motion.span` / `motion.button`).
 */
export type MotionElementComponent<
  E extends HTMLElement,
  A extends React.HTMLAttributes<E>,
> = React.ComponentType<A & GlyphMotionPassthroughProps & React.RefAttributes<E>>;

/**
 * The animation engine surface core components render through when a
 * provider is mounted. `@mythxengine/glyphkit/motion` supplies a
 * framer-motion-backed implementation via `GlyphMotionProvider`.
 */
export interface GlyphMotionRuntime {
  motion: {
    div: MotionElementComponent<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>;
    span: MotionElementComponent<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>;
    button: MotionElementComponent<
      HTMLButtonElement,
      React.ButtonHTMLAttributes<HTMLButtonElement>
    >;
  };
  AnimatePresence: React.ComponentType<{
    children?: React.ReactNode;
    mode?: "sync" | "wait" | "popLayout";
    initial?: boolean;
    /**
     * Fires once every exiting child has finished its exit animation.
     * Dialog and Drawer hold their focus trap (and defer the focus restore)
     * until this fires, and stop waiting after {@link GlyphMotionRuntime.maxExitMs}.
     */
    onExitComplete?: () => void;
  }>;
  /**
   * Longest exit animation this runtime runs, in milliseconds. Dialog and
   * Drawer keep their focus trap through the exit until `onExitComplete`
   * fires; if it never does, they end the exit on their own after this
   * bound so the trap and focus restore always finish. A runtime whose
   * exits can run longer than the default (1000ms) must set this to at
   * least its longest exit, or focus is restored before the surface has
   * left the screen.
   */
  maxExitMs?: number;
}

const MotionRuntimeContext = React.createContext<GlyphMotionRuntime | null>(null);

/**
 * Read the injected motion runtime. Returns `null` when no provider is
 * mounted — callers must fall back to static rendering.
 */
export function useMotionRuntime(): GlyphMotionRuntime | null {
  return React.useContext(MotionRuntimeContext);
}

export interface MotionRuntimeProviderProps {
  runtime: GlyphMotionRuntime;
  children?: React.ReactNode;
}

/**
 * Low-level provider for a custom {@link GlyphMotionRuntime}. Most apps
 * should use `GlyphMotionProvider` from `@mythxengine/glyphkit/motion`,
 * which wires in framer-motion.
 */
export function MotionRuntimeProvider({ runtime, children }: MotionRuntimeProviderProps) {
  return <MotionRuntimeContext.Provider value={runtime}>{children}</MotionRuntimeContext.Provider>;
}
