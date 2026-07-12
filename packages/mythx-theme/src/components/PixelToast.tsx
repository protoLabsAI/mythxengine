/**
 * PixelToast - Fixed-position toast notification with 16-bit pixel aesthetic
 *
 * Matches GlyphKit design system:
 * - Pixel borders (no border-radius)
 * - Theme CSS variables
 * - Pixel font (font-pixel)
 * - Step-based pixel animation (no smooth easing) when a motion runtime is
 *   mounted (GlyphMotionProvider from @mythxengine/glyphkit/motion);
 *   otherwise renders statically
 * - Optional countdown display
 * - Optional error state with destructive colors
 * - Optional status variant (info/success/warning/error/loading) coloring
 *   the border + title indicator; `inline` renders in-flow for the
 *   `Toaster` viewport (see ./Toast.tsx)
 * - Zero injected CSS: the loading blink rides the generator-shipped
 *   `pixel-blink` keyframe
 */

"use client";

import React from "react";
import { pixelEasing, pixelDurations } from "../motion/core/pixel-easing.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import { buttonVariantPresets } from "../motion/variants/button.js";
import { useMotionRuntime, type GlyphMotionRuntime } from "../motion-runtime/index.js";

/**
 * Toast entrance/exit variants — pixel-perfect step animation from bottom
 * Uses retro4 easing (4 discrete steps) for authentic 16-bit feel
 */
