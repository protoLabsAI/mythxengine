"use client";

import { useEffect, useState } from "react";
import { GameMenu, type MenuOption } from "@/components/menu";
import { SettingsOverlay } from "@/components/settings/SettingsOverlay";
import { flags } from "@/lib/flags";

/**
 * HomeClient — the title screen menu.
 *
 *   CONTINUE   resume the most recent run — rendered disabled rather
 *              than hidden when there are none, so the menu keeps its
 *              shape between visits instead of changing length
 *   NEW GAME   pick a world, make a character, start
 *   WORLD BROWSER  browse worlds and build/edit their content manually
 *   FORGE      generate a world (when world generation is enabled)
 *   RULEBOOK   unchanged
 *   SETTINGS   unchanged
 */

/** Shape of the one field the title screen needs from /api/sessions. */
interface RecentSession {
  id: string;
}

export function HomeClient() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recent, setRecent] = useState<RecentSession | null>(null);

  // Sessions come back newest-first, so the head is the run to resume.
  // A failure here only costs CONTINUE its target — the menu still renders.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sessions", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const first = json?.sessions?.[0];
        if (first?.id) setRecent({ id: first.id });
      })
      .catch(() => {
        /* offline or no sessions — CONTINUE stays disabled */
      });
    return () => controller.abort();
  }, []);

  const playHref = (id: string) => (flags.frameLoop ? `/frame/${id}` : `/solo/${id}`);

  const menuOptions: MenuOption[] = [
    {
      id: "continue",
      label: "CONTINUE",
      href: recent ? playHref(recent.id) : "/play",
      disabled: !recent,
      transitionStyle: "scanline",
    },
    {
      id: "new",
      label: "NEW GAME",
      href: "/solo/new",
      transitionStyle: "scanline",
    },
    {
      id: "world-browser",
      label: "WORLD BROWSER",
      href: "/worlds",
      transitionStyle: "wipe",
    },
    ...(flags.worldGen
      ? [
          {
            id: "forge",
            label: "FORGE",
            href: "/generate",
            transitionStyle: "wipe" as const,
          },
        ]
      : []),
    {
      id: "rulebook",
      label: "RULEBOOK",
      href: "/rulebook",
      transitionStyle: "fade",
    },
    ...(flags.dev
      ? [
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
