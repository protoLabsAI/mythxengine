import React from "react";
import { cn } from "@/lib/utils";

export interface HologramPanelProps {
  /** Panel title */
  title?: string;
  /** Child content */
  children: React.ReactNode;
  /** Glow intensity */
  glowIntensity?: "low" | "medium" | "high";
  /** Panel status indicator */
  status?: "active" | "standby" | "error" | "offline";
  /** Additional class names */
  className?: string;
}

/**
 * HologramPanel - Glowing sci-fi display panel
 *
 * A futuristic holographic-style panel with glowing borders
 * and status indicators. Perfect for data displays, system
 * monitors, and interactive interfaces.
 *
 * @example
 * ```tsx
 * <HologramPanel title="SYSTEM STATUS" status="active" glowIntensity="high">
 *   <p>All systems operational</p>
 * </HologramPanel>
 * ```
 */
export function HologramPanel({
  title,
  children,
  glowIntensity = "medium",
  status = "active",
  className,
}: HologramPanelProps) {
  const glowStyles = {
    low: "shadow-[0_0_4px_var(--primary),0_0_8px_var(--primary)]",
    medium: "shadow-pixel-glow",
    high: "shadow-pixel-neon",
  };

  const statusColors = {
    active: "var(--success)",
    standby: "var(--warning)",
    error: "var(--error)",
    offline: "var(--foreground-muted)",
  };

  const statusLabels = {
    active: "ONLINE",
    standby: "STANDBY",
    error: "ERROR",
    offline: "OFFLINE",
  };

  return (
    <div
      className={cn(
        "border-2 relative",
        glowStyles[glowIntensity],
        className
      )}
      style={{
        background: "rgba(var(--background-primary-rgb, 10 10 16), 0.9)",
        borderColor: "var(--primary)",
        color: "var(--primary)",
      }}
    >
      {/* Corner accents */}
      <div
        className="absolute -top-px -left-px w-4 h-4 border-l-2 border-t-2"
        style={{ borderColor: "var(--accent)" }}
      />
      <div
        className="absolute -top-px -right-px w-4 h-4 border-r-2 border-t-2"
        style={{ borderColor: "var(--accent)" }}
      />
      <div
        className="absolute -bottom-px -left-px w-4 h-4 border-l-2 border-b-2"
        style={{ borderColor: "var(--accent)" }}
      />
      <div
        className="absolute -bottom-px -right-px w-4 h-4 border-r-2 border-b-2"
        style={{ borderColor: "var(--accent)" }}
      />

      {/* Header */}
      {title && (
        <div
          className="flex items-center justify-between px-4 py-2 border-b"
          style={{ borderColor: "var(--primary)" }}
        >
          <span className="font-terminal text-sm effect-crt uppercase">
            {title}
          </span>
          <div className="flex items-center gap-2">
            <div
              className="w-2 h-2 rounded-full animate-pixel-pulse"
              style={{ background: statusColors[status] }}
            />
            <span
              className="font-pixel text-[8px]"
              style={{ color: statusColors[status] }}
            >
              {statusLabels[status]}
            </span>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="p-4 font-terminal effect-crt">{children}</div>

      {/* Bottom data line */}
      <div
        className="flex justify-between px-4 py-1 text-[10px] border-t"
        style={{
          borderColor: "var(--primary)",
          color: "var(--foreground-muted)",
        }}
      >
        <span className="font-terminal">SYS.PANEL.v2.1</span>
        <span className="font-terminal">
          {new Date().toISOString().slice(0, 19).replace("T", " ")}
        </span>
      </div>
    </div>
  );
}

export default HologramPanel;
