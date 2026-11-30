/**
 * GameFrame fixtures for the Terminal play-surface stories. These are
 * real `GameFrame` envelopes (@mythxengine/types) — the same shape
 * GET /api/sessions/:id/frame returns — with deterministic seeded-SVG
 * scene art standing in for imagegen output.
 */

import type {
  CharacterSnapshot,
  FrameAwaiting,
  FrameClockTick,
  GameFrame,
} from "@mythxengine/types";

// Mulberry32 — same family as the engine's RNG, keeps art stable.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pixelScene(seed: number, palette: string[], focal: string): string {
  const rng = mulberry32(seed);
  const cols = 16;
  const rows = 9;
  const cell = 20;
  const rects: string[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const dx = Math.abs(x - cols / 2) / (cols / 2);
      const dy = Math.abs(y - rows / 2) / (rows / 2);
      const edge = Math.max(dx, dy);
      const idx = Math.min(
        palette.length - 1,
        Math.floor(edge * palette.length * (0.7 + rng() * 0.6))
      );
      rects.push(
        `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${palette[idx]}"/>`
      );
    }
  }
  for (let i = 0; i < 7; i++) {
    const fx = Math.floor(cols / 2 + (rng() - 0.5) * 4) * cell;
    const fy = Math.floor(rows / 2 + (rng() - 0.5) * 3) * cell;
    rects.push(`<rect x="${fx}" y="${fy}" width="${cell}" height="${cell}" fill="${focal}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cell}" height="${rows * cell}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function pixelPortrait(initials: string, bg: string, fg = "#f0f0f5"): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" shape-rendering="crispEdges"><rect width="64" height="64" fill="${bg}"/><rect x="0" y="0" width="64" height="4" fill="${fg}" opacity="0.4"/><rect x="0" y="60" width="64" height="4" fill="#000" opacity="0.4"/><text x="32" y="40" font-family="monospace" font-size="22" font-weight="bold" fill="${fg}" text-anchor="middle">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const SCENES = {
  corridor: pixelScene(7, ["#2a2a3e", "#1e1e2e", "#16161e", "#0c0c12"], "#d4a72c"),
  ambush: pixelScene(13, ["#3e2a2a", "#2e1e1e", "#1e1212", "#120c0c"], "#cc3333"),
  shop: pixelScene(21, ["#4a3a26", "#3a2c1e", "#261e14", "#16120c"], "#e0b341"),
  campfire: pixelScene(34, ["#26303e", "#1a2230", "#121622", "#0a0c14"], "#e07b39"),
  parley: pixelScene(55, ["#2e3a2e", "#1e2a1e", "#141e14", "#0c120c"], "#9686ab"),
};

const SESSION_ID = "story-session";

const PARTY: GameFrame["party"] = [
  {
    id: "pc-1",
    name: "Bram",
    hp: 14,
    maxHp: 20,
    conditions: ["Bleeding"],
    isPlayer: true,
    stress: { current: 3, max: 9 },
  },
  {
    id: "pc-2",
    name: "Wren",
    hp: 9,
    maxHp: 12,
    conditions: [],
    isPlayer: true,
    stress: { current: 6, max: 9 },
    trauma: [{ id: "t1", name: "Haunted", description: "", acquiredAt: "" }],
  },
  {
    id: "pc-3",
    name: "Kez",
    hp: 11,
    maxHp: 14,
    conditions: ["Hidden"],
    isPlayer: false,
    stress: { current: 1, max: 9 },
  },
];

const CLOCKS: GameFrame["clocks"] = [
  {
    id: "c1",
    name: "Cult Ritual",
    segments: 6,
    filled: 3,
    type: "countdown",
    doom: "The bell finishes its song",
    paused: false,
  },
  {
    id: "c2",
    name: "Lantern Oil",
    segments: 8,
    filled: 5,
    type: "countdown",
    paused: false,
  },
];

const TIME: GameFrame["time"] = { day: 3, hour: 22, minute: 30, formatted: "Day 3, 22:30" };

const base = {
  sessionId: SESSION_ID,
  party: PARTY,
  clocks: CLOCKS,
  revealedClockIds: [] as string[],
  leadsRevealed: [] as GameFrame["leadsRevealed"],
  time: TIME,
  allowFreeText: true,
  hints: [] as string[],
};

export const EXPLORATION_FRAME: GameFrame = {
  ...base,
  id: "frame-12-fixture",
  turn: 12,
  sceneType: "exploration",
  location: "The Sunken Stair — Undercroft",
  image: {
    url: SCENES.corridor,
    status: "ready",
    caption: "A drowned stairwell descends into amber lamplight.",
  },
  narration:
    "The stair ends at a flooded landing. Black water laps at the third step, and somewhere below, a bell tolls — slow, patient, wrong. Kez crouches by an iron grate half-buried in silt; fresh scratches ring its lock. The lantern gutters. You have minutes of oil, not hours.",
  hints: [
    "The grate's scratches look recent",
    "The bell tolls from the east",
    "Wren senses a ward nearby",
  ],
  actions: [
    {
      id: "a1",
      label: "Pick the grate lock",
      kind: "custom",
      hint: "Kez — Finesse, risky",
      disabled: false,
    },
    {
      id: "a2",
      label: "Wade toward the bell",
      kind: "move",
      hint: "Desperate position",
      disabled: false,
    },
    { id: "a3", label: "Examine the ward", kind: "custom", hint: "Wren — Attune", disabled: false },
    { id: "a4", label: "Fall back upstairs", kind: "move", disabled: false },
  ],
};

export const COMBAT_FRAME: GameFrame = {
  ...base,
  id: "frame-13-fixture",
  turn: 13,
  sceneType: "combat",
  location: "The Sunken Stair — Flooded Landing",
  image: {
    url: SCENES.ambush,
    status: "ready",
    caption: "Rotward acolytes rise from the black water.",
  },
  narration:
    "The water erupts. Two husks lurch up from the shallows, lantern light sliding off drowned skin, while the Rotward's bell-keeper raises a rusted censer on the far ledge. Bram's blade is already out. Round one — the bell keeps time.",
  clocks: [CLOCKS[0]],
  combat: {
    round: 1,
    enemies: [
      {
        id: "e1",
        name: "Drowned Husk",
        hp: 6,
        maxHp: 6,
        tier: "minion",
        conditions: [],
        portraitUrl: pixelPortrait("HU", "#444"),
      },
      {
        id: "e2",
        name: "Drowned Husk",
        hp: 4,
        maxHp: 6,
        tier: "minion",
        conditions: ["Slowed"],
        portraitUrl: pixelPortrait("HU", "#444"),
      },
      {
        id: "e3",
        name: "Bell-Keeper",
        hp: 14,
        maxHp: 14,
        tier: "elite",
        conditions: [],
        portraitUrl: pixelPortrait("BK", "#6e2222"),
      },
    ],
    initiative: [
      { id: "pc-3", name: "Kez", isEnemy: false, active: false },
      { id: "pc-1", name: "Bram", isEnemy: false, active: true },
      { id: "e1", name: "Husks", isEnemy: true, active: false },
      { id: "pc-2", name: "Wren", isEnemy: false, active: false },
      { id: "e3", name: "Bell-Keeper", isEnemy: true, active: false },
    ],
  },
  actions: [
    { id: "a1", label: "Attack", kind: "attack", hint: "Pick a target", disabled: false },
    { id: "a2", label: "Skill", kind: "custom", disabled: false },
    { id: "a3", label: "Item", kind: "use_item", disabled: false },
    { id: "a4", label: "Defend", kind: "custom", disabled: false },
    { id: "a5", label: "Flee", kind: "move", hint: "Desperate", disabled: false },
  ],
};

export const DIALOGUE_FRAME: GameFrame = {
  ...base,
  id: "frame-18-fixture",
  turn: 18,
  sceneType: "dialogue",
  location: "Wardgate Chapel — Nave",
  image: {
    url: SCENES.parley,
    status: "ready",
    caption: "Sister Maraline waits beneath the cracked rose window.",
  },
  narration:
    "Sister Maraline doesn't turn when you enter. She keeps her eyes on the drowned altar, hands folded, voice carrying in the empty nave.",
  dialogue: {
    npcName: "Sister Maraline",
    npcPortraitUrl: pixelPortrait("SM", "#2e4e6e"),
    text: "You went below. I can smell the bell-water on you. So tell me, sellsword — when it tolled, did it know your name yet? Because it learns. That is what no one in this parish will say out loud.",
    responses: [
      {
        id: "r1",
        text: "“It can learn my blade first. Tell me how to stop the ritual.”",
        tone: "Defiant",
      },
      { id: "r2", text: "“What does it want with the names?”", tone: "Probe" },
      { id: "r3", text: "“We found scratches on the east grate. Yours?”", tone: "Press" },
      { id: "r4", text: "Say nothing. Let the silence work.", tone: "Hold" },
    ],
  },
  actions: [],
};

export const SHOP_FRAME: GameFrame = {
  ...base,
  id: "frame-21-fixture",
  turn: 21,
  sceneType: "shop",
  location: "Marl's Sundries — Backroom Counter",
  image: {
    url: SCENES.shop,
    status: "ready",
    caption: "Marl keeps the good stock behind the counter.",
  },
  narration:
    "Marl flips the CLOSED sign and bolts the door before he'll even look at your coin. “Bell trouble buys at bell prices,” he says, laying oilcloth over the counter. “But for the crew that cleared my cellar — I can be persuaded toward fair.”",
  clocks: [CLOCKS[1]],
  shop: {
    shopName: "Marl's Sundries",
    keeperName: "Marl",
    keeperPortraitUrl: pixelPortrait("ML", "#8a6d3b"),
    playerGold: 47,
    flavor: "Bell trouble buys at bell prices.",
    items: [
      {
        id: "i1",
        name: "Lantern Oil ×3",
        price: 6,
        rarity: "common",
        blurb: "Resets the oil clock.",
      },
      {
        id: "i2",
        name: "Salt-Iron Charm",
        price: 18,
        rarity: "uncommon",
        blurb: "+1d vs. drowned things.",
      },
      {
        id: "i3",
        name: "Wax Ear-Plugs",
        price: 9,
        rarity: "uncommon",
        blurb: "Ignore the bell's next toll.",
      },
      {
        id: "i4",
        name: "Vial of Old Light",
        price: 35,
        rarity: "rare",
        blurb: "Banishes one shadow, once.",
      },
    ],
  },
  actions: [
    { id: "a1", label: "Sell loot", kind: "custom", disabled: false },
    { id: "a2", label: "Haggle", kind: "custom", hint: "Sway, controlled", disabled: false },
    { id: "a3", label: "Leave", kind: "move", disabled: false },
  ],
};

export const REST_FRAME: GameFrame = {
  ...base,
  id: "frame-24-fixture",
  turn: 24,
  sceneType: "rest",
  location: "Chapel Bell-Loft — Safe Haven",
  image: {
    url: SCENES.campfire,
    status: "ready",
    caption: "A brazier, three bedrolls, and the one bell that doesn't ring.",
  },
  narration:
    "The loft is the one place in the parish where the tolling can't reach. Wren strings the salt line twice anyway. The brazier takes; warmth crawls back into your hands. For one night, the world is exactly as small as this room.",
  rest: {
    haven: "Chapel Bell-Loft",
    campEvent:
      "During second watch, Kez hears scratching under the floorboards — patient, rhythmic, gone by dawn.",
    options: [
      {
        id: "o1",
        label: "Short rest",
        cost: "1 hour, ticks Lantern Oil",
        effect: "Recover 2 stress each",
      },
      {
        id: "o2",
        label: "Long rest",
        cost: "Until dawn, ticks Cult Ritual",
        effect: "Full stress, heal 1 harm tier",
      },
      {
        id: "o3",
        label: "Talk it out",
        cost: "A scene",
        effect: "Wren or Bram clears +1 extra stress",
      },
      { id: "o4", label: "Break camp now", cost: "", effect: "No recovery" },
    ],
  },
  actions: [],
};

export const PENDING_IMAGE_FRAME: GameFrame = {
  ...EXPLORATION_FRAME,
  id: "frame-12-pending",
  image: {
    url: null,
    status: "pending",
    caption: "A drowned stairwell descends into amber lamplight.",
  },
};

export const ALL_FRAMES: Record<string, GameFrame> = {
  exploration: EXPLORATION_FRAME,
  combat: COMBAT_FRAME,
  dialogue: DIALOGUE_FRAME,
  shop: SHOP_FRAME,
  rest: REST_FRAME,
};

// ------------------------------------------------ pending decisions (#863)

/** Bram (stress 3/9): the actor for the calm decisions. */
export const DECISION_ACTOR: CharacterSnapshot = PARTY[0];

/** Wren at 8/9 stress: any 2-stress spend breaks her. */
export const DECISION_ACTOR_FRAYED: CharacterSnapshot = {
  ...PARTY[1],
  stress: { current: 8, max: 9 },
};

export const AWAITING_STAKES: FrameAwaiting = {
  kind: "stakes_confirm",
  decisionId: "dec-stakes-1",
  actorId: "pc-1",
  attempt: "Pry the grate before the bell finishes",
  stakes: { position: "risky", effect: "standard", ability: "MIGHT", difficulty: "hard" },
  testLabel: "MIGHT · DC 14",
  traumaCertain: false,
};

/** A desperate roll Wren (8/9 stress) cannot survive badly: trauma is certain. */
export const AWAITING_STAKES_TRAUMA: FrameAwaiting = {
  kind: "stakes_confirm",
  decisionId: "dec-stakes-2",
  actorId: "pc-2",
  attempt: "Leap the gap to the bell tower",
  stakes: { position: "desperate", effect: "standard", ability: "GRACE", difficulty: "hard" },
  testLabel: "GRACE · DC 14",
  traumaCertain: true,
};

/**
 * Stakes with no position or effect: only the ability and difficulty are
 * known, and no testLabel, so the chips render the test line on their own.
 */
export const AWAITING_STAKES_TEST_ONLY: FrameAwaiting = {
  kind: "stakes_confirm",
  decisionId: "dec-stakes-3",
  actorId: "pc-1",
  attempt: "Read the sigils scratched into the grate",
  stakes: { ability: "WIT", difficulty: "hard" },
  traumaCertain: false,
};

export const AWAITING_PUSH: FrameAwaiting = {
  kind: "push",
  decisionId: "dec-push-1",
  actorId: "pc-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};

export const AWAITING_PUSH_TRAUMA: FrameAwaiting = {
  ...AWAITING_PUSH,
  decisionId: "dec-push-2",
  actorId: "pc-2",
  traumaCertain: true,
};

/** Already at the best tier the bonus can reach: the push buys nothing. */
export const AWAITING_PUSH_CANNOT_IMPROVE: FrameAwaiting = {
  ...AWAITING_PUSH,
  decisionId: "dec-push-3",
  bestReachableTier: "partial",
  bestReachOdds: 1,
};

export const AWAITING_RESIST: FrameAwaiting = {
  kind: "resist",
  decisionId: "dec-resist-1",
  actorId: "pc-1",
  severity: "severe",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
};

export const AWAITING_BARGAIN: FrameAwaiting = {
  kind: "bargain",
  decisionId: "dec-bargain-1",
  actorId: "pc-1",
  offer: "The grate gives, but the noise carries down to whatever rings the bell.",
  cost: { stress: 1, clockId: "c1", clockTicks: 1 },
};

// ------------------------------------------------ beat reel (#863 Phase 1)

/** Shared envelope of turn 14's beats: same scene, same HUD, one beat each. */
const beatBase = {
  ...base,
  // The default rules' stress costs, as projection stamps them: +1d6 pushes.
  stressCosts: {
    push: 2,
    pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
    flashback: 2,
    resist: { min: 1, max: 3 },
    newTracker: { current: 0, max: 9 },
  },
  turn: 14,
  actNumber: 2,
  sceneType: "exploration" as const,
  location: "The Sunken Stair — Undercroft",
  image: {
    url: SCENES.corridor,
    status: "ready" as const,
    caption: "A drowned stairwell descends into amber lamplight.",
  },
  playerInput: "Pry the grate before the bell finishes",
  actions: [],
};

/** STAKES: the confirmed attempt, its position, effect and test. */
export const BEAT_STAKES: GameFrame = {
  ...beatBase,
  id: "frame-14-beat-1",
  beatKind: "stakes",
  narration: "",
  awaiting: AWAITING_STAKES,
};

/** First roll: Kez holds the lantern steady — a clean success. */
export const BEAT_OUTCOME_LANTERN: GameFrame = {
  ...beatBase,
  id: "frame-14-beat-2",
  beatKind: "outcome",
  narration: "",
  resolution: {
    tier: "success",
    summary: "Kez braces the lantern on the rail; the light holds.",
    testLabel: "FINESSE · DC 10",
    roll: { natural: 14, total: 16, margin: 6 },
    position: "controlled",
    effect: "standard",
    gmMoves: [],
    clocksTicked: [],
    pushAvailable: false,
    actorId: "pc-3",
  },
};

/** Bram's pry: partial on the first throw. */
const GRATE_RESOLUTION: NonNullable<GameFrame["resolution"]> = {
  tier: "partial",
  summary: "The grate bends but the lock holds; the scrape echoes downward.",
  testLabel: "MIGHT · DC 14",
  roll: { natural: 9, total: 12, margin: -2 },
  position: "risky",
  effect: "standard",
  gmMoves: [{ id: "tick_clock", label: "Tick a clock" }],
  clocksTicked: [],
  pushAvailable: true,
  actorId: "pc-1",
};

/** Second roll: Bram's pry lands partial, and the turn pauses on a push. */
export const BEAT_OUTCOME_GRATE: GameFrame = {
  ...beatBase,
  id: "frame-14-beat-3",
  beatKind: "outcome",
  narration: "",
  resolution: GRATE_RESOLUTION,
  awaiting: AWAITING_PUSH,
};

/** NARRATE: prose against the final result. */
export const BEAT_NARRATION: GameFrame = {
  ...beatBase,
  id: "frame-14-beat-5",
  beatKind: "narration",
  narration:
    "Iron screams, then gives. Bram drops the bent grate into the silt and the bell below misses a beat — as if something heard. Kez lowers the lantern into the opening: rungs, slick with black water, going down further than the light can follow.",
  actions: [
    { id: "b1", label: "Climb down first", kind: "move", disabled: false },
    { id: "b2", label: "Drop the lantern to look", kind: "custom", disabled: false },
    { id: "b3", label: "Listen to the bell", kind: "custom", disabled: false },
  ],
};

/**
 * The whole turn, stacked: stakes → two outcomes (the second paused on a
 * push) → prose. The push collapses to its one-line form under the beat
 * that asked it, once the player has answered (`STACKED_TURN_CHOICES`).
 */
export const STACKED_TURN_BEATS: GameFrame[] = [
  BEAT_STAKES,
  BEAT_OUTCOME_LANTERN,
  BEAT_OUTCOME_GRATE,
  BEAT_NARRATION,
];

/** The player pushed the grate roll. */
export const STACKED_TURN_CHOICES: Record<string, "commit" | "decline"> = {
  [AWAITING_PUSH.decisionId]: "commit",
};

/** Mid-turn: the dice and the push are done and the prose is still streaming. */
export const STREAMING_TURN_BEATS: GameFrame[] = STACKED_TURN_BEATS.slice(0, 3);
export const STREAMING_TEXT =
  "Iron screams, then gives. Bram drops the bent grate into the silt and the bell below";

/** Paused on the push: the panel docks in the action bar, the reel holds still. */
export const AWAITING_TURN_BEATS: GameFrame[] = STACKED_TURN_BEATS.slice(0, 3);

// ------------------------------------------------ reel consequences (#1259)
// The outcome-beat consequences OutcomeCard has no room for: clock ticks
// (visible, DOOM, hidden) and a push that cost trauma. Each resolution
// below is the outcome beat its reel line sits under.

/** A visible clock moving 1 → 2 of 6, with its stage narrative. */
export const CLOCK_TICK_LEAK: FrameClockTick = {
  clockId: "clock-leak",
  name: "The Leak Spreads",
  hidden: false,
  previousStage: 1,
  currentStage: 2,
  totalStages: 6,
  reachedDoom: false,
  narrative:
    "Black water finds the second step. The silt at the bottom of the stair begins to lift and turn.",
};

/** The same clock filling its last segment. */
export const CLOCK_TICK_LEAK_DOOM: FrameClockTick = {
  ...CLOCK_TICK_LEAK,
  previousStage: 5,
  currentStage: 6,
  reachedDoom: true,
  narrative: "The undercroft floods to the ceiling. The way back up the stair is under water.",
};

/**
 * A hidden clock ticking. The stages and narrative are real data the GM
 * holds; the reel line shows neither.
 */
export const CLOCK_TICK_HIDDEN: FrameClockTick = {
  clockId: "clock-choir",
  name: "The Drowned Choir Wakes",
  hidden: true,
  previousStage: 2,
  currentStage: 3,
  totalStages: 8,
  reachedDoom: false,
  narrative: "A third voice joins the bell.",
};

/** Bram's pry lands partial and the leak clock ticks. */
export const RESOLUTION_LEAK_TICK: NonNullable<GameFrame["resolution"]> = {
  ...GRATE_RESOLUTION,
  pushAvailable: false,
  clocksTicked: [CLOCK_TICK_LEAK],
};

/** A failure that fills the leak clock. */
export const RESOLUTION_LEAK_DOOM: NonNullable<GameFrame["resolution"]> = {
  ...GRATE_RESOLUTION,
  tier: "failure",
  summary: "The grate holds; behind it the wall gives way instead.",
  roll: { natural: 4, total: 7, margin: -7 },
  pushAvailable: false,
  clocksTicked: [CLOCK_TICK_LEAK_DOOM],
};

/** A partial that advances a clock the players can't see. */
export const RESOLUTION_HIDDEN_TICK: NonNullable<GameFrame["resolution"]> = {
  ...GRATE_RESOLUTION,
  pushAvailable: false,
  clocksTicked: [CLOCK_TICK_HIDDEN],
};

/** Wren pushes a partial up to success, and the stress tips her into trauma. */
export const RESOLUTION_PUSHED_TRAUMA: NonNullable<GameFrame["resolution"]> = {
  ...GRATE_RESOLUTION,
  tier: "success",
  summary: "The lock snaps under the second heave, and something in Wren snaps with it.",
  roll: { natural: 9, total: 15, margin: 1 },
  gmMoves: [],
  pushAvailable: false,
  actorId: "pc-2",
  pushed: { bonus: 1, stressCost: 2, traumaGained: "Pushed Too Far" },
};

// ------------------------------------------- play screen chat comp (#1291)
// The scene + minimal HUD over a chat log. The scene/HUD half is a real
// GameFrame (location, time, party, clocks, image); the chat half is a
// list of turn groups — player line, prose, then the turn's cards — that
// no component renders yet, so the comp draws it from this shape.

/** One turn in the chat log: what the player did, what the GM said, then the turn's cards. */
export interface PlayChatTurn {
  id: string;
  playerInput: string;
  prose: string;
  /** The roll, shown as the outcome card under the prose. */
  resolution?: NonNullable<GameFrame["resolution"]>;
  /** A lead the turn revealed, as one line under the prose. */
  lead?: string;
  /** The decision the turn is paused on (the inline Roll/Rethink block). */
  awaiting?: FrameAwaiting;
}

/** Turn 14's scene: the undercroft, one running clock. */
export const PLAY_CHAT_FRAME: GameFrame = {
  ...base,
  id: "frame-14-play-chat",
  turn: 14,
  sceneType: "exploration",
  location: "The Sunken Stair — Undercroft",
  image: {
    url: SCENES.corridor,
    status: "ready",
    caption: "A drowned stairwell descends into amber lamplight.",
  },
  clocks: [CLOCKS[0]],
  narration: "",
  actions: [
    { id: "pc1", label: "Climb down first", kind: "move", disabled: false },
    { id: "pc2", label: "Drop the lantern to look", kind: "custom", disabled: false },
    { id: "pc3", label: "Listen to the bell", kind: "custom", disabled: false },
  ],
};

/** The same scene with no clock running: the clocks plate is gone. */
export const PLAY_CHAT_FRAME_NO_CLOCKS: GameFrame = { ...PLAY_CHAT_FRAME, clocks: [] };

/** A paused and a finished clock: neither is "running", so neither reaches the HUD. */
export const PLAY_CHAT_SETTLED_CLOCKS: GameFrame["clocks"] = [
  { ...CLOCKS[0], id: "c-paused", paused: true },
  { ...CLOCKS[1], id: "c-done", filled: CLOCKS[1].segments },
];

/** Five in the party: the strip shows the PC and "+4". */
export const PLAY_CHAT_FIVE_PARTY: GameFrame["party"] = [
  ...PARTY,
  {
    id: "pc-4",
    name: "Oriel",
    hp: 6,
    maxHp: 10,
    conditions: [],
    isPlayer: false,
    stress: { current: 2, max: 9 },
  },
  {
    id: "pc-5",
    name: "Tamsin",
    hp: 12,
    maxHp: 12,
    conditions: [],
    isPlayer: false,
    stress: { current: 0, max: 9 },
  },
];

const PLAY_CHAT_EARLIER: PlayChatTurn[] = [
  {
    id: "t12",
    playerInput: "Follow the bell down the stair",
    prose:
      "The stair ends at a flooded landing. Black water laps at the third step, and somewhere below a bell tolls — slow, patient, wrong.",
  },
  {
    id: "t13",
    playerInput: "Kez checks the grate for tracks",
    prose:
      "Fresh scratches ring the lock, and a smear of tallow on the bars. Someone came through here tonight with a candle and a key they didn't trust.",
    resolution: BEAT_OUTCOME_LANTERN.resolution,
    lead: "The candle-maker on Lantern Row sells that tallow.",
  },
];

/** Three turns; the latest rolled partial and revealed a lead. */
export const PLAY_CHAT_TURNS: PlayChatTurn[] = [
  ...PLAY_CHAT_EARLIER,
  {
    id: "t14",
    playerInput: "Pry the grate before the bell finishes",
    prose:
      "Iron screams, then gives. Bram drops the bent grate into the silt and the bell below misses a beat — as if something heard. Rungs, slick with black water, go down further than the light can follow.",
    resolution: GRATE_RESOLUTION,
    lead: "The bell answers noise. Something below is listening.",
  },
];

/** The latest turn is paused on the stakes: the Roll/Rethink block sits at its bottom. */
export const PLAY_CHAT_TURNS_DECISION: PlayChatTurn[] = [
  ...PLAY_CHAT_EARLIER,
  {
    id: "t14",
    playerInput: "Pry the grate before the bell finishes",
    prose:
      "Bram sets his shoulder to the bars. The lock is old, the hinges older; the bell has two more notes in it, maybe three.",
    awaiting: AWAITING_STAKES,
  },
];
