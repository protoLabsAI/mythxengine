/**
 * GlyphMotionProvider — turns animation on for the motion-free core.
 *
 * The top-level `@mythxengine/glyphkit` chunk never imports framer-motion;
 * core components (Button, Card, Dialog, Drawer, Icon, PixelToast) render
 * static DOM by default. Mounting this provider (once, near the app root)
 * injects a framer-motion-backed {@link GlyphMotionRuntime} so those same
 * components animate with their retro step-easing presets — no prop changes
 * required.
 *
 * @example
 * ```tsx
 * import { ThemeProvider, themeRegistry } from "@mythxengine/glyphkit";
 * import { GlyphMotionProvider } from "@mythxengine/glyphkit/motion";
 *
 * <ThemeProvider themes={themeRegistry}>
 *   <GlyphMotionProvider>
 *     <App />
 *   </GlyphMotionProvider>
 * </ThemeProvider>
 * ```
 */

"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MotionRuntimeProvider, type GlyphMotionRuntime } from "../motion-runtime/index.js";

/**
 * framer-motion adapted to GlyphKit's loose runtime contract. This is the
 * single cast site where framer-motion's precise prop types narrow to the
 * structural `GlyphMotionRuntime` surface the core components consume.
 */
export const glyphMotionRuntime: GlyphMotionRuntime = {
  motion: {
    div: motion.div as unknown as GlyphMotionRuntime["motion"]["div"],
    span: motion.span as unknown as GlyphMotionRuntime["motion"]["span"],
    button: motion.button as unknown as GlyphMotionRuntime["motion"]["button"],
  },
  AnimatePresence: AnimatePresence as unknown as GlyphMotionRuntime["AnimatePresence"],
};

export interface GlyphMotionProviderProps {
  children?: React.ReactNode;
}

/**
 * Enable framer-motion animation for all GlyphKit core components below
 * this provider. Without it, components degrade to static rendering.
 */
export function GlyphMotionProvider({ children }: GlyphMotionProviderProps) {
  return <MotionRuntimeProvider runtime={glyphMotionRuntime}>{children}</MotionRuntimeProvider>;
}
