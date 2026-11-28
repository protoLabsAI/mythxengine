/**
 * Dialog — composed modal primitive with retro motion + pixel styling.
 *
 * Wraps the animation-only `PixelDialog` with a centered surface, overlay,
 * and shadcn-style subcomponents (DialogHeader/Title/Description/Body/Footer/Close).
 * Falls back to a plain div when reduced motion is requested or `motion="none"`.
 *
 * A modal dialog always contains focus: while open, Tab/Shift+Tab cycle
 * inside the dialog (initial focus lands on `initialFocusRef` or the first
 * focusable element) and focus returns to the previously focused element
 * once the dialog has left the screen — after its exit animation when a
 * motion runtime is mounted. The trap shares the module-level trap stack with
 * `AlertDialog`, so stacked modal surfaces compose (topmost owns Tab).
 *
 * @example
 * <Dialog open={isOpen} onClose={() => setOpen(false)}>
 *   <DialogHeader>
 *     <DialogTitle>Confirm action</DialogTitle>
 *     <DialogDescription>This can't be undone.</DialogDescription>
 *   </DialogHeader>
 *   <DialogBody>Body content…</DialogBody>
 *   <DialogFooter>
 *     <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
 *     <Button variant="destructive" onClick={onConfirm}>Delete</Button>
 *   </DialogFooter>
 * </Dialog>
 */

"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.js";
import { dialogVariantPresets, overlayVariants } from "../motion/variants/dialog.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import { useMotionRuntime } from "../motion-runtime/index.js";
import { useFocusTrap } from "./focus-trap.js";

/**
 * Motion preset names for Dialog. Literal list (not `keyof typeof
 * dialogVariantPresets`) so the top-level `.d.ts` never references
 * framer-motion types; a unit test guards against drift.
 */
export const DIALOG_MOTION_PRESETS = [
  "slideTop",
  "slideBottom",
  "slideLeft",
  "slideRight",
  "scale",
  "scaleY",
  "fade",
  "overlay",
  "alert",
] as const;
export type DialogMotionPreset = (typeof DIALOG_MOTION_PRESETS)[number];

