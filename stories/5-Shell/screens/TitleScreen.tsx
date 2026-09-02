"use client";

/**
 * TitleScreen — the Feb-vision game menu, restored.
 *
 * February's IA (handoffs/024) was `PLAY / WORLDS / GENERATE / ADMIN`,
 * where GENERATE *is* the World Forge. That decayed to
 * `PLAY / RULEBOOK / SETTINGS` with WORLDS and IMAGE GEN behind
 * `flags.dev` and `/generate` dropped from the menu entirely.
 *
 * This comp restores the Forge as a first-class destination and splits
 * PLAY into the two things a player actually wants off a title screen:
 *
 *   CONTINUE   resume the last run — disabled, not hidden, when there
 *              is no save, so the slot reads as "you have no runs yet"
 *              rather than the menu changing shape between visits
 *   NEW GAME   the new-run flow (today's /solo/new wizard, collapsed)
 *   FORGE      world generation + the world library + entity art —
 *              WORLDS and GENERATE merged into one destination
 *   RULEBOOK   unchanged
 *   SETTINGS   unchanged
 *
 * Chrome is the real `AppShell` with the ornate frame and vignette, so
 * what the story shows is what the route renders.
 */

import React from "react";
import { AppShell } from "@/components/layouts";
import { MenuBoard, type BoardOption } from "./MenuBoard";

export interface TitleScreenProps {
  /** Last run, if any — drives whether CONTINUE is live. */
  lastRun?: { world: string; character: string; turn: number } | null;
  version?: string;
  onSelect?: (id: string) => void;
}

export function TitleScreen({ lastRun = null, version = "v0.3.1", onSelect }: TitleScreenProps) {
  const options: BoardOption[] = [
    {
      id: "continue",
      label: "CONTINUE",
      disabled: !lastRun,
      note: lastRun
        ? `${lastRun.character} · ${lastRun.world} · turn ${lastRun.turn}`
        : "no runs yet",
    },
    { id: "new", label: "NEW GAME" },
    { id: "forge", label: "FORGE" },
    { id: "rulebook", label: "RULEBOOK" },
    { id: "settings", label: "SETTINGS" },
  ];

  return (
    <AppShell frameVariant="ornate" effect="vignette">
      <div className="relative flex flex-1 flex-col items-center justify-center p-8">
        <div className="mb-12 text-center">
          <h1 className="mb-2 font-pixel text-5xl tracking-wider text-[var(--primary)]">
            MythxEngine
          </h1>
          <div className="flex items-center justify-center gap-2">
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
            <span className="font-pixel text-[length:var(--typo-body)] text-[var(--accent)]">
              AI Powered RPG
            </span>
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
          </div>
        </div>

        <div className="w-full max-w-sm">
          <MenuBoard options={options} onSelect={onSelect} />
        </div>

        <span className="absolute bottom-4 right-6 font-pixel text-[9px] tracking-widest text-[var(--foreground-muted)]">
          {version}
        </span>
      </div>
    </AppShell>
  );
}
