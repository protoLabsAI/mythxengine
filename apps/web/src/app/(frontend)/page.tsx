"use client";

import { GameMenu, type MenuOption } from "@/components/menu";

const menuOptions: MenuOption[] = [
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

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--background)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Game Title */}
        <h1 className="font-pixel text-4xl text-[var(--primary)] text-center mb-8">
          RPG MCP
        </h1>

        {/* Main Menu */}
        <GameMenu options={menuOptions} />

        {/* Version */}
        <p className="font-pixel text-xs text-[var(--foreground-muted)] text-center mt-8">
          v0.1.0
        </p>
      </div>
    </main>
  );
}