const dialogClassVariants = cva(
  [
    // Centering deliberately avoids transform/translate: motion presets
    // animate `transform` (x/y/scale) under GlyphMotionProvider, which
    // would clobber translate-based centering mid-animation (#617).
    // `inset-0` + auto margins center the fixed surface (explicit width
    // from the size variants, `h-fit` so the box doesn't stretch), leaving
    // `transform` entirely free for motion.
    "fixed inset-0 m-auto h-fit",
    "z-[1000]",
    "flex flex-col",
    "border-pixel-thick",
    "bg-[var(--surface)] text-[var(--foreground)]",
    "shadow-pixel-hard",
    "max-h-[calc(100vh-4rem)] overflow-hidden",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "border-[var(--foreground-muted)]",
        primary: "border-[var(--primary)]",
        destructive: "border-[var(--error)]",
        neon: "border-[var(--primary)] shadow-pixel-neon effect-crt",
      },
      size: {
        sm: "w-[min(20rem,calc(100vw-2rem))]",
        md: "w-[min(28rem,calc(100vw-2rem))]",
        lg: "w-[min(42rem,calc(100vw-2rem))]",
        xl: "w-[min(56rem,calc(100vw-2rem))]",
        full: "w-[calc(100vw-2rem)] max-w-[64rem]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

type MotionMode = DialogMotionPreset | "none";

export interface DialogProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof dialogClassVariants> {
  /** Controlled open state. */
  open: boolean;
  /** Called when the dialog requests to close (overlay click or programmatic). */
  onClose?: () => void;
  /** Motion preset (defaults to `scale`; pass `"none"` to skip animation). */
  motion?: MotionMode;
  /** Render the overlay backdrop (default true). */
  showOverlay?: boolean;
  /** Close when the overlay is clicked (default true). */
  closeOnOverlayClick?: boolean;
  /** Close on Escape key (default true). */
  closeOnEscape?: boolean;
  /**
   * Element to focus when the dialog opens. Defaults to the first
   * focusable element inside the dialog. The dialog always traps
   * Tab/Shift+Tab while open and returns focus to the previously focused
   * element on close; the trap shares the module-level trap stack, so
   * stacked modal surfaces compose (the topmost trap owns Tab).
   */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Accessible label. Required if no DialogTitle is rendered. */
  "aria-label"?: string;
  /** ID of an element that labels the dialog (typically a DialogTitle). */
  "aria-labelledby"?: string;
  /** Dialog contents. */
  children?: React.ReactNode;
}

export const Dialog = React.forwardRef<HTMLDivElement, DialogProps>(
  (
    {
      open,
      onClose,
      variant,
      size,
      motion: motionMode,
      showOverlay = true,
      closeOnOverlayClick = true,
      closeOnEscape = true,
      initialFocusRef,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const shouldReduceMotion = useReducedMotion();
    const runtime = useMotionRuntime();
    const resolvedMotion: MotionMode = motionMode ?? "scale";
    const skipMotion = shouldReduceMotion || resolvedMotion === "none";

    // Internal handle on the surface for the focus trap, composed with the
    // forwarded ref so consumers (e.g. AlertDialog) still get the node.
    const surfaceRef = React.useRef<HTMLDivElement | null>(null);
    const composedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        surfaceRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );
    // `present` outlives `open` by the exit animation: under a motion
    // runtime AnimatePresence keeps the surface on screen after `open`
    // turns false, so the trap (and with it focus restoration) must stay
    // active until `onExitComplete`. Otherwise focus would jump back to the
    // opener while the dialog is still visibly animating out. It turns true
    // in the same render as `open`, so initial focus is unchanged.
    const [exiting, setExiting] = React.useState(false);
    const [wasOpen, setWasOpen] = React.useState(open);
    if (open !== wasOpen) {
      setWasOpen(open);
      // Only an animated close leaves anything on screen; the static
      // fallback unmounts at once and restores immediately.
      setExiting(!open && runtime !== null);
    }
    const openRef = React.useRef(open);
    openRef.current = open;
    const handleExitComplete = React.useCallback(() => {
      // A reopen mid-exit keeps the surface; don't end its trap session.
      if (!openRef.current) setExiting(false);
    }, []);
    const present = open || (exiting && runtime !== null);

    // Escape goes through the shared trap stack: only the topmost modal
    // closes, and a held key's repeat never closes a second layer. A
    // closing (exiting) dialog no longer requests close on Escape.
    useFocusTrap(
      surfaceRef,
      present,
      initialFocusRef,
      open && closeOnEscape && onClose ? onClose : undefined
    );

    const handleOverlayClick = () => {
      if (closeOnOverlayClick && onClose) onClose();
    };

    const composedClass = cn(dialogClassVariants({ variant, size, className }));

    const overlayStyle: React.CSSProperties = {
      position: "fixed",
      inset: 0,
      backgroundColor: "var(--surface-overlay, rgba(0,0,0,0.7))",
      zIndex: 999,
    };

    // Static fallback — no motion runtime mounted: mount/unmount without
    // enter/exit animation (see GlyphMotionProvider in /motion).
    if (!runtime) {
      if (!open) return null;
      return (
        <>
          {showOverlay && (
            <div key="dialog-overlay" onClick={handleOverlayClick} style={overlayStyle} />
          )}
          <div
            key="dialog-surface"
            ref={composedRef}
            role="dialog"
            aria-modal="true"
            className={composedClass}
            {...props}
          >
            {children}
          </div>
        </>
      );
    }

    const overlayMotion = skipMotion
      ? { hidden: { opacity: 0 }, visible: { opacity: 1 }, exit: { opacity: 0 } }
      : overlayVariants;

    const dialogMotion = skipMotion
      ? { hidden: { opacity: 0 }, visible: { opacity: 1 }, exit: { opacity: 0 } }
      : dialogVariantPresets[resolvedMotion as DialogMotionPreset];

    const { AnimatePresence, motion } = runtime;
    const MotionDiv = motion.div;

    return (
      <AnimatePresence onExitComplete={handleExitComplete}>
        {open && (
          <>
            {showOverlay && (
              <MotionDiv
                key="dialog-overlay"
                variants={overlayMotion}
                initial="hidden"
                animate="visible"
                exit="exit"
                onClick={handleOverlayClick}
                style={overlayStyle}
              />
            )}
            <MotionDiv
              key="dialog-surface"
              ref={composedRef}
              role="dialog"
              aria-modal="true"
              variants={dialogMotion}
              initial="hidden"
              animate="visible"
              exit="exit"
              className={composedClass}
              {...props}
            >
              {children}
            </MotionDiv>
          </>
        )}
      </AnimatePresence>
    );
  }
);
Dialog.displayName = "Dialog";

export const DialogHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col gap-1 p-4",
        "border-b-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
DialogHeader.displayName = "DialogHeader";

export interface DialogTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  pixelFont?: boolean;
}

export const DialogTitle = React.forwardRef<HTMLHeadingElement, DialogTitleProps>(
  ({ className, pixelFont = true, ...props }, ref) => (
    <h2
      ref={ref}
      className={cn(
        "text-[length:var(--typo-title,16px)] font-semibold leading-none tracking-tight",
        "text-[var(--foreground)]",
        pixelFont && "font-pixel",
        className
      )}
      {...props}
    />
  )
);
DialogTitle.displayName = "DialogTitle";

export const DialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-[length:var(--typo-body,14px)] text-[var(--foreground-muted)]", className)}
    {...props}
  />
));
DialogDescription.displayName = "DialogDescription";

export const DialogBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("p-4 overflow-y-auto", className)} {...props} />
  )
);
DialogBody.displayName = "DialogBody";

export const DialogFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex items-center justify-end gap-2 p-4",
        "border-t-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
DialogFooter.displayName = "DialogFooter";

export interface DialogCloseProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Click handler — usually the dialog's `onClose`. */
  onClose?: () => void;
}

export const DialogClose = React.forwardRef<HTMLButtonElement, DialogCloseProps>(
  ({ className, onClose, onClick, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      onClick={(e) => {
        onClick?.(e);
        onClose?.();
      }}
      className={cn(
        "absolute right-2 top-2 p-1",
        "text-[var(--foreground-muted)] hover:text-[var(--foreground)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
        className
      )}
      aria-label="Close dialog"
      {...props}
    >
      {children ?? "✕"}
    </button>
  )
);
DialogClose.displayName = "DialogClose";

export { dialogClassVariants as dialogVariants };
