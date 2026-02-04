import React from "react";
import { cn } from "@/lib/utils";

export interface PixelWindowProps {
  /** Window title */
  title?: string;
  /** Child content */
  children: React.ReactNode;
  /** Additional class names */
  className?: string;
  /** Border style variant */
  variant?: "default" | "ornate" | "simple";
  /** Accent color override */
  accentColor?: string;
  /** Optional action element in the header (appears before title) */
  headerAction?: React.ReactNode;
  /** When true, content area fills available space (for use with ScrollArea) */
  fillContent?: boolean;
}

/**
 * PixelWindow - Fantasy-themed container with ornate borders
 *
 * A classic RPG-style window frame with pixel-perfect borders and
 * optional title bar. Perfect for dialogue boxes, inventory panels,
 * and status displays.
 *
 * @example
 * ```tsx
 * <PixelWindow title="Inventory">
 *   <ul>
 *     <li>Iron Sword</li>
 *     <li>Health Potion x3</li>
 *   </ul>
 * </PixelWindow>
 * ```
 */
export function PixelWindow({
  title,
  children,
  className,
  variant = "default",
  accentColor,
  headerAction,
  fillContent = false,
}: PixelWindowProps) {
  const borderStyles = {
    default: "border-4 border-[var(--primary)]",
    ornate: "border-4 border-double border-[var(--accent)]",
    simple: "border-2 border-[var(--foreground-muted)]",
  };

  return (
    <div
      className={cn(
        "shadow-pixel-raised",
        borderStyles[variant],
        fillContent && "flex flex-col",
        className
      )}
      style={{
        background: "var(--surface)",
        ...(accentColor && { borderColor: accentColor }),
      }}
    >
      {(title || headerAction) && (
        <div
          className="px-4 py-2 border-b-2 flex items-center gap-3 flex-shrink-0"
          style={{
            background: "var(--primary)",
            borderColor: "var(--accent)",
          }}
        >
          {headerAction}
          {title && (
            <h3
              className="font-pixel text-[10px] uppercase tracking-wider"
              style={{ color: "var(--primary-foreground)" }}
            >
              {title}
            </h3>
          )}
        </div>
      )}
      <div className={cn("p-4", fillContent && "flex-1 min-h-0 overflow-hidden")}>
        {children}
      </div>
    </div>
  );
}

export default PixelWindow;
