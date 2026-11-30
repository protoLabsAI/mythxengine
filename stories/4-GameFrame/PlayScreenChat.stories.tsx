/**
 * PlayScreenChat comp (#1291 M0a) — the next play screen, proved at the
 * 960×720 floor window before any app code moves.
 *
 * Top: the scene band, 40% of the height (max 360px), 16:9 art cover-cropped
 * from the centre. The only HUD on the art: a location + time plate
 * (top-left), a clocks plate (top-right, only while a clock is running) and a
 * slim party strip along the bottom edge (≤4 members; past that the PC and
 * "+N"). No eyebrows, section labels, turn counters, paging arrows or beat
 * chips — state shows through the thing itself (#863 play-surface rule; KJ:
 * "Need to keep the HUD minimal and clean").
 *
 * Below: the chat log — turn groups (player line, prose, then the turn's
 * cards: outcome card, lead line, inline Roll/Rethink decision), past turns
 * dimmed to --foreground-secondary — then text-only suggestion chips and the
 * parser input.
 *
 * Type floor (#998): every player-read string is at least --typo-label (11px);
 * 8px only on aria-hidden glyphs. Plates use --surface-overlay with
 * --foreground-primary/--foreground-secondary text, never --foreground-muted
 * (it fails contrast on deadband-grim).
 *
 * Existing components are composed where they exist (OutcomeCard, DecisionPanel,
 * ParserInput, InitialsAvatar, GlyphKit SegmentClock / ScrollArea /
 * PixelHealthBar / PixelSegmentBar); the band, HUD plates and chat log are
 * static comp markup until the new components land.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { ScrollArea, SegmentClock, useReducedMotion } from "@mythxengine/glyphkit";
import { PixelHealthBar, PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import type { CharacterSnapshot, GameFrame } from "@mythxengine/types";
import {
  DecisionPanel,
  InitialsAvatar,
  ParserInput,
  OutcomeCard,
} from "../../apps/web/src/components/frame";
import {
  PLAY_CHAT_FIVE_PARTY,
  PLAY_CHAT_FRAME,
  PLAY_CHAT_FRAME_NO_CLOCKS,
  PLAY_CHAT_SETTLED_CLOCKS,
  PLAY_CHAT_TURNS,
  PLAY_CHAT_TURNS_DECISION,
  type PlayChatTurn,
} from "./fixtures";

/** The smallest window the shipped app can hand the surface (tauri.conf.json min size). */
const SCREEN_WIDTH = 960;
const SCREEN_HEIGHT = 720;

/** Past this many members the strip shows the PC and "+N". */
const MAX_STRIP_MEMBERS = 4;

/** Every HUD plate: the overlay surface, readable text tokens, the 11px floor. */
const PLATE =
  "border-pixel border-[var(--foreground-secondary)] bg-[var(--surface-overlay)] " +
  "font-pixel text-[length:var(--typo-label)] text-[var(--foreground-primary)]";

type ArtState = "ready" | "pending" | "failed" | "none";

/** Clocks the HUD shows: running ones only (not paused, not yet full). */
function runningClocks(clocks: GameFrame["clocks"]): GameFrame["clocks"] {
  return clocks.filter((c) => !c.paused && c.filled < c.segments);
}

/** The members the strip draws, and how many it folds into "+N". */
function stripMembers(party: CharacterSnapshot[]): {
  shown: CharacterSnapshot[];
  hidden: number;
} {
  if (party.length <= MAX_STRIP_MEMBERS) return { shown: party, hidden: 0 };
  const pc = party.find((m) => m.isPlayer) ?? party[0];
  return { shown: [pc], hidden: party.length - 1 };
}

// ---------------------------------------------------------------- HUD

function LocationPlate({ frame }: { frame: GameFrame }) {
  return (
    <div
      data-hud="location"
      className={`${PLATE} flex min-w-0 max-w-[55%] flex-col gap-1 px-2 py-1`}
    >
      <span className="truncate uppercase">{frame.location}</span>
      <span className="text-[var(--foreground-secondary)]">{frame.time.formatted}</span>
    </div>
  );
}

function ClocksPlate({ clocks }: { clocks: GameFrame["clocks"] }) {
  if (clocks.length === 0) return null;
  return (
    <div data-hud="clocks" className={`${PLATE} ml-auto flex flex-col items-end gap-1 p-1`}>
      {clocks.map((c) => (
        <SegmentClock
          key={c.id}
          variant="compact"
          label={c.name}
          filled={c.filled}
          total={c.segments}
          mode={c.type === "progress" ? "progress" : "countdown"}
          doom={c.doom}
          className="border-0 bg-transparent px-1 py-0 [&>span]:!text-[length:var(--typo-label)]"
        />
      ))}
    </div>
  );
}