const toastVariants = {
  hidden: {
    y: 24,
    opacity: 0,
  },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  exit: {
    y: 24,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

const reducedMotionVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
  exit: { opacity: 0 },
};

/** Status variants for PixelToast (and the Toaster queue built on it). */
export const PIXEL_TOAST_VARIANTS = ["info", "success", "warning", "error", "loading"] as const;
export type PixelToastVariant = (typeof PIXEL_TOAST_VARIANTS)[number];

/** Border/indicator color per toast variant (theme status tokens). */
const VARIANT_COLOR: Record<PixelToastVariant, string> = {
  info: "var(--info, var(--foreground))",
  success: "var(--success, var(--foreground))",
  warning: "var(--warning, var(--foreground))",
  error: "var(--destructive, var(--foreground))",
  loading: "var(--foreground)",
};

/**
 * Props for PixelToast component
 */
export interface PixelToastProps {
  /** Whether the toast is visible */
  open: boolean;
  /** Title text */
  title: string;
  /**
   * Status variant — colors the border and title indicator block
   * (`loading` blinks it). Omit for the neutral foreground-bordered look.
   */
  variant?: PixelToastVariant;
  /**
   * Render in-flow instead of fixed to the viewport corner — used by the
   * `Toaster` viewport to stack toasts. Default false (fixed bottom-right,
   * the standalone behavior).
   */
  inline?: boolean;
  /** Body text */
  message?: string;
  /** Countdown value to display (omit to hide countdown) */
  countdown?: number;
  /** Error message — triggers destructive styling */
  error?: string | null;
  /** Whether the primary action is loading */
  loading?: boolean;
  /** Label for the primary action button */
  actionLabel?: string;
  /** Called when primary action is triggered */
  onAction?: () => void;
  /** Label for the dismiss button */
  dismissLabel?: string;
  /** Called when dismissed */
  onDismiss?: () => void;
  /** Mouse enter handler (e.g. to pause countdown) */
  onMouseEnter?: React.MouseEventHandler<HTMLDivElement>;
  /** Mouse move handler */
  onMouseMove?: React.MouseEventHandler<HTMLDivElement>;
  /** Focus handler */
  onFocus?: React.FocusEventHandler<HTMLDivElement>;
  /** Extra CSS class */
  className?: string;
}

/**
 * Toast action button — retro press animation via the injected motion
 * runtime when available, plain button otherwise.
 */
function ToastButton({
  runtime,
  shouldReduceMotion,
  motionPreset,
  disabled = false,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  runtime: GlyphMotionRuntime | null;
  shouldReduceMotion: boolean;
  motionPreset: "ghost" | "pixel";
}) {
  if (!runtime || shouldReduceMotion) {
    return (
      <button type="button" disabled={disabled} {...props}>
        {children}
      </button>
    );
  }
  const MotionButton = runtime.motion.button;
  return (
    <MotionButton
      type="button"
      variants={buttonVariantPresets[motionPreset]}
      initial="initial"
      whileHover={disabled ? undefined : "hover"}
      whileTap={disabled ? undefined : "tap"}
      animate={disabled ? "disabled" : "initial"}
      disabled={disabled}
      {...props}
    >
      {children}
    </MotionButton>
  );
}

/**
 * PixelToast — Retro 16-bit toast notification
 *
 * @example
 * ```tsx
 * <PixelToast
 *   open={isOpen}
 *   title="Update Available"
 *   message="A new version is ready."
 *   countdown={countdown}
 *   loading={isLoading}
 *   error={error}
 *   actionLabel="Update"
 *   onAction={handleUpdate}
 *   dismissLabel="Dismiss"
 *   onDismiss={handleDismiss}
 * />
 * ```
 */
export function PixelToast({
  open,
  title,
  variant,
  inline = false,
  message,
  countdown,
  error,
  loading = false,
  actionLabel,
  onAction,
  onDismiss,
  dismissLabel,
  onMouseEnter,
  onMouseMove,
  onFocus,
  className,
}: PixelToastProps) {
  const shouldReduceMotion = useReducedMotion();
  const runtime = useMotionRuntime();
  const variants = shouldReduceMotion ? reducedMotionVariants : toastVariants;

  const borderColor = variant ? VARIANT_COLOR[variant] : "var(--foreground)";
  const role = variant === "error" ? "alert" : "status";
  const ariaLive = variant === "error" ? "assertive" : "polite";

  const containerStyle: React.CSSProperties = {
    ...(inline
      ? { position: "relative" as const }
      : { position: "fixed" as const, bottom: "24px", right: "24px", zIndex: 9999 }),
    maxWidth: "352px",
    width: "100%",
    backgroundColor: "var(--background)",
    color: "var(--foreground)",
    border: `4px solid ${borderColor}`,
    fontFamily: "var(--font-pixel)",
    padding: "16px 20px",
    pointerEvents: "auto",
  };

  const titleStyle: React.CSSProperties = {
    fontFamily: "var(--font-pixel)",
    fontWeight: 600,
    fontSize: "12px",
    marginBottom: "4px",
    color: "var(--foreground)",
    display: "flex",
    alignItems: "center",
    gap: "8px",
  };

  // Pixel status indicator — an 8×8 block in the variant color; the
  // loading variant blinks it via the generator-shipped `pixel-blink`
  // keyframe (no injected CSS).
  const indicatorStyle: React.CSSProperties = {
    display: "inline-block",
    width: "8px",
    height: "8px",
    flexShrink: 0,
    backgroundColor: borderColor,
    animation: variant === "loading" ? "pixel-blink 0.6s steps(2, end) infinite" : undefined,
  };

  const messageStyle: React.CSSProperties = {
    fontFamily: "var(--font-pixel)",
    fontSize: "10px",
    color: "var(--foreground)",
    opacity: 0.7,
    marginBottom: "12px",
  };

  const errorBoxStyle: React.CSSProperties = {
    backgroundColor: "var(--destructive)",
    color: "var(--foreground)",
    border: "2px solid var(--foreground)",
    padding: "8px 12px",
    fontSize: "10px",
    fontFamily: "var(--font-pixel)",
    marginBottom: "12px",
  };

  const buttonRowStyle: React.CSSProperties = {
    display: "flex",
    gap: "8px",
    justifyContent: "flex-end",
  };

  const dismissButtonStyle: React.CSSProperties = {
    padding: "6px 14px",
    fontFamily: "var(--font-pixel)",
    fontSize: "10px",
    border: "2px solid var(--foreground)",
    backgroundColor: "transparent",
    color: "var(--foreground)",
    cursor: "pointer",
  };

  const actionButtonStyle: React.CSSProperties = {
    padding: "6px 14px",
    fontFamily: "var(--font-pixel)",
    fontSize: "10px",
    border: "2px solid var(--foreground)",
    backgroundColor: loading ? "transparent" : "var(--primary)",
    color: "var(--foreground)",
    opacity: loading ? 0.5 : 1,
    cursor: loading ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px",
  };

  // Pixel-style loading indicator — blinking block, no smooth spinner.
  // Rides the generator's `pixel-blink` keyframe (shipped by
  // `generateUtilityCSS()` / the baseline stylesheet).
  const loadingDotStyle: React.CSSProperties = {
    display: "inline-block",
    width: "8px",
    height: "8px",
    backgroundColor: "var(--foreground)",
    opacity: 0.7,
    animation: "pixel-blink 0.6s steps(2, end) infinite",
  };

  const toastBody = (
    <>
      {/* Title (with variant indicator block) */}
      <p style={titleStyle}>
        {variant && <span aria-hidden="true" style={indicatorStyle} />}
        {title}
      </p>

      {/* Message with optional countdown */}
      {message !== undefined && (
        <p style={messageStyle}>
          {message}
          {countdown !== undefined && !loading && error == null && <> Auto in {countdown}s.</>}
        </p>
      )}

      {/* Error state */}
      {error != null && (
        <div role="alert" style={errorBoxStyle}>
          {error}
        </div>
      )}

      {/* Action buttons */}
      {(onDismiss !== undefined || onAction !== undefined) && (
        <div style={buttonRowStyle}>
          {onDismiss !== undefined && (
            <ToastButton
              runtime={runtime}
              shouldReduceMotion={shouldReduceMotion}
              motionPreset="ghost"
              onClick={onDismiss}
              aria-label={dismissLabel ?? "Dismiss"}
              style={dismissButtonStyle}
            >
              {dismissLabel ?? "DISMISS"}
            </ToastButton>
          )}
          {onAction !== undefined && (
            <ToastButton
              runtime={runtime}
              shouldReduceMotion={shouldReduceMotion}
              motionPreset="pixel"
              onClick={onAction}
              disabled={loading}
              aria-label={loading ? "Loading…" : (actionLabel ?? "Confirm")}
              aria-busy={loading}
              style={actionButtonStyle}
            >
              {loading && <span aria-hidden="true" style={loadingDotStyle} />}
              {loading ? "..." : (actionLabel ?? "CONFIRM")}
            </ToastButton>
          )}
        </div>
      )}
    </>
  );

  // Static fallback — no motion runtime mounted: mount/unmount without
  // the slide-up animation (see GlyphMotionProvider in /motion).
  if (!runtime) {
    if (!open) return null;
    return (
      <div
        key="pixel-toast"
        role={role}
        aria-live={ariaLive}
        style={containerStyle}
        className={className}
        onMouseEnter={onMouseEnter}
        onMouseMove={onMouseMove}
        onFocus={onFocus}
      >
        {toastBody}
      </div>
    );
  }

  const { AnimatePresence, motion } = runtime;
  const MotionDiv = motion.div;

  return (
    <AnimatePresence>
      {open && (
        <MotionDiv
          key="pixel-toast"
          role={role}
          aria-live={ariaLive}
          variants={variants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={containerStyle}
          className={className}
          onMouseEnter={onMouseEnter}
          onMouseMove={onMouseMove}
          onFocus={onFocus}
        >
          {toastBody}
        </MotionDiv>
      )}
    </AnimatePresence>
  );
}
