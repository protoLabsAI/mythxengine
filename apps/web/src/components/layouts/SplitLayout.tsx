"use client";

import { cn } from "@/lib/utils";

export interface SplitLayoutProps {
  /** Left status rail content (character, party, situation panels) */
  statusRail: React.ReactNode;
  /** Main content area (stages) */
  mainContent: React.ReactNode;
  /** Bottom command bar (optional) */
  commandBar?: React.ReactNode;
  /** Side drawer content (optional) */
  drawer?: React.ReactNode;
  /** Drawer position */
  drawerPosition?: "left" | "right";
  /** Status rail width */
  statusRailWidth?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SplitLayout - Standard game layout composition
 *
 * Classic RPG layout with status rail, main content area, optional
 * command bar, and optional collapsible drawer.
 *
 * Layout structure:
 * ```
 * ┌────────────────┬─────────────────────────────────┬──────────────┐
 * │  STATUS RAIL   │         MAIN CONTENT            │   DRAWER     │
 * │                │                                 │  (optional)  │
 * │                │  ┌─────────────────────────┐   │              │
 * │                │  │                         │   │              │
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
 * ```
 */
export function SplitLayout({
  statusRail,
  mainContent,
  commandBar,
  drawer,
  drawerPosition = "right",
  statusRailWidth = "w-56",
  className,
}: SplitLayoutProps) {
  return (
    <div
      className={cn("h-full flex bg-[var(--background)]", className)}
      style={{ gap: "var(--spacing-2, 16px)" }}
    >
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
    </div>
  );
}

export default SplitLayout;