function StripMember({ m }: { m: CharacterSnapshot }) {
  return (
    <div data-member={m.id} className="flex w-48 min-w-0 items-center gap-2">
      <InitialsAvatar name={m.name} size={22} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate">{m.name}</span>
        <div className="flex items-center gap-2">
          {/* PixelHealthBar wraps its bar in an unstyled div, so the sizing lives on this one. */}
          <div
            data-hp
            role="meter"
            aria-label={`${m.name} health`}
            aria-valuemin={0}
            aria-valuemax={m.maxHp}
            aria-valuenow={m.hp}
            className="min-w-0 flex-1"
          >
            <PixelHealthBar
              value={m.hp}
              max={m.maxHp}
              fillColor="var(--success)"
              className="h-1.5 w-full border border-black/50"
            />
          </div>
          {m.stress && (
            <PixelSegmentBar
              value={m.stress.current}
              max={m.stress.max}
              meter={{ label: `${m.name} stress` }}
              gap={1}
              className="[&>div]:!h-1.5 [&>div]:!w-1.5"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function PartyStrip({ party, inline = false }: { party: CharacterSnapshot[]; inline?: boolean }) {
  const { shown, hidden } = stripMembers(party);
  return (
    <div
      data-hud="party"
      className={`${PLATE} flex min-w-0 max-w-full items-center gap-3 px-2 py-1 ${inline ? "" : "self-start"}`}
    >
      {shown.map((m) => (
        <StripMember key={m.id} m={m} />
      ))}
      {hidden > 0 && (
        <span className="shrink-0 text-[var(--foreground-secondary)]">
          <span aria-hidden="true">+{hidden}</span>
          <span className="sr-only">{hidden} more in the party</span>
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------- scene band

/** Quiet stand-in while art is coming (pulses) or won't come (still). Never an error. */
function ConjuringPlaceholder({ pending }: { pending: boolean }) {
  const reduceMotion = useReducedMotion();
  const pulse = pending && !reduceMotion;
  return (
    <div
      data-art={pending ? "pending" : "failed"}
      data-pulse={pulse ? "true" : "false"}
      className={`absolute inset-0 flex items-center justify-center bg-[var(--surface)] ${
        pulse ? "animate-pulse" : ""
      }`}
      style={{
        backgroundImage:
          "repeating-linear-gradient(45deg, color-mix(in srgb, var(--foreground-secondary) 8%, transparent) 0 2px, transparent 2px 8px)",
      }}
    >
      <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-secondary)]">
        conjuring…
      </span>
    </div>
  );
}

function SceneBand({ frame, art }: { frame: GameFrame; art: Exclude<ArtState, "none"> }) {
  const clocks = runningClocks(frame.clocks);
  return (
    <div
      data-band="scene"
      className="relative h-[40%] max-h-[360px] shrink-0 overflow-hidden border-pixel border-[var(--primary)]"
    >
      {art === "ready" && frame.image.url ? (
        <img
          src={frame.image.url}
          alt={frame.image.caption ?? ""}
          data-art="ready"
          className="absolute inset-0 h-full w-full object-cover object-center [image-rendering:pixelated]"
        />
      ) : (
        <ConjuringPlaceholder pending={art === "pending"} />
      )}
      <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-2">
        <LocationPlate frame={frame} />
        <ClocksPlate clocks={clocks} />
      </div>
      <div className="absolute inset-x-2 bottom-2">
        <PartyStrip party={frame.party} />
      </div>
    </div>
  );
}

/** No art at all: the band collapses to one ~40px row of plates. */
function PlateRow({ frame }: { frame: GameFrame }) {
  const clocks = runningClocks(frame.clocks);
  return (
    <div data-band="plates" className="flex h-10 shrink-0 items-stretch gap-2">
      <div
        data-hud="location"
        className={`${PLATE} flex min-w-0 max-w-[40%] items-center gap-2 px-2`}
      >
        <span className="truncate uppercase">{frame.location}</span>
        <span className="shrink-0 text-[var(--foreground-secondary)]">{frame.time.formatted}</span>
      </div>
      <PartyStrip party={frame.party} inline />
      <ClocksPlate clocks={clocks} />
    </div>
  );
}

// ------------------------------------------------------------ chat log

function TurnGroup({
  turn,
  past,
  party,
}: {
  turn: PlayChatTurn;
  past: boolean;
  party: CharacterSnapshot[];
}) {
  const actor = turn.awaiting ? party.find((m) => m.id === turn.awaiting?.actorId) : undefined;
  return (
    <article
      data-turn={turn.id}
      data-past={past ? "true" : "false"}
      className={`flex flex-col gap-2 ${
        past ? "text-[var(--foreground-secondary)]" : "text-[var(--foreground-primary)]"
      }`}
    >
      <p className="font-pixel text-[length:var(--typo-label)] text-[var(--primary)]">
        <span aria-hidden="true">&gt; </span>
        {turn.playerInput}
      </p>
      <p className="text-[length:var(--typo-body)] leading-relaxed">{turn.prose}</p>
      {turn.resolution && (
        <div className={past ? "opacity-70" : undefined}>
          <OutcomeCard resolution={turn.resolution} />
        </div>
      )}
      {turn.lead && (
        <p data-card="lead" className="flex gap-2 text-[length:var(--typo-label)]">
          <span aria-hidden="true" className="text-[var(--info)]">
            ◆
          </span>
          <span className="sr-only">New lead: </span>
          {turn.lead}
        </p>
      )}
      {turn.awaiting && actor && (
        <DecisionPanel
          awaiting={turn.awaiting}
          actor={actor}
          onCommit={() => console.log("[story] roll")}
          onDecline={() => console.log("[story] rethink")}
        />
      )}
    </article>
  );
}

// -------------------------------------------------------------- screen

function PlayScreenChat({
  frame,
  turns,
  art,
}: {
  frame: GameFrame;
  turns: PlayChatTurn[];
  art: ArtState;
}) {
  const deciding = turns.some((t) => t.awaiting);
  const logRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns]);

  return (
    <div
      data-testid="play-screen-chat"
      style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT }}
      className="flex flex-col gap-2 overflow-hidden bg-[var(--background)] p-2"
    >
      {art === "none" ? <PlateRow frame={frame} /> : <SceneBand frame={frame} art={art} />}
      <ScrollArea
        ref={logRef}
        variant="pixel"
        aria-label="Story so far"
        className="min-h-0 flex-1 border-pixel border-[var(--foreground-secondary)] bg-[var(--surface)] p-3"
      >
        <div className="flex flex-col gap-4">
          {turns.map((t, i) => (
            <TurnGroup key={t.id} turn={t} past={i < turns.length - 1} party={frame.party} />
          ))}
        </div>
      </ScrollArea>
      <ParserInput
        actions={frame.actions}
        allowFreeText={frame.allowFreeText}
        disabled={deciding}
        onSubmit={(s) => console.log("[story] submit", s)}
      />
    </div>
  );
}

// ------------------------------------------------------------ stories

const meta: Meta<typeof PlayScreenChat> = {
  title: "4 Game Frame/Play Screen Chat",
  component: PlayScreenChat,
  parameters: {
    layout: "centered",
    viewport: {
      options: {
        floor960x720: {
          name: "Floor window (960x720)",
          styles: { width: `${SCREEN_WIDTH}px`, height: `${SCREEN_HEIGHT}px` },
          type: "desktop",
        },
      },
    },
    docs: {
      description: {
        component:
          "The next play screen at the 960×720 floor (#1291): scene band with a minimal HUD " +
          "(location + time, running clocks, party strip) over a chat log, suggestion chips " +
          "and the parser input. Every story ships in kingdom-quest and deadband-grim.",
      },
    },
  },
  globals: { viewport: { value: "floor960x720", isRotated: false } },
  args: { frame: PLAY_CHAT_FRAME, turns: PLAY_CHAT_TURNS, art: "ready" },
};
export default meta;
type Story = StoryObj<typeof PlayScreenChat>;

/** Labels, counters and chrome the HUD must never draw. */
const FORBIDDEN_HUD_TEXT = /\b(PARTY|WORLD|TURN|BEAT|WRITING|VIEWING)\b/;

async function expectMinimalHud(canvasElement: HTMLElement, clocks: boolean) {
  const screen = within(canvasElement).getByTestId("play-screen-chat");
  const hud = Array.from(screen.querySelectorAll<HTMLElement>("[data-hud]"));
  const kinds = hud.map((el) => el.dataset.hud);
  await expect(kinds).toEqual(clocks ? ["location", "clocks", "party"] : ["location", "party"]);
  for (const el of hud) await expect(el.textContent ?? "").not.toMatch(FORBIDDEN_HUD_TEXT);
  // Every member's HP bar is actually drawn (a collapsed wrapper renders it 0px wide).
  for (const bar of Array.from(screen.querySelectorAll<HTMLElement>("[data-hp]"))) {
    await expect(bar.getBoundingClientRect().width).toBeGreaterThan(20);
  }
  // Nothing on the art but the plates.
  const band = screen.querySelector('[data-band="scene"]');
  if (band) {
    const overlays = Array.from(band.children).filter(
      (el) => !el.hasAttribute("data-art") && el.tagName !== "IMG"
    );
    for (const o of overlays) {
      await expect(o.querySelectorAll("[data-hud]").length).toBeGreaterThan(0);
    }
  }
}

/** No readable text in the screen below the 11px floor; aria-hidden glyphs are exempt. */
async function expectTypeFloor(canvasElement: HTMLElement) {
  const screen = within(canvasElement).getByTestId("play-screen-chat");
  const tooSmall: string[] = [];
  const walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest('[aria-hidden="true"], .sr-only')) continue;
    // DieFace's numeral sits in the aria-hidden card body; anything else is player-read.
    if (parseFloat(getComputedStyle(el).fontSize) < 11) tooSmall.push(n.textContent.trim());
  }
  await expect(tooSmall).toEqual([]);
}

