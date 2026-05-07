"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PixelTabDefinition {
  /** Unique tab ID */
  id: string;
  /** Tab label */
  label: string;
  /** Optional icon (emoji or text) */
  icon?: string;
  /** Whether the tab is disabled */
  disabled?: boolean;
}

export interface PixelTabsProps {
  /** Tab definitions */
  tabs: PixelTabDefinition[];
  /** Currently active tab ID */
  activeTab: string;
  /** Callback when tab changes */
  onTabChange: (tabId: string) => void;
  /** Apply pixel font to tab labels */
  pixelFont?: boolean;
  /**
   * Layout orientation. Defaults to `horizontal` (top tab bar). Use
   * `vertical` for sidebar-style nav when the dialog has more than 5–6
   * sections — horizontal tabs cramp at that point. Vertical also swaps
   * Arrow{Left,Right} for Arrow{Up,Down} in the keyboard handler.
   */
  orientation?: "horizontal" | "vertical";
  /** Additional CSS classes */
  className?: string;
}

/**
 * PixelTabs - Pixel-perfect tabbed navigation component
 *
 * A retro-styled tab bar with keyboard navigation support.
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 *
 * Keyboard Navigation:
 * - Arrow Left/Right: Navigate between tabs
 * - Enter/Space: Select focused tab
 * - Home: Go to first tab
 * - End: Go to last tab
 *
 * @example
 * ```tsx
 * // Basic tabs
 * <PixelTabs
 *   tabs={[
 *     { id: "display", label: "Display" },
 *     { id: "audio", label: "Audio" },
 *     { id: "session", label: "Session" },
 *   ]}
 *   activeTab={activeTab}
 *   onTabChange={setActiveTab}
 * />
 *
 * // With icons
 * <PixelTabs
 *   tabs={[
 *     { id: "display", label: "DISPLAY", icon: "🎨" },
 *     { id: "audio", label: "AUDIO", icon: "🔊" },
 *   ]}
 *   activeTab={activeTab}
 *   onTabChange={setActiveTab}
 *   pixelFont
 * />
 * ```
 */
export function PixelTabs({
  tabs,
  activeTab,
  onTabChange,
  pixelFont = false,
  orientation = "horizontal",
  className,
}: PixelTabsProps) {
  const isVertical = orientation === "vertical";
  const tabRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const enabledTabs = tabs.filter((tab) => !tab.disabled);

  const focusTab = (tabId: string) => {
    const tabEl = tabRefs.current.get(tabId);
    if (tabEl) {
      tabEl.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, tabId: string) => {
    const tabIndex = enabledTabs.findIndex((t) => t.id === tabId);

    switch (e.key) {
      // Both arrow axes work regardless of orientation — saves users from
      // having to remember whether the bar is horizontal or vertical.
      case "ArrowLeft":
      case "ArrowUp": {
        e.preventDefault();
        const prevIndex = tabIndex > 0 ? tabIndex - 1 : enabledTabs.length - 1;
        const prevTab = enabledTabs[prevIndex];
        if (prevTab) {
          focusTab(prevTab.id);
        }
        break;
      }
      case "ArrowRight":
      case "ArrowDown": {
        e.preventDefault();
        const nextIndex = tabIndex < enabledTabs.length - 1 ? tabIndex + 1 : 0;
        const nextTab = enabledTabs[nextIndex];
        if (nextTab) {
          focusTab(nextTab.id);
        }
        break;
      }
      case "Home": {
        e.preventDefault();
        const firstTab = enabledTabs[0];
        if (firstTab) {
          focusTab(firstTab.id);
        }
        break;
      }
      case "End": {
        e.preventDefault();
        const lastTab = enabledTabs[enabledTabs.length - 1];
        if (lastTab) {
          focusTab(lastTab.id);
        }
        break;
      }
      case "Enter":
      case " ": {
        e.preventDefault();
        onTabChange(tabId);
        break;
      }
    }
  };

  return (
    <div
      className={cn(
        "flex bg-[var(--surface)] scrollbar-none",
        isVertical
          ? "flex-col border-r-2 border-[var(--foreground-muted)]/30 overflow-y-auto"
          : "border-b-2 border-[var(--foreground-muted)]/30 overflow-x-auto",
        className
      )}
      role="tablist"
      aria-orientation={isVertical ? "vertical" : "horizontal"}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const isDisabled = tab.disabled;

        return (
          <button
            key={tab.id}
            ref={(el) => {
              if (el) {
                tabRefs.current.set(tab.id, el);
              } else {
                tabRefs.current.delete(tab.id);
              }
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`panel-${tab.id}`}
            aria-disabled={isDisabled}
            tabIndex={isActive && !isDisabled ? 0 : -1}
            disabled={isDisabled}
            onClick={() => !isDisabled && onTabChange(tab.id)}
            onKeyDown={(e) => !isDisabled && handleKeyDown(e, tab.id)}
            className={cn(
              "px-4 py-3",
              "inline-flex items-center gap-2",
              "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
              "whitespace-nowrap",
              // Active-tab indicator lives on the orientation's "outer"
              // edge — bottom border for top-bar tabs, right border for
              // sidebar tabs. -m offsets so the border sits flush with the
              // container's border.
              isVertical ? "border-r-2 -mr-[2px] justify-start w-full" : "border-b-2 -mb-[2px]",
              pixelFont && "font-pixel text-[length:var(--typo-body)] uppercase tracking-wider",
              !pixelFont && "text-[length:var(--typo-body)] font-medium",
              isActive
                ? [
                    "border-[var(--primary)]",
                    "text-[var(--primary)]",
                    "bg-[var(--surface-elevated)]",
                  ]
                : [
                    "border-transparent",
                    "text-[var(--foreground-muted)]",
                    !isDisabled && "hover:text-[var(--foreground)]",
                    !isDisabled && "hover:bg-[var(--surface-elevated)]/50",
                  ],
              isDisabled && "opacity-40 cursor-not-allowed",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset"
            )}
          >
            {tab.icon && (
              <span className="text-[length:var(--typo-title)]" aria-hidden>
                {tab.icon}
              </span>
            )}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * PixelTabPanel - Content panel for a tab
 *
 * @example
 * ```tsx
 * <PixelTabPanel id="display" activeTab={activeTab}>
 *   <DisplaySettings />
 * </PixelTabPanel>
 * ```
 */
export function PixelTabPanel({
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

  return (
    <div
      id={`panel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      tabIndex={0}
      className={className}
    >
      {children}
    </div>
  );
}
