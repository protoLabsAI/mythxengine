"use client";

import { useMemo } from "react";
import { GameMenu, type MenuOption } from "@/components/menu";
import { useUser } from "@/hooks/use-user";

const baseMenuOptions: MenuOption[] = [
  {
    id: "play",
    label: "PLAY",
    description: "Continue or start a new adventure",
    href: "/solo",
    transitionStyle: "scanline",
  },
  {
    id: "worlds",
    label: "WORLDS",
    description: "Browse and manage world packs",
    href: "/worlds",
    transitionStyle: "wipe",
  },
  {
    id: "generate",
    label: "GENERATE",
    description: "Create a new world",
    href: "/generate",
    transitionStyle: "fade",
  },
  {
    id: "settings",
    label: "SETTINGS",
    description: "Configure your experience",
    href: "/settings",
    transitionStyle: "fade",
  },
];

const adminOption: MenuOption = {
  id: "admin",
  label: "ADMIN",
  description: "Manage content in Payload CMS",
  href: "/admin",
  external: true,
};

export default function HomePage() {
  const { isAdmin, isLoading } = useUser();

  const menuOptions = useMemo(() => {
    if (isAdmin) {
      return [...baseMenuOptions, adminOption];
    }
    return baseMenuOptions;
  }, [isAdmin]);

  return (
    <main className="min-h-screen bg-[var(--background)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Game Title */}
        <h1 className="font-pixel text-4xl text-[var(--primary)] text-center mb-8">
          RPG MCP
        </h1>

        {/* Main Menu */}
        {isLoading ? (
          <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 p-8">
            <p className="font-pixel text-sm text-[var(--foreground-muted)] text-center animate-pulse">
              Loading...
            </p>
          </div>
        ) : (
          <GameMenu options={menuOptions} />
        )}

        {/* Version */}
        <p className="font-pixel text-xs text-[var(--foreground-muted)] text-center mt-8">
          v0.1.0
        </p>
      </div>
    </main>
  );
}
