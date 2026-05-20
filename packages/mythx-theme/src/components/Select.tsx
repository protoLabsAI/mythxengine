"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  pixelFont?: boolean;
  variant?: "default" | "pixel";
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, variant = "default", pixelFont, children, ...props }, ref) => {
    const isPixel = variant === "pixel";
    return (
      <select
        ref={ref}
        className={cn(
          "flex h-9 w-full px-3 py-1 text-[length:var(--typo-body,14px)]",
          isPixel ? "rounded-none border-pixel" : "rounded-md border",
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
          "appearance-none bg-no-repeat bg-right pr-8",
          "[background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")]",
          "[background-position:right_0.5rem_center]",
          "transition-none cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          pixelFont && "font-pixel tracking-wider",
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);
Select.displayName = "Select";
