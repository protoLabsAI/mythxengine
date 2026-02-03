"use client";

import { cn } from "@/lib/utils";

export interface SplitLayoutProps {
  /** Left status rail content (character, party, situation panels) */
  statusRail: React.ReactNode;
  /** Main content area (stages) */
  mainContent: React.ReactNode;
  /** Bottom command bar (optional) */
  commandBar?: React.ReactNode;
  /** Primary side drawer content (optional) */
  drawer?: React.ReactNode;
  /** Primary drawer position */
  drawerPosition?: "left" | "right";
  /** Secondary side drawer content (optional) - appears on opposite side */
  secondaryDrawer?: React.ReactNode;
  /** Status rail width */
  statusRailWidth?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SplitLayout - Standard game layout composition
 *
 * Classic RPG layout with status rail, main content area, optional
 * command bar, and optional collapsible drawers.
 *
 * Layout structure:
 * ```
 * ┌────────────────┬─────────────────────────────────┬──────────────┐
 * │  SECONDARY     │         MAIN CONTENT            │   DRAWER     │
 * │  DRAWER (opt)  │                                 │  (optional)  │
 * ├────────────────┤  ┌─────────────────────────┐   │              │
 * │  STATUS RAIL   │  │                         │   │              │
 * │                │  │       Main Stage        │   │              │
 * │                │  │                         │   │              │
 * │                │  └─────────────────────────┘   │              │
 * │                │                                 │              │
 * │                │  ┌─────────────────────────┐   │              │
 * │                │  │     Command Bar         │   │              │
 * │                │  └─────────────────────────┘   │              │
 * └────────────────┴─────────────────────────────────┴──────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <SplitLayout
 *   statusRail={<StatusRailContent />}
 *   mainContent={<MainStage />}
 *   commandBar={<CommandBar />}
 *   drawer={<GameLogDrawer />}
 * />
 *
 * // With secondary drawer
 * <SplitLayout
 *   statusRail={<StatusRailContent />}
 *   mainContent={<MainStage />}
 *   drawer={<RightPanel />}
 *   secondaryDrawer={<LeftPanel />}
 * />
 * ```
 */
export function SplitLayout({
  statusRail,
  mainContent,
  commandBar,
  drawer,
  drawerPosition = "right",
  secondaryDrawer,
  statusRailWidth = "w-56",
  className,
}: SplitLayoutProps) {
  // Secondary drawer appears on opposite side of primary drawer
  const secondaryPosition = drawerPosition === "right" ? "left" : "right";

  return (
    <div
      className={cn("h-full flex bg-[var(--background)]", className)}
      style={{ gap: "var(--spacing-2, 16px)" }}
    >
      {/* Left secondary drawer position */}
      {secondaryPosition === "left" && secondaryDrawer}

      {/* Left drawer position */}
      {drawerPosition === "left" && drawer}

      {/* Status Rail */}
      <aside
        className={cn(
          statusRailWidth,
          "flex flex-col overflow-hidden"
        )}
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        {statusRail}
      </aside>

      {/* Main Area */}
      <main
        className="flex-1 flex flex-col overflow-hidden"
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        <div className="flex-1 overflow-hidden">{mainContent}</div>
        {commandBar}
      </main>

      {/* Right drawer position */}
      {drawerPosition === "right" && drawer}

      {/* Right secondary drawer position */}
      {secondaryPosition === "right" && secondaryDrawer}
    </div>
  );
}

export default SplitLayout;
