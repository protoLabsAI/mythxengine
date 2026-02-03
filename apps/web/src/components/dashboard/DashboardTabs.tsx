"use client";

import { useState } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Tab definition
 */
export interface TabDefinition {
  /** Unique tab ID */
  id: string;
  /** Tab label */
  label: string;
  /** Icon name */
  icon?: string;
  /** Badge count */
  badge?: number;
}

/**
 * Props for DashboardTabs component
 */
export interface DashboardTabsProps {
  /** Tab definitions */
  tabs: TabDefinition[];
  /** Currently active tab ID */
  activeTab?: string;
  /** Callback when tab changes */
  onTabChange?: (tabId: string) => void;
  /** Children to render for each tab */
  children?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * DashboardTabs - Tab navigation for dashboard sections
 *
 * @example
 * ```tsx
 * <DashboardTabs
 *   tabs={[
 *     { id: "sessions", label: "Sessions", icon: "ui-play" },
 *     { id: "characters", label: "Characters", icon: "ui-users" },
 *     { id: "worlds", label: "Worlds", icon: "ui-globe" },
 *   ]}
 *   activeTab={activeTab}
 *   onTabChange={setActiveTab}
 * >
 *   {activeTab === "sessions" && <SessionsList />}
 *   {activeTab === "characters" && <CharactersList />}
 * </DashboardTabs>
 * ```
 */
export function DashboardTabs({
  tabs,
  activeTab: controlledActiveTab,
  onTabChange,
  children,
  className,
}: DashboardTabsProps) {
  const [internalActiveTab, setInternalActiveTab] = useState(tabs[0]?.id);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  const handleTabChange = (tabId: string) => {
    setInternalActiveTab(tabId);
    onTabChange?.(tabId);
  };

  return (
    <div className={className}>
      {/* Tab bar */}
      <div
        className={cn(
          "flex gap-1",
          "border-b-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]",
          "overflow-x-auto",
          "scrollbar-none"
        )}
        role="tablist"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <PixelMotion
              key={tab.id}
              as="button"
              type="button"
              id={`tab-${tab.id}`}
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${tab.id}`}
              steps={4}
              duration="fast"
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "px-4 py-3",
                "font-pixel text-xs",
                "inline-flex items-center gap-2",
                "border-b-2 -mb-[2px]",
                "transition-none",
                "whitespace-nowrap",
                isActive
                  ? "border-[var(--primary)] text-[var(--primary)] bg-[var(--surface-elevated)]"
                  : "border-transparent text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-elevated)]/50"
              )}
            >
              {tab.icon && (
                <Icon name={tab.icon} size="xs" aria-hidden />
              )}
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={cn(
                    "text-[8px] px-1.5 py-0.5 rounded-none",
                    isActive
                      ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                      : "bg-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]"
                  )}
                >
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
            </PixelMotion>
          );
        })}
      </div>

      {/* Tab panel */}
      <div
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="py-4"
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Tab content wrapper for conditional rendering
 */
export function TabContent({
  id,
  activeTab,
  children,
  className,
}: {
  id: string;
  activeTab: string;
  children: React.ReactNode;
  className?: string;
}) {
  if (activeTab !== id) return null;
  return <div className={className}>{children}</div>;
}
