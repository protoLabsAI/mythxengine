import { describe, expect, it, vi } from "vitest";
import { createEmptySession, nullEventBus, type ToolContext } from "@mythxengine/types";
import { startDialogueTool } from "../start-dialogue.js";

const bundledPortrait = { url: "/bundled-captain.png", alt: "Captain" };

function contextFor(
  listByEntity: NonNullable<ToolContext["worldMedia"]>["listByEntity"]
): ToolContext {
  const session = createEmptySession("dialogue", "Dialogue");
  session.worldPackId = "harbor";

  return {
    sessions: { get: vi.fn(async () => session) },
    worldPacks: {
      get: vi.fn(async () => ({
        npcs: {
          captain: {
            id: "captain",
            name: "Captain",
            narrativeRole: "ally",
            images: { portrait: bundledPortrait },
          },
        },
      })),
    },
    worldMedia: { listByEntity },
    eventBus: nullEventBus,
  } as unknown as ToolContext;
}

describe("start_dialogue portrait resolution", () => {
  it("uses the complete session identity for a runtime NPC before a same-ID pack NPC", async () => {
    const session = createEmptySession("dialogue", "Dialogue");
    session.worldPackId = "harbor";
    session.npcs.captain = {
      id: "captain",
      name: "Mara Vale",
      description: "A guide in a green cloak.",
      personality: "direct",
      motivation: "lead the party home",
      attitude: "friendly",
      dialogueHints: ["Keep close. The fog moves."],
      narrativeRole: "ally",
      runtime: true,
      images: { portrait: { url: "/api/media/dialogue/runtime-captain.png" } },
    };
    const worldPackGet = vi.fn(async () => ({
      npcs: {
        captain: {
          id: "captain",
          name: "Wrong Pack Captain",
          narrativeRole: "antagonist",
          dialogueHints: ["Wrong greeting"],
          images: { portrait: bundledPortrait },
        },
      },
    }));
    const ctx = {
      sessions: { get: vi.fn(async () => session) },
      worldPacks: { get: worldPackGet },
      worldMedia: { listByEntity: vi.fn(async () => []) },
      eventBus: nullEventBus,
    } as unknown as ToolContext;

    const result = await startDialogueTool.handler(
      { sessionId: "dialogue", npcId: "captain" },
      ctx
    );

    expect(result).toMatchObject({
      npcName: "Mara Vale",
      portrait: "/api/media/dialogue/runtime-captain.png",
      greeting: "Keep close. The fog moves.",
    });
    expect(result.responses.length).toBeGreaterThan(0);
    expect(worldPackGet).not.toHaveBeenCalled();
  });

  it("falls back to same-ID world art while keeping a runtime NPC's identity", async () => {
    const session = createEmptySession("dialogue", "Dialogue");
    session.worldPackId = "harbor";
    session.npcs.captain = {
      id: "captain",
      name: "Mara Vale",
      description: "A guide in a green cloak.",
      personality: "direct",
      motivation: "lead the party home",
      attitude: "friendly",
      dialogueHints: ["Keep close. The fog moves."],
      narrativeRole: "ally",
      runtime: true,
    };
    const listByEntity = vi.fn(async () => [
      { id: "accepted", filename: "accepted.png", role: "portrait" },
    ]);
    const ctx = {
      sessions: { get: vi.fn(async () => session) },
      worldPacks: {
        get: vi.fn(async () => ({
          npcs: {
            captain: {
              id: "captain",
              name: "Wrong Pack Captain",
              narrativeRole: "antagonist",
              dialogueHints: ["Wrong greeting"],
              images: { portrait: bundledPortrait },
            },
          },
        })),
      },
      worldMedia: { listByEntity },
      eventBus: nullEventBus,
    } as unknown as ToolContext;

    const result = await startDialogueTool.handler(
      { sessionId: "dialogue", npcId: "captain" },
      ctx
    );

    expect(result).toMatchObject({
      npcName: "Mara Vale",
      narrativeRole: "ally",
      portrait: "/api/media/world/harbor/accepted.png",
      greeting: "Keep close. The fog moves.",
    });
    expect(result.responses).toContain("Let's talk strategy");
    expect(listByEntity).toHaveBeenCalledWith("harbor", "npc", "captain");
  });

  it("prefers the accepted world-media portrait over the bundled reference", async () => {
    const listByEntity = vi.fn(async () => [
      { id: "accepted", filename: "accepted.png", role: "portrait" },
    ]);

    const result = await startDialogueTool.handler(
      { sessionId: "dialogue", npcId: "captain" },
      contextFor(listByEntity)
    );

    expect(listByEntity).toHaveBeenCalledWith("harbor", "npc", "captain");
    expect(result.portrait).toBe("/api/media/world/harbor/accepted.png");
  });

  it("keeps the bundled portrait when accepted-media lookup fails", async () => {
    const result = await startDialogueTool.handler(
      { sessionId: "dialogue", npcId: "captain" },
      contextFor(vi.fn(async () => Promise.reject(new Error("manifest unavailable"))))
    );

    expect(result.portrait).toBe(bundledPortrait.url);
    expect(result.npcName).toBe("Captain");
  });
});
