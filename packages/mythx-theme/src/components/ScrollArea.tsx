"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface ScrollAreaProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: "default" | "pixel";
  /** Force pixel-style scrollbar (default mirrors `variant === "pixel"`). */
  pixelScrollbar?: boolean;
  orientation?: "vertical" | "horizontal" | "both";
}

export const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  (
    {
      className,
      children,
      variant = "default",
      pixelScrollbar,
      orientation = "vertical",
      ...props
    },
    ref
  ) => {
    const isPixel = variant === "pixel";
    const showPixelScrollbar = pixelScrollbar ?? isPixel;
    return (
      <div
        ref={ref}
        className={cn(
          "relative",
          orientation === "vertical" && "overflow-y-auto overflow-x-hidden",
          orientation === "horizontal" && "overflow-x-auto overflow-y-hidden",
          orientation === "both" && "overflow-auto",
          showPixelScrollbar && [
            "[&::-webkit-scrollbar]:w-2",
            "[&::-webkit-scrollbar]:h-2",
            "[&::-webkit-scrollbar-track]:bg-[var(--surface,var(--background))]",
            "[&::-webkit-scrollbar-track]:border-l",
            "[&::-webkit-scrollbar-track]:border-[color-mix(in_srgb,var(--foreground-muted)_20%,transparent)]",
            "[&::-webkit-scrollbar-thumb]:bg-[color-mix(in_srgb,var(--primary)_40%,transparent)]",
            "[&::-webkit-scrollbar-thumb]:border-2",
            "[&::-webkit-scrollbar-thumb]:border-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
            "[&::-webkit-scrollbar-thumb]:transition-none",
            "[&::-webkit-scrollbar-thumb:hover]:bg-[color-mix(in_srgb,var(--primary)_60%,transparent)]",
            "[&::-webkit-scrollbar-thumb:hover]:border-[color-mix(in_srgb,var(--primary)_40%,transparent)]",
            "[&::-webkit-scrollbar-thumb:active]:bg-[color-mix(in_srgb,var(--primary)_80%,transparent)]",
            "[&::-webkit-scrollbar-corner]:bg-[var(--surface,var(--background))]",
          ],
          isPixel && "rounded-none",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
ScrollArea.displayName = "ScrollArea";
