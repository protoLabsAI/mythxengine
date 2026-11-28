/**
 * Drawer — sliding edge panel with optional overlay.
 *
 * Sibling of `Dialog` — both are modal surfaces, but `Drawer` slides in
 * from an edge instead of scaling onto the page center. Use Drawer for
 * navigation, filter trays, inventory panels, settings sidebars, etc.
 * Use Dialog for confirmations and form modals.
 *
 * Animation comes from the existing dialog motion variants
 * (`slideTop/Bottom/Left/Right`), so the timing matches everything else
 * in the lib. Sets `aria-modal="true"` and traps focus while open, on the
 * same module-level trap stack as `Dialog`: Escape closes only the
 * topmost stacked modal surface. Click on the overlay closes by default.
 *
 * @example
 * <Drawer
 *   open={isOpen}
 *   onClose={() => setOpen(false)}
 *   side="right"
 *   size="md"
 * >
 *   <DrawerHeader>
 *     <DrawerTitle>Inventory</DrawerTitle>
 *   </DrawerHeader>
 *   <DrawerBody>…</DrawerBody>
 * </Drawer>
 */

"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.js";
import {
  slideTopVariants,
  slideBottomVariants,
  slideLeftVariants,
  slideRightVariants,
  overlayVariants,
} from "../motion/variants/dialog.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import { useMotionRuntime } from "../motion-runtime/index.js";
import { useFocusTrap } from "./focus-trap.js";

const drawerClassVariants = cva(
  [
    // Positioning is pure edge anchoring (top/left/right/bottom-0 per
    // side) — never transform/translate — so the slide motion presets,
    // which animate `transform` and rest at x/y 0, cannot knock the
    // surface off its anchor (same invariant as Dialog, #617).
    "fixed z-[1000] flex flex-col",
    "bg-[var(--surface)] text-[var(--foreground)]",
    "border-[var(--foreground-muted)]",
    "max-h-screen overflow-hidden",
  ].join(" "),
  {
    variants: {
      side: {
        top: "top-0 left-0 right-0 border-b-pixel-thick",
        bottom: "bottom-0 left-0 right-0 border-t-pixel-thick",
        left: "top-0 left-0 bottom-0 border-r-pixel-thick",
        right: "top-0 right-0 bottom-0 border-l-pixel-thick",
      },
      size: {
        sm: "",
        md: "",
        lg: "",
        full: "",
      },
    },
    compoundVariants: [
      // Top/bottom height; left/right width
      { side: "top", size: "sm", class: "h-32" },
      { side: "top", size: "md", class: "h-64" },
      { side: "top", size: "lg", class: "h-96" },
      { side: "top", size: "full", class: "h-screen" },
      { side: "bottom", size: "sm", class: "h-32" },
      { side: "bottom", size: "md", class: "h-64" },
      { side: "bottom", size: "lg", class: "h-96" },
      { side: "bottom", size: "full", class: "h-screen" },
      { side: "left", size: "sm", class: "w-64" },
      { side: "left", size: "md", class: "w-80" },
      { side: "left", size: "lg", class: "w-[28rem]" },
      { side: "left", size: "full", class: "w-screen" },
      { side: "right", size: "sm", class: "w-64" },
      { side: "right", size: "md", class: "w-80" },
      { side: "right", size: "lg", class: "w-[28rem]" },
      { side: "right", size: "full", class: "w-screen" },
    ],
    defaultVariants: {
      side: "right",
      size: "md",
    },
  }
);

const motionVariantsBySide = {
  top: slideTopVariants,
  bottom: slideBottomVariants,
  left: slideLeftVariants,
  right: slideRightVariants,
} as const;

export interface DrawerProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof drawerClassVariants> {
  open: boolean;
  onClose?: () => void;
  /** Show the overlay backdrop. Default true. */
  showOverlay?: boolean;
  /** Close when overlay is clicked. Default true. */
  closeOnOverlayClick?: boolean;
  /** Close on Escape. Default true. */
  closeOnEscape?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  children?: React.ReactNode;
}

