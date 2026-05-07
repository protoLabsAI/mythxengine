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
      href: "/play",
      transitionStyle: "scanline",
    },
    {
      id: "rulebook",
      label: "RULEBOOK",
      href: "/rulebook",
      transitionStyle: "fade",
    },
    ...(flags.dev
      ? [
          {
            id: "worlds",
            label: "WORLDS",
            href: "/worlds",
            transitionStyle: "wipe" as const,
          },
          {
            id: "image-gen",
            label: "IMAGE GEN",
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
            href: "/chat",
            transitionStyle: "fade" as const,
          },
        ]
      : []),
    {
      id: "settings",
      label: "SETTINGS",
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
