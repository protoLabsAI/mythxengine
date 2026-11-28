/**
 * #1234: the broadcast STATE_SYNC snapshot is player-safe (no hidden
 * characters). A GM socket gets a per-socket GM snapshot, swapped in by
 * `stateEventForRole`, so the GM keeps hidden characters across syncs
 * while player and shared sockets never receive them.
 *
 * Storage is a real SQLite file in a temp directory this test owns, seeded
 * the same way as build-game-snapshot.test.ts.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession, type GameSnapshot } from "@mythxengine/types";
import { closeSqliteConnections, getDb } from "@mythxengine/storage";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-state-event-role-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { Channels, createEvent } = await import("@/server/eventBus");
const { buildGameSnapshot, stateEventForRole } = await import("../sync");

let sessionId: string;
let counter = 0;

async function seedSession(): Promise<void> {
  await getSessionManager().create(createEmptySession(sessionId, "Role fixture"));
  const db = getDb(fixture.dbPath);
  const row = db.prepare("SELECT state FROM sessions WHERE id = ?").get(sessionId) as {
    state: string;
  };
  const state = JSON.parse(row.state) as Record<string, unknown>;
  state.characters = {
    rook: { id: "rook", name: "Rook", hp: { current: 6, max: 7 } },
    shade: { id: "shade", name: "The Shade", hp: { current: 9, max: 9 }, hidden: true },
  };
  db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), sessionId);
}

/** The event `publishStateSync` broadcasts: the player-safe snapshot. */
function stateSyncEvent() {
  const snapshot = buildGameSnapshot(sessionId);
  if (!snapshot) throw new Error("fixture session missing");
  const channel = Channels.state(sessionId);
  return createEvent("STATE_SYNC", channel, { snapshot }, { type: "server" }, sessionId);
}

function characterIds(event: { payload: unknown }): string[] {
  const { snapshot } = event.payload as { snapshot: GameSnapshot };
  return snapshot.characters.map((c) => c.id).sort();
}

beforeEach(async () => {
  sessionId = `role-${++counter}`;
  await seedSession();
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

describe("stateEventForRole", () => {
  it("gives a GM socket both the visible and the hidden character", () => {
    const event = stateSyncEvent();
    const forGm = stateEventForRole(event, "gm", sessionId);
    expect(characterIds(forGm)).toEqual(["rook", "shade"]);
    // Envelope is preserved; the broadcast event itself is not mutated.
    expect(forGm.id).toBe(event.id);
    expect(forGm.type).toBe("STATE_SYNC");
    expect(forGm.channel).toBe(event.channel);
    expect(characterIds(event)).toEqual(["rook"]);
  });

  it.each(["player", "shared"] as const)("gives a %s socket only the visible character", (role) => {
    const event = stateSyncEvent();
    const tailored = stateEventForRole(event, role, sessionId);
    expect(tailored).toBe(event);
    expect(characterIds(tailored)).toEqual(["rook"]);
  });

  it("returns a non-STATE_SYNC event unchanged for a GM socket", () => {
    const channel = Channels.state(sessionId);
    const event = createEvent(
      "CLOCK_TICKED",
      channel,
      { clockId: "c1" },
      { type: "server" },
      sessionId
    );
    expect(stateEventForRole(event, "gm", sessionId)).toBe(event);
  });

  it("falls back to the original event when the GM snapshot cannot be built", () => {
    const event = stateSyncEvent();
    expect(stateEventForRole(event, "gm", "no-such-session")).toBe(event);
  });
});
