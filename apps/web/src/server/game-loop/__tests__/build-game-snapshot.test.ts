/**
 * #1220: characters stored with `hidden: true` are GM-only. The snapshot
 * is broadcast to every client in the session by `publishStateSync`, so
 * hidden characters must be dropped server-side, not just in the UI.
 *
 * Storage is a real SQLite file in a temp directory this test owns. The
 * stored state is written raw, so the `hidden` flag reaches
 * `buildGameSnapshot` exactly as persisted.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession } from "@mythxengine/types";
import { closeSqliteConnections, getDb } from "@mythxengine/storage";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-build-snapshot-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    publish: vi.fn(),
  };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/server/eventBus", async (original) => ({
  ...(await original<typeof import("@/server/eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { buildGameSnapshot, publishStateSync } = await import("../sync");

let sessionId: string;
let counter = 0;

/** Seed a session whose stored state holds one hidden and one visible character. */
async function seedSession(): Promise<void> {
  await getSessionManager().create(createEmptySession(sessionId, "Snapshot fixture"));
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

beforeEach(async () => {
  fixture.publish.mockReset();
  sessionId = `snapshot-${++counter}`;
  await seedSession();
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

describe("buildGameSnapshot", () => {
  it("leaves hidden characters out and keeps visible ones unchanged", () => {
    const snapshot = buildGameSnapshot(sessionId);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.characters).toEqual([
      {
        id: "rook",
        name: "Rook",
        hp: 6,
        maxHp: 7,
        conditions: [],
        isPlayer: false,
        portraitUrl: null,
      },
    ]);
  });

  it("carries each character's portrait url, null for one without", () => {
    const db = getDb(fixture.dbPath);
    const row = db.prepare("SELECT state FROM sessions WHERE id = ?").get(sessionId) as {
      state: string;
    };
    const state = JSON.parse(row.state) as { characters: Record<string, Record<string, unknown>> };
    state.characters.mira = {
      id: "mira",
      name: "Mira",
      hp: { current: 5, max: 5 },
      images: { portrait: { url: "/media/mira.png", alt: "Mira" } },
    };
    db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), sessionId);

    const portraits = buildGameSnapshot(sessionId)?.characters.map((c) => [c.id, c.portraitUrl]);
    expect(portraits).toEqual([
      ["rook", null],
      ["mira", "/media/mira.png"],
    ]);
  });
});

describe("publishStateSync", () => {
  it("broadcasts a snapshot without hidden characters", () => {
    publishStateSync(sessionId);
    expect(fixture.publish).toHaveBeenCalledTimes(1);
    const [, event] = fixture.publish.mock.calls[0] as [
      string,
      { payload: { snapshot: { characters: Array<{ id: string }> } } },
    ];
    expect(event.payload.snapshot.characters.map((c) => c.id)).toEqual(["rook"]);
  });
});
