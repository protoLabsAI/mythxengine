import { describe, expect, it } from "vitest";
import { MediaEntrySchema, MediaManifestSchema } from "../schemas/media.js";

describe("generated media provenance schema", () => {
  it("round-trips measured dimensions, unknown seeds, provider identity, and controls", () => {
    const entry = MediaEntrySchema.parse({
      id: "media-1",
      filename: "gen_media-1.png",
      mimeType: "image/png",
      entityType: "npc",
      entityId: "captain",
      role: "portrait",
      sizeBytes: 123,
      width: 384,
      height: 256,
      createdAt: "2026-09-14T00:00:00.000Z",
      generation: {
        provider: "images-api",
        model: "pixel-xl",
        prompt: "a revised portrait prompt",
        requestedSeed: 77,
        seed: null,
        requestedDimensions: { width: 768, height: 768 },
        outputDimensions: { width: 384, height: 256 },
        controls: {},
        providerMetadata: { providerCreatedAt: 1_725_000_000 },
      },
    });

    const reloaded = MediaManifestSchema.parse(JSON.parse(JSON.stringify({ entries: [entry] })));

    expect(reloaded.entries[0]).toEqual(entry);
    expect(reloaded.entries[0].generation).toMatchObject({
      provider: "images-api",
      model: "pixel-xl",
      requestedSeed: 77,
      seed: null,
      outputDimensions: { width: 384, height: 256 },
      controls: {},
      providerMetadata: { providerCreatedAt: 1_725_000_000 },
    });
  });

  it.each([-1, 1.5])("rejects an invalid media byte count (%s)", (sizeBytes) => {
    expect(
      MediaEntrySchema.safeParse({
        id: "media-invalid-size",
        filename: "gen_media-invalid-size.png",
        mimeType: "image/png",
        sizeBytes,
        createdAt: "2026-09-14T00:00:00.000Z",
      }).success
    ).toBe(false);
  });
});
