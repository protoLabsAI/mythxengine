"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  pixelFont?: boolean;
  /** Show a `*` required indicator after the label text. */
  required?: boolean;
  variant?: "default" | "pixel";
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, pixelFont, required, variant = "default", ...props }, ref) => {
    const isPixel = variant === "pixel";
    return (
      <label
        ref={ref}
        className={cn(
          "text-[length:var(--typo-body,14px)] font-medium leading-none",
          "text-[var(--foreground-secondary)]",
          "peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
          (isPixel || pixelFont) &&
            "font-pixel uppercase tracking-wider text-[length:var(--typo-label,11px)]",
          className
        )}
        {...props}
      >
        {children}
        {required && (
          <span className="ml-1 text-[var(--error)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
    );
  }
);
Label.displayName = "Label";
