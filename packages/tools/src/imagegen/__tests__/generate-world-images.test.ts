import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@mythxengine/types";
import { generateWorldImagesTool } from "../generate-world-images.js";
import { ImageGenUnavailableError } from "../pixelgen-client.js";

describe("generate_world_images provider admission", () => {
  it("reports missing provider configuration once instead of failing every entity", async () => {
    const listByEntity = vi.fn(async () => []);
    const context = {
      worldPacks: {
        get: vi.fn(async () => ({
          archetypes: {
            scout: { id: "scout", name: "Scout" },
            mage: { id: "mage", name: "Mage" },
          },
        })),
      },
      worldMedia: { listByEntity },
      imageGen: undefined,
    } as unknown as ToolContext;

    await expect(
      generateWorldImagesTool.handler({ packId: "world-test", entityTypes: ["archetype"] }, context)
    ).rejects.toBeInstanceOf(ImageGenUnavailableError);
    expect(listByEntity).toHaveBeenCalledOnce();
  });
});
