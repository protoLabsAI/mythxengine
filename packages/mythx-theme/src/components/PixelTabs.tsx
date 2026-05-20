"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface PixelTabDefinition {
  id: string;
  label: string;
  /** Optional icon (emoji or text). */
  icon?: string;
  disabled?: boolean;
}

export interface PixelTabsProps {
  tabs: PixelTabDefinition[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  pixelFont?: boolean;
  /**
   * Layout orientation. Defaults to `horizontal` (top tab bar). Use
   * `vertical` for sidebar-style nav with more than 5–6 sections.
   */
  orientation?: "horizontal" | "vertical";
  className?: string;
}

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
    tabRefs.current.get(tabId)?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent, tabId: string) => {
    const tabIndex = enabledTabs.findIndex((t) => t.id === tabId);
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowUp": {
        e.preventDefault();
        const prev = enabledTabs[tabIndex > 0 ? tabIndex - 1 : enabledTabs.length - 1];
        if (prev) focusTab(prev.id);
        break;
      }
      case "ArrowRight":
      case "ArrowDown": {
        e.preventDefault();
        const next = enabledTabs[tabIndex < enabledTabs.length - 1 ? tabIndex + 1 : 0];
        if (next) focusTab(next.id);
        break;
      }
      case "Home": {
        e.preventDefault();
        const first = enabledTabs[0];
        if (first) focusTab(first.id);
        break;
      }
      case "End": {
        e.preventDefault();
        const last = enabledTabs[enabledTabs.length - 1];
        if (last) focusTab(last.id);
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
          ? "flex-col border-r-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] overflow-y-auto"
          : "border-b-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] overflow-x-auto",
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
              if (el) tabRefs.current.set(tab.id, el);
              else tabRefs.current.delete(tab.id);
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
              "px-4 py-3 inline-flex items-center gap-2 whitespace-nowrap",
              "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
              isVertical ? "border-r-2 -mr-[2px] justify-start w-full" : "border-b-2 -mb-[2px]",
              pixelFont &&
                "font-pixel text-[length:var(--typo-body,14px)] uppercase tracking-wider",
              !pixelFont && "text-[length:var(--typo-body,14px)] font-medium",
              isActive
                ? "border-[var(--primary)] text-[var(--primary)] bg-[var(--surface-elevated)]"
                : [
                    "border-transparent",
                    "text-[var(--foreground-muted)]",
                    !isDisabled && "hover:text-[var(--foreground)]",
                    !isDisabled &&
                      "hover:bg-[color-mix(in_srgb,var(--surface-elevated)_50%,transparent)]",
                  ],
              isDisabled && "opacity-40 cursor-not-allowed",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset"
            )}
          >
            {tab.icon && (
              <span className="text-[length:var(--typo-title,16px)]" aria-hidden>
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

export interface PixelTabPanelProps {
  id: string;
  activeTab: string;
  children: React.ReactNode;
  className?: string;
}

export function PixelTabPanel({ id, activeTab, children, className }: PixelTabPanelProps) {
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
