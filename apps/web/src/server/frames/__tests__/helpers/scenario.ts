/**
 * Normalization for frame-path scenario goldens (#708).
 *
 * A golden is only useful if the parts that legitimately change every run
 * — clock time, generated ids, durations — are removed, and everything
 * else is left exactly as it is. Normalizing more than that turns a
 * golden into a shape check that passes while the game misbehaves, so
 * each substitution below is deliberate and narrow.
 *
 * Pure functions, no mocks: the test file owns the fixture and the
 * module mocks, this file owns what a transcript looks like.
 */

/** One turn's observable outcome, everything a reviewer needs to judge it. */
export interface TurnTranscript {
  turn: number;
  intent: string;
  /** The GameFrame the executor returned — what the player would see. */
  frame: unknown;
  /** The session as persisted afterwards. */
  state: unknown;
  /** Frame history as persisted, one line per beat. */
  history: string[];
  /** Events published during the turn, in order. */
  events: unknown[];
}

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Generated frame ids carry a random suffix: `frame-3-1a2b3c4d`. */
const FRAME_ID = /^frame-(\d+)-[0-9a-f]{8}$/;

/**
 * Fields whose values are wall-clock, random, or machine-speed. Replaced
 * with a marker so a diff shows *that* they are present without failing
 * on what they happen to be this run.
 */
const VOLATILE_KEYS = new Set([
  "createdAt",
  "updatedAt",
  "timestamp",
  "startedAt",
  "completedAt",
  "durationMs",
  "latencyMs",
  "seed",
  "turnToken",
  "requestId",
  "traceId",
  "turnId",
]);

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      out[key] = VOLATILE_KEYS.has(key) ? `<${key}>` : normalizeValue(inner);
    }
    return out;
  }
  if (typeof value === "string") {
    if (ISO_TIMESTAMP.test(value)) return "<timestamp>";
    const frame = FRAME_ID.exec(value);
    if (frame) return `frame-${frame[1]}`;
  }
  return value;
}

/**
 * Replace the fixture's session id so goldens do not pin a counter: whole
 * string values equal to the id, and the id segment of an event channel
 * (`session:<id>:chat`). Other strings that merely contain the id are kept.
 */
function withoutSessionId(value: unknown, sessionId: string): unknown {
  if (value === sessionId) return "<session>";
  if (typeof value === "string" && value.startsWith(`session:${sessionId}:`)) {
    return `session:<session>:${value.slice(`session:${sessionId}:`.length)}`;
  }
  if (Array.isArray(value)) return value.map((inner) => withoutSessionId(inner, sessionId));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      out[key] = withoutSessionId(inner, sessionId);
    }
    return out;
  }
  return value;
}

export function normalizeFrame(frame: unknown, sessionId: string): unknown {
  return normalizeValue(withoutSessionId(frame, sessionId));
}

/**
 * The persisted session, minus the fields that restate the frame and the
 * history captured alongside them (lastFrame, frameHistory, turnBeats). Keeping the full blob here would
 * triple the golden and make every narration edit a three-way diff.
 */
export function normalizeState(state: unknown, sessionId: string): unknown {
  const clone = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
  const world = (clone.worldState ?? {}) as Record<string, unknown>;
  const lastFrame = world.lastFrame as { id?: string } | undefined;
  const history = Array.isArray(world.frameHistory)
    ? (world.frameHistory as Array<{ id: string }>)
    : [];
  // Each turn's beats restate its frame too: keep only their ids and kinds.
  const turnBeats = (world.turnBeats ?? {}) as Record<
    string,
    Array<{ id: string; beatKind?: string }>
  >;
  clone.worldState = {
    ...world,
    lastFrame: lastFrame?.id ?? null,
    frameHistory: `${history.length} frame(s)`,
    turnBeats: Object.fromEntries(
      Object.entries(turnBeats).map(([turn, beats]) => [
        turn,
        // Beat ids are the frame id plus `-b<n>`; drop the frame id's nonce.
        beats.map(
          (beat) =>
            `${beat.id.replace(/^(frame-\d+)-[0-9a-f]{8}/, "$1")} (${beat.beatKind ?? "no kind"})`
        ),
      ])
    ),
  };
  return normalizeValue(withoutSessionId(clone, sessionId));
}

/** One readable line per persisted beat: the order and the prose. */
export function summarizeHistory(state: unknown): string[] {
  const world = ((state as { worldState?: Record<string, unknown> }).worldState ?? {}) as Record<
    string,
    unknown
  >;
  const history = Array.isArray(world.frameHistory)
    ? (world.frameHistory as Array<{ turn: number; sceneType: string; narration: string }>)
    : [];
  return history.map((frame) => `${frame.turn} ${frame.sceneType}: ${frame.narration}`);
}

/**
 * Published events, reduced to what a reviewer would check: the channel,
 * the type, and the payload minus its volatile fields.
 */
export function normalizeEvents(
  calls: Array<[string, { type: string; payload?: unknown }]>,
  sessionId: string
): unknown[] {
  return calls.map(([channel, event]) => ({
    channel: withoutSessionId(channel, sessionId),
    type: event.type,
    payload: normalizeValue(withoutSessionId(event.payload ?? null, sessionId)),
  }));
}
