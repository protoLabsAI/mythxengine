"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Stat card data
 */
export interface StatCardData {
  /** Label for the stat */
  label: string;
  /** Numeric or string value */
  value: string | number;
  /** Icon name from registry */
  icon: string;
  /** Trend direction */
  trend?: "up" | "down" | "neutral";
  /** Trend value (e.g., "+5%") */
  trendValue?: string;
  /** Color accent */
  accent?: "primary" | "success" | "warning" | "destructive" | "info";
}

/**
 * Props for DashboardStats component
 */
export interface DashboardStatsProps {
  /** Array of stat cards to display */
  stats: StatCardData[];
  /** Whether stats are loading */
  loading?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Accent type - matches StatCardData.accent
 */
type Accent = NonNullable<StatCardData["accent"]>;

/**
 * Accent color mappings
 */
const accentColors: Record<Accent, string> = {
  primary: "text-[var(--primary)]",
  success: "text-[var(--success)]",
  warning: "text-[var(--warning)]",
  destructive: "text-[var(--destructive)]",
  info: "text-[var(--info)]",
} as const;

/**
 * Single stat card
 */
function StatCard({ stat, loading }: { stat: StatCardData; loading?: boolean }) {
  const accentClass = stat.accent ? accentColors[stat.accent] : accentColors.primary;

  if (loading) {
    return (
      <div className={cn(pixelSurface, "rounded-none p-4 animate-pixel-pulse")}>
        <div className="flex items-start justify-between mb-3">
          <div className="h-8 w-8 bg-[var(--foreground-muted)]/20 rounded-none" />
          <div className="h-4 w-12 bg-[var(--foreground-muted)]/10 rounded-none" />
        </div>
        <div className="h-8 w-20 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
        <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none" />
      </div>
    );
  }

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      className={cn(pixelSurface, "rounded-none p-4")}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <Icon name={stat.icon} size="md" className={accentClass} />
        {stat.trend && stat.trendValue && (
          <span
            className={cn(
              "text-[8px] font-pixel flex items-center gap-1",
              stat.trend === "up" && "text-[var(--success)]",
              stat.trend === "down" && "text-[var(--destructive)]",
              stat.trend === "neutral" && "text-[var(--foreground-muted)]"
            )}
          >
            <Icon
              name={stat.trend === "up" ? "ui-chevron-up" : stat.trend === "down" ? "ui-chevron-down" : "ui-minus"}
              size="xs"
              aria-hidden
            />
            {stat.trendValue}
          </span>
        )}
      </div>

      {/* Value */}
      <div className="font-pixel text-2xl text-[var(--foreground)] mb-1">
        {stat.value}
      </div>

      {/* Label */}
      <div className="font-pixel text-[10px] text-[var(--foreground-muted)]">
        {stat.label}
      </div>
    </PixelMotion>
  );
}

/**
 * DashboardStats - Quick stats cards for the dashboard
 *
 * @example
 * ```tsx
 * <DashboardStats
 *   stats={[
 *     { label: "Sessions", value: 12, icon: "ui-play", accent: "primary" },
 *     { label: "Characters", value: 5, icon: "ui-users", accent: "success" },
 *   ]}
 * />
 * ```
 */
export function DashboardStats({
  stats,
  loading = false,
  className,
}: DashboardStatsProps) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {loading
        ? Array.from({ length: 4 }).map((_, i) => (
            <StatCard key={i} stat={{ label: "", value: "", icon: "" }} loading />
          ))
        : stats.map((stat, i) => (
            <StatCard key={i} stat={stat} />
          ))}
    </div>
  );
}
