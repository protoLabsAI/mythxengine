"use client";

import { useState } from "react";
import { GameMenu, type MenuOption } from "@/components/menu";
import { SettingsOverlay } from "@/components/settings/SettingsOverlay";
import { flags } from "@/lib/flags";

/**
 * HomeClient - Main menu with settings overlay
 */
export function HomeClient() {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const menuOptions: MenuOption[] = [
    {
      id: "play",
      label: "PLAY",
      description: "Start or continue an adventure",
      href: "/play",
      transitionStyle: "scanline",
    },
    {
      id: "rulebook",
      label: "RULEBOOK",
      description: "Learn how the game plays",
      href: "/rulebook",
      transitionStyle: "fade",
    },
    ...(flags.dev
      ? [
          {
            id: "worlds",
            label: "WORLDS",
            description: "Browse and create world packs",
            href: "/worlds",
            transitionStyle: "wipe" as const,
          },
          {
            id: "image-gen",
            label: "IMAGE GEN",
            description: "Generate pixel art with AI",
            href: "/image-gen",
            transitionStyle: "fade" as const,
          },
        ]
      : []),
    ...(flags.chat
      ? [
          {
            id: "chat",
            label: "CHAT",
            description: "Talk with your GM Assistant",
            href: "/chat",
            transitionStyle: "fade" as const,
          },
        ]
      : []),
    {
      id: "settings",
      label: "SETTINGS",
      description: "Preferences and configuration",
      onAction: () => setSettingsOpen(true),
    },
  ];

  return (
    <>
      <GameMenu options={menuOptions} />
      <SettingsOverlay open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}
