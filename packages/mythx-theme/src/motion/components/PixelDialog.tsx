/**
 * PixelDialog - Animated modal/dialog with entry/exit effects
 */

import React from "react";
import { motion, AnimatePresence, type HTMLMotionProps } from "framer-motion";
import {
  dialogVariantPresets,
  overlayVariants,
  type DialogVariantPreset,
} from "../variants/dialog.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { useFocusTrap } from "../../components/focus-trap.js";

const noop = () => {};

/**
 * Props for PixelDialog component
 */
export interface PixelDialogProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  /** Whether the dialog is open */
  open: boolean;
  /** Called when the dialog should close */
  onClose?: () => void;
  /** Animation variant preset */
  variant?: DialogVariantPreset;
  /**
   * Whether to show the overlay backdrop. With it the dialog is modal and
   * announces itself as one (`role="dialog"` + `aria-modal="true"`, both
   * overridable via props); without it (e.g. `PixelAlert`) it stays a plain
   * animated surface.
   */
  showOverlay?: boolean;
  /** Whether clicking overlay closes the dialog */
  closeOnOverlayClick?: boolean;
  /** Whether Escape closes the dialog (default true) */
  closeOnEscape?: boolean;
  /** Children */
  children?: React.ReactNode;
}

/**
 * PixelDialog - A modal with pixel-perfect entry/exit animations
 *
 * @example
 * ```tsx
 * <PixelDialog
 *   open={isOpen}
 *   onClose={() => setIsOpen(false)}
 *   aria-label="Choose a path"
 *   variant="slideTop"
 * >
 *   <h2>Dialog Title</h2>
 *   <p>Dialog content here</p>
 * </PixelDialog>
 * ```
 */
export function PixelDialog({
  open,
  onClose,
  variant = "scale",
  showOverlay = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  children,
  className,
  style,
  ...props
}: PixelDialogProps) {
  const shouldReduceMotion = useReducedMotion();
  const variants = dialogVariantPresets[variant];
  const surfaceRef = React.useRef<HTMLDivElement | null>(null);

  // An overlaid PixelDialog is a modal, so its keyboard behavior must
  // match the aria-modal contract: move focus inside, contain Tab, and
  // restore focus when it closes. Overlay-less surfaces such as
  // PixelAlert remain ordinary animated panels.
  useFocusTrap(
    surfaceRef,
    open && showOverlay,
    undefined,
    closeOnEscape ? (onClose ?? noop) : undefined
  );

  const handleOverlayClick = () => {
    if (closeOnOverlayClick && onClose) {
      onClose();
    }
  };

  // Reduced motion versions
  const reducedVariants = shouldReduceMotion
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1 },
        exit: { opacity: 0 },
      }
    : variants;

  const reducedOverlayVariants = shouldReduceMotion
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1 },
        exit: { opacity: 0 },
      }
    : overlayVariants;

  return (
    <AnimatePresence>
      {open && (
        <>
          {showOverlay && (
            <motion.div
              key="overlay"
              variants={reducedOverlayVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={handleOverlayClick}
              style={{
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(0, 0, 0, 0.7)",
                zIndex: 999,
              }}
            />
          )}
          <motion.div
            key="dialog"
            ref={surfaceRef}
            // An overlaid dialog blocks the page, so it is modal: say so for
            // assistive tech and for app-level shortcuts that must stand
            // down while a modal is open (a global Escape, say).
            role={showOverlay ? "dialog" : undefined}
            aria-modal={showOverlay ? true : undefined}
            // Allows the focus trap to focus the surface when a consumer
            // renders no interactive children. Consumers can override it.
            tabIndex={showOverlay ? -1 : undefined}
            variants={reducedVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className={className}
            style={{
              position: "fixed",
              zIndex: 1000,
              ...style,
            }}
            {...props}
          >
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/**
 * PixelAlert - Positioned alert notification
 */
export interface PixelAlertProps extends Omit<PixelDialogProps, "variant" | "showOverlay"> {
  /** Position of the alert */
  position?: "top" | "bottom";
}

export function PixelAlert({ position = "top", children, style, ...props }: PixelAlertProps) {
  // Horizontal centering via inset + auto margins, NOT transform: the
  // motion presets animate `transform`, so a translateX(-50%) here would
  // be clobbered mid-animation and the alert would jump off-center (#617).
  const positionStyles: React.CSSProperties = {
    top: position === "top" ? "20px" : "auto",
    bottom: position === "bottom" ? "20px" : "auto",
    left: 0,
    right: 0,
    marginInline: "auto",
    width: "fit-content",
  };

  return (
    <PixelDialog
      variant="alert"
      showOverlay={false}
      closeOnOverlayClick={false}
      style={{ ...positionStyles, ...style }}
      {...props}
    >
      {children}
    </PixelDialog>
  );
}
