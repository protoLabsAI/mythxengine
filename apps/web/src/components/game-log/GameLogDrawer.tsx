"use client";

import { useState, useCallback, useEffect } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type DrawerTab = "log" | "party" | "quests" | "visual";

export interface GameLogDrawerProps {
  /** Game log content (typically GameEventFeed) */
  children?: React.ReactNode;
  /** Party tab content */
  partyContent?: React.ReactNode;
  /** Quests tab content (active clocks + deadlines) */
  questsContent?: React.ReactNode;
  /** Visual tab content (typically ArtifactPanel — portrait, scene, recent rolls). */
  visualContent?: React.ReactNode;
  /** Initial open state */
  defaultOpen?: boolean;
  /** Controlled open state */
  open?: boolean;
  /** Callback when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GameLogDrawer - Tabbed collapsible drawer with LOG and PARTY tabs
 *
 * Collapsed: two vertical tab labels stacked on the side.
 * Click a tab to open the drawer to that tab's content.
 * Click the active tab again to close.
 */
export function GameLogDrawer({
  children,
  partyContent,
  questsContent,
  visualContent,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className,
}: GameLogDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [activeTab, setActiveTab] = useState<DrawerTab>("log");
  const isOpen = controlledOpen ?? internalOpen;

  const setOpen = useCallback(
    (open: boolean) => {
      setInternalOpen(open);
      onOpenChange?.(open);
    },
    [onOpenChange]
  );

  const handleTabClick = useCallback(
    (tab: DrawerTab) => {
      if (isOpen && activeTab === tab) {
        // Clicking active tab closes drawer
        setOpen(false);
      } else {
        setActiveTab(tab);
        setOpen(true);
      }
    },
    [isOpen, activeTab, setOpen]
  );

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, setOpen]);

  return (
    <div className={cn("flex", className)}>
      {/* ── Tab strip (always visible) ─────────────────────── */}
      <div
        className="flex flex-col border-l-4 border-[var(--primary)]"
        style={{ background: "var(--surface)", width: "36px" }}
      >
        <TabButton
          label="LOG"
          active={isOpen && activeTab === "log"}
          onClick={() => handleTabClick("log")}
        />
        <TabButton
          label="PARTY"
          active={isOpen && activeTab === "party"}
          onClick={() => handleTabClick("party")}
        />
        <TabButton
          label="QUESTS"
          active={isOpen && activeTab === "quests"}
          onClick={() => handleTabClick("quests")}
        />
        <TabButton
          label="VISUAL"
          active={isOpen && activeTab === "visual"}
          onClick={() => handleTabClick("visual")}
        />
      </div>

      {/* ── Content area (visible when open) ───────────────── */}
      {isOpen && (
        <PixelMotion
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          steps={4}
          duration="fast"
          className="overflow-hidden"
          style={{ width: "260px" }}
        >
          <PixelWindow variant="simple" className="h-full flex flex-col">
            <ScrollArea variant="pixel" className="flex-1 min-h-0">
              {activeTab === "log" && children}
              {activeTab === "party" && partyContent}
              {activeTab === "quests" && questsContent}
              {activeTab === "visual" && visualContent}
            </ScrollArea>
          </PixelWindow>
        </PixelMotion>
      )}
    </div>
  );
}

/**
 * Individual tab button with rotated text
 */
function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex-1 flex items-center justify-center",
        "border-b border-[var(--primary)]/30",
        "transition-none cursor-pointer"
      )}
      style={{
        background: active ? "var(--primary)" : "var(--surface)",
        color: active ? "var(--primary-foreground)" : "var(--foreground-muted)",
      }}
      aria-expanded={active}
      aria-label={`${active ? "Close" : "Open"} ${label.toLowerCase()}`}
    >
      <span className="font-pixel text-[9px] rotate-90 whitespace-nowrap tracking-wider">
        {label}
      </span>
    </button>
  );
}

export default GameLogDrawer;