function preset(theme: "kingdom-quest" | "deadband-grim") {
  return { theme, viewport: { value: "floor960x720", isRotated: false } };
}

function story(
  name: string,
  theme: "kingdom-quest" | "deadband-grim",
  args: Partial<React.ComponentProps<typeof PlayScreenChat>>,
  description: string,
  play: Story["play"]
): Story {
  return {
    name: `${name} (${theme})`,
    args,
    globals: preset(theme),
    parameters: { docs: { description: { story: description } } },
    play,
  };
}

// ArtReady — art in, one clock running: all three plates.
const ART_READY_DOC =
  "Scene art ready, one clock running: the location + time plate, the clocks plate and " +
  "the party strip are the whole HUD.";
const artReadyPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, true);
  await expectTypeFloor(canvasElement);
  const img = canvasElement.querySelector<HTMLImageElement>('img[data-art="ready"]');
  await expect(img).not.toBeNull();
  await expect(getComputedStyle(img as HTMLImageElement).objectFit).toBe("cover");
  // Past turns dim; the latest doesn't.
  const turns = Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-turn]"));
  await expect(turns.map((t) => t.dataset.past)).toEqual(["true", "true", "false"]);
};

export const ArtReadyKingdomQuest = story(
  "ArtReady",
  "kingdom-quest",
  {},
  ART_READY_DOC,
  artReadyPlay
);
export const ArtReadyDeadbandGrim = story(
  "ArtReady",
  "deadband-grim",
  {},
  ART_READY_DOC,
  artReadyPlay
);

