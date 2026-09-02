"use client";

/**
 * ContinueScreen — what `/play` becomes.
 *
 * `/play` is still the February/March **multiplayer lobby**: Quick Join
 * with a code field, a JOIN GAME panel, and a link to `/multiplayer/new`
 * — for a feature deferred indefinitely since May. It sits between the
 * title screen and the game and makes the app read as a service.
 *
 * The Feb vision's word for this screen was "save files". That is what
 * it should be: your runs, as slots, with enough state on each to
 * remember which one you were in the middle of. Everything shown here
 * already exists on the persisted session — party CharacterSnapshots,
 * gameTime, currentLocationId, the frame turn counter — so the slot is
 * a projection, not new bookkeeping.
 */

import React from "react";
import { Frame } from "@mythxengine/glyphkit";
import { PixelHealthBar, PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import { AppShell } from "@/components/layouts";

export interface SaveSlot {
  id: string;
  world: string;
  character: string;
  archetype: string;
  /** Frame turn counter — the session's real progress measure. */
  turn: number;
  location: string;
  /** TimeSnapshot.formatted, e.g. "Day 3, 14:32". */
  gameTime: string;
  lastPlayed: string;
  hp: number;
  maxHp: number;
  stress: number;
  maxStress: number;
  /** Number of clocks running — the "something is coming" signal. */
  clocks: number;
}

function Slot({
  slot,
  selected,
  onSelect,
}: {
  slot: SaveSlot;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected}
      className={`w-full border-pixel p-3 text-left transition-colors ${
        selected
          ? "border-[var(--primary)] bg-[var(--surface)]"
          : "border-[var(--foreground-muted)] bg-transparent hover:border-[var(--primary)]"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate font-pixel text-[11px] uppercase text-[var(--foreground)]">
          {slot.character}
        </span>
        <span className="flex-shrink-0 font-pixel text-[8px] tracking-widest text-[var(--foreground-muted)]">
          TURN {slot.turn}
        </span>
      </div>

      <div className="mt-1 font-mono text-[11px] text-[var(--foreground-muted)]">
        {slot.archetype} · {slot.world}
      </div>

      {/* Explicit bar width rather than a grid `1fr`: inside a text-left
          button the free track collapses toward min-content and the health
          bar renders as a sliver. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="flex items-center gap-2">
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">HP</span>
          <PixelHealthBar
            value={slot.hp}
            max={slot.maxHp}
            fillColor="var(--success)"
            className="h-2 w-28 border border-black/50"
          />
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
            {slot.hp}/{slot.maxHp}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[var(--error)]">
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">ST</span>
          <PixelSegmentBar
            value={slot.stress}
            max={slot.maxStress}
            gap={2}
            className="[&>div]:!h-2 [&>div]:!w-2"
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 font-mono text-[10px] text-[var(--foreground-muted)]">
        <span className="truncate">
          {slot.location} · {slot.gameTime}
        </span>
        <span className="flex-shrink-0">
          {slot.clocks > 0 && (
            <span className="text-[var(--error)]">
              {slot.clocks} clock{slot.clocks === 1 ? "" : "s"} running ·{" "}
            </span>
          )}
          {slot.lastPlayed}
        </span>
      </div>
    </button>
  );
}

export function ContinueScreen({
  slots,
  onResume,
  onNewGame,
}: {
  slots: SaveSlot[];
  onResume?: (id: string) => void;
  onNewGame?: () => void;
}) {
  const [selectedId, setSelectedId] = React.useState(slots[0]?.id ?? null);

  return (
    <AppShell frameVariant="simple" effect="none">
      <div className="flex h-full flex-col gap-3 p-4">
        <div className="flex flex-shrink-0 items-baseline justify-between border-b-2 border-[var(--primary)] pb-2">
          <h1 className="font-pixel text-[length:var(--typo-title)] uppercase tracking-widest text-[var(--primary)]">
            Continue
          </h1>
          <span className="font-pixel text-[9px] tracking-widest text-[var(--foreground-muted)]">
            {slots.length} RUN{slots.length === 1 ? "" : "S"}
          </span>
        </div>

        <Frame variant="default" fillContent className="min-h-0 flex-1">
          {slots.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <p className="font-pixel text-[11px] uppercase tracking-widest text-[var(--foreground-muted)]">
                No runs yet
              </p>
              <p className="max-w-xs font-mono text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                Start a new game to pick a world and make a character. Your runs appear here.
              </p>
            </div>
          ) : (
            <div className="flex h-full flex-col gap-2 overflow-y-auto">
              {slots.map((s) => (
                <Slot
                  key={s.id}
                  slot={s}
                  selected={selectedId === s.id}
                  onSelect={() => setSelectedId(s.id)}
                />
              ))}
            </div>
          )}
        </Frame>

        <div className="flex flex-shrink-0 gap-2">
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => selectedId && onResume?.(selectedId)}
            className="flex-1 border-pixel border-[var(--primary)] bg-[var(--surface)] p-3 font-pixel text-[10px] uppercase tracking-widest text-[var(--primary)] disabled:opacity-30"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onNewGame}
            className="flex-1 border-pixel border-[var(--foreground-muted)] bg-transparent p-3 font-pixel text-[10px] uppercase tracking-widest text-[var(--foreground-muted)]"
          >
            New Game
          </button>
        </div>
      </div>
    </AppShell>
  );
}
