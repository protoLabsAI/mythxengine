import React from "react";
import { cn } from "@/lib/utils";

export type ClearanceLevel =
  | "infrared"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "indigo"
  | "violet"
  | "ultraviolet";

export interface ClearancePanelProps {
  /** Current clearance level */
  clearance: ClearanceLevel;
  /** Citizen name/ID */
  citizenId?: string;
  /** Show full clearance spectrum */
  showSpectrum?: boolean;
  /** Additional class names */
  className?: string;
  /** Child content (optional info) */
  children?: React.ReactNode;
}

const clearanceConfig: Record<
  ClearanceLevel,
  { color: string; textColor: string; label: string; rank: number }
> = {
  infrared: {
    color: "var(--color-infrared)",
    textColor: "#666666",
    label: "INFRARED",
    rank: 0,
  },
  red: {
    color: "var(--color-red)",
    textColor: "#ffffff",
    label: "RED",
    rank: 1,
  },
  orange: {
    color: "var(--color-orange)",
    textColor: "#000000",
    label: "ORANGE",
    rank: 2,
  },
  yellow: {
    color: "var(--color-yellow)",
    textColor: "#000000",
    label: "YELLOW",
    rank: 3,
  },
  green: {
    color: "var(--color-green)",
    textColor: "#000000",
    label: "GREEN",
    rank: 4,
  },
  blue: {
    color: "var(--color-blue)",
    textColor: "#ffffff",
    label: "BLUE",
    rank: 5,
  },
  indigo: {
    color: "var(--color-indigo)",
    textColor: "#ffffff",
    label: "INDIGO",
    rank: 6,
  },
  violet: {
    color: "var(--color-violet)",
    textColor: "#ffffff",
    label: "VIOLET",
    rank: 7,
  },
  ultraviolet: {
    color: "var(--color-ultraviolet)",
    textColor: "#000000",
    label: "ULTRAVIOLET",
    rank: 8,
  },
};

const clearanceLevels: ClearanceLevel[] = [
  "infrared",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "indigo",
  "violet",
  "ultraviolet",
];

/**
 * ClearancePanel - Security clearance display for Paranoia theme
 *
 * Displays the current clearance level with appropriate color coding.
 * Can show the full spectrum with the current level highlighted.
 *
 * @example
 * ```tsx
 * <ClearancePanel
 *   clearance="red"
 *   citizenId="JOH-R-SON-1"
 *   showSpectrum
 * />
 * ```
 */
export function ClearancePanel({
  clearance,
  citizenId,
  showSpectrum = false,
  className,
  children,
}: ClearancePanelProps) {
  const config = clearanceConfig[clearance];

  return (
    <div
      className={cn("border-2 shadow-pixel-raised", className)}
      style={{
        background: "var(--surface)",
        borderColor: config.color,
      }}
    >
      {/* Header */}
      <div
        className="px-4 py-2"
        style={{ background: config.color }}
      >
        <div className="flex justify-between items-center">
          <span
            className="font-pixel text-[10px] uppercase"
            style={{ color: config.textColor }}
          >
            SECURITY CLEARANCE
          </span>
          {citizenId && (
            <span
              className="font-pixel text-[8px]"
              style={{ color: config.textColor }}
            >
              {citizenId}
            </span>
          )}
        </div>
      </div>

      {/* Current clearance badge */}
      <div className="p-4">
        <div
          className="inline-block px-4 py-2 border-2"
          style={{
            background: config.color,
            borderColor: config.textColor === "#000000" ? "#333" : "#fff",
          }}
        >
          <span
            className="font-pixel text-lg"
            style={{ color: config.textColor }}
          >
            {config.label}
          </span>
        </div>

        {/* Clearance spectrum */}
        {showSpectrum && (
          <div className="mt-4">
            <div className="clearance-bar mb-2" />
            <div className="flex gap-px">
              {clearanceLevels.map((level) => {
                const levelConfig = clearanceConfig[level];
                const isActive = level === clearance;
                const isAccessible = levelConfig.rank <= config.rank;

                return (
                  <div
                    key={level}
                    className={cn(
                      "flex-1 h-6 flex items-center justify-center",
                      isActive && "ring-2 ring-white"
                    )}
                    style={{
                      background: levelConfig.color,
                      opacity: isAccessible ? 1 : 0.3,
                    }}
                  >
                    {isActive && (
                      <span
                        className="font-pixel text-[6px]"
                        style={{ color: levelConfig.textColor }}
                      >
                        \u25BC
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {children && (
          <div
            className="mt-4 pt-4 border-t"
            style={{
              borderColor: "var(--foreground-muted)",
              color: "var(--foreground-secondary)",
            }}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export default ClearancePanel;