// ArtPending — band keeps its size; the placeholder pulses (still under reduced motion).
const ART_PENDING_DOC =
  "Art still generating: the band keeps its full size and shows a quiet “conjuring” " +
  "placeholder that pulses — and holds still under prefers-reduced-motion. Narration " +
  "never waits on it.";
const artPendingPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, false);
  await expectTypeFloor(canvasElement);
  const placeholder = canvasElement.querySelector<HTMLElement>('[data-art="pending"]');
  await expect(placeholder).not.toBeNull();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  await expect(placeholder?.dataset.pulse).toBe(reduce ? "false" : "true");
  const band = canvasElement.querySelector<HTMLElement>('[data-band="scene"]');
  await expect(Math.round(band?.getBoundingClientRect().height ?? 0)).toBeGreaterThan(200);
};
const pendingArgs = {
  frame: {
    ...PLAY_CHAT_FRAME_NO_CLOCKS,
    image: { ...PLAY_CHAT_FRAME.image, url: null, status: "pending" as const },
  },
  art: "pending" as const,
};

export const ArtPendingKingdomQuest = story(
  "ArtPending",
  "kingdom-quest",
  pendingArgs,
  ART_PENDING_DOC,
  artPendingPlay
);
export const ArtPendingDeadbandGrim = story(
  "ArtPending",
  "deadband-grim",
  pendingArgs,
  ART_PENDING_DOC,
  artPendingPlay
);

// ArtFailed — the same placeholder, still; never an error.
const ART_FAILED_DOC =
  "Generation failed or timed out: the same placeholder, without the pulse. A failed image " +
  "is never an error — nothing on the screen says so.";
const artFailedPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, false);
  await expectTypeFloor(canvasElement);
  const placeholder = canvasElement.querySelector<HTMLElement>('[data-art="failed"]');
  await expect(placeholder?.dataset.pulse).toBe("false");
  await expect(canvasElement.textContent ?? "").not.toMatch(/error|failed|unavailable/i);
};
const failedArgs = {
  frame: { ...PLAY_CHAT_FRAME_NO_CLOCKS, image: { ...PLAY_CHAT_FRAME.image, url: null } },
  art: "failed" as const,
};

export const ArtFailedKingdomQuest = story(
  "ArtFailed",
  "kingdom-quest",
  failedArgs,
  ART_FAILED_DOC,
  artFailedPlay
);
export const ArtFailedDeadbandGrim = story(
  "ArtFailed",
  "deadband-grim",
  failedArgs,
  ART_FAILED_DOC,
  artFailedPlay
);

// NoArt — the band collapses to a ~40px plate row; the chat log takes the height.
const NO_ART_DOC =
  "No art at all: the scene band collapses to one ~40px row of plates (location + time, " +
  "party) and the chat log takes the height. A paused and a finished clock exist, but " +
  "neither is running, so no clocks plate.";
const noArtPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, false);
  await expectTypeFloor(canvasElement);
  await expect(canvasElement.querySelector('[data-band="scene"]')).toBeNull();
  const row = canvasElement.querySelector<HTMLElement>('[data-band="plates"]');
  await expect(Math.round(row?.getBoundingClientRect().height ?? 0)).toBe(40);
};
const noArtArgs = {
  frame: {
    ...PLAY_CHAT_FRAME,
    clocks: PLAY_CHAT_SETTLED_CLOCKS,
    image: { url: null, status: "none" as const },
  },
  art: "none" as const,
};

export const NoArtKingdomQuest = story("NoArt", "kingdom-quest", noArtArgs, NO_ART_DOC, noArtPlay);
export const NoArtDeadbandGrim = story("NoArt", "deadband-grim", noArtArgs, NO_ART_DOC, noArtPlay);

// DecisionOpen — the latest turn is paused on Roll/Rethink; the parser waits.
const DECISION_OPEN_DOC =
  "The latest turn is paused on the stakes: the Roll / Rethink block sits inline at the " +
  "bottom of the turn, and the chips and parser input are disabled until it is answered.";
const decisionOpenPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, true);
  await expectTypeFloor(canvasElement);
  const canvas = within(canvasElement);
  await expect(canvas.getByRole("button", { name: /roll/i })).toBeEnabled();
  await expect(canvas.getByRole("button", { name: /rethink/i })).toBeEnabled();
  await expect(canvas.getByLabelText("Your action")).toBeDisabled();
};
const decisionArgs = { turns: PLAY_CHAT_TURNS_DECISION };

export const DecisionOpenKingdomQuest = story(
  "DecisionOpen",
  "kingdom-quest",
  decisionArgs,
  DECISION_OPEN_DOC,
  decisionOpenPlay
);
export const DecisionOpenDeadbandGrim = story(
  "DecisionOpen",
  "deadband-grim",
  decisionArgs,
  DECISION_OPEN_DOC,
  decisionOpenPlay
);

// FivePartyMembers — past four, the strip shows the PC and "+N".
const FIVE_PARTY_DOC =
  "Five in the party: the strip holds at most four, so past that it shows the PC and “+4”.";
const fivePartyPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, false);
  await expectTypeFloor(canvasElement);
  const strip = canvasElement.querySelector<HTMLElement>('[data-hud="party"]');
  const members = Array.from(strip?.querySelectorAll<HTMLElement>("[data-member]") ?? []);
  await expect(members.map((m) => m.dataset.member)).toEqual(["pc-1"]);
  await expect(strip?.textContent ?? "").toContain("+4");
};
const fivePartyArgs = { frame: { ...PLAY_CHAT_FRAME_NO_CLOCKS, party: PLAY_CHAT_FIVE_PARTY } };

export const FivePartyMembersKingdomQuest = story(
  "FivePartyMembers",
  "kingdom-quest",
  fivePartyArgs,
  FIVE_PARTY_DOC,
  fivePartyPlay
);
export const FivePartyMembersDeadbandGrim = story(
  "FivePartyMembers",
  "deadband-grim",
  fivePartyArgs,
  FIVE_PARTY_DOC,
  fivePartyPlay
);
