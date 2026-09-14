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