export const Drawer = React.forwardRef<HTMLDivElement, DrawerProps>(
  (
    {
      open,
      onClose,
      side = "right",
      size,
      showOverlay = true,
      closeOnOverlayClick = true,
      closeOnEscape = true,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const shouldReduceMotion = useReducedMotion();
    const runtime = useMotionRuntime();

    // Internal handle on the surface for the focus trap, composed with the
    // forwarded ref so consumers still get the node.
    const surfaceRef = React.useRef<HTMLDivElement | null>(null);
    const composedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        surfaceRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      },
      [ref]
    );
    // `present` outlives `open` by the exit animation (same as Dialog,
    // #1035/#1139): under a motion runtime AnimatePresence keeps the panel
    // on screen after `open` turns false, so the trap (and with it focus
    // restoration) stays active until `onExitComplete`. Otherwise Tab would
    // escape and focus would jump to the opener while the drawer is still
    // sliding out. It turns true in the same render as `open`, so initial
    // focus is unchanged.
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
    // (e.g. a Dialog opened over this drawer) closes on one press (#1015).
    // A closing (exiting) drawer no longer requests close on Escape.
    useFocusTrap(
      surfaceRef,
      present,
      undefined,
      open && closeOnEscape && onClose ? onClose : undefined
    );

    const composedClass = cn(drawerClassVariants({ side, size, className }));

    const overlayStyle: React.CSSProperties = {
      position: "fixed",
      inset: 0,
      backgroundColor: "var(--surface-overlay, rgba(0,0,0,0.7))",
      zIndex: 999,
    };

    // Static fallback — no motion runtime mounted: mount/unmount without
    // the slide animation (see GlyphMotionProvider in /motion).
    if (!runtime) {
      if (!open) return null;
      return (
        <>
          {showOverlay && (
            <div
              key="drawer-overlay"
              onClick={() => closeOnOverlayClick && onClose?.()}
              style={overlayStyle}
            />
          )}
          <div
            key="drawer-surface"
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

    const overlayMotion = shouldReduceMotion
      ? { hidden: { opacity: 0 }, visible: { opacity: 1 }, exit: { opacity: 0 } }
      : overlayVariants;

    const drawerMotion = shouldReduceMotion
      ? { hidden: { opacity: 0 }, visible: { opacity: 1 }, exit: { opacity: 0 } }
      : motionVariantsBySide[side ?? "right"];

    const { AnimatePresence, motion } = runtime;
    const MotionDiv = motion.div;

    return (
      <AnimatePresence onExitComplete={handleExitComplete}>
        {open && (
          <>
            {showOverlay && (
              <MotionDiv
                key="drawer-overlay"
                variants={overlayMotion}
                initial="hidden"
                animate="visible"
                exit="exit"
                onClick={() => closeOnOverlayClick && onClose?.()}
                style={overlayStyle}
              />
            )}
            <MotionDiv
              key="drawer-surface"
              ref={composedRef}
              role="dialog"
              aria-modal="true"
              variants={drawerMotion}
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
Drawer.displayName = "Drawer";

export const DrawerHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col gap-1 p-4 flex-shrink-0",
        "border-b-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
DrawerHeader.displayName = "DrawerHeader";

export interface DrawerTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  pixelFont?: boolean;
}

export const DrawerTitle = React.forwardRef<HTMLHeadingElement, DrawerTitleProps>(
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
DrawerTitle.displayName = "DrawerTitle";

export const DrawerBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex-1 min-h-0 p-4 overflow-y-auto", className)} {...props} />
  )
);
DrawerBody.displayName = "DrawerBody";

export const DrawerFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex items-center justify-end gap-2 p-4 flex-shrink-0",
        "border-t-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
DrawerFooter.displayName = "DrawerFooter";

export { drawerClassVariants as drawerVariants };
