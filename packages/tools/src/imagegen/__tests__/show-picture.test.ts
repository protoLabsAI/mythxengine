/**
 * show_picture records the GM's choice of a picture for this turn (#1291
 * M3.1); generation and the once-per-turn limit live in the executor.
 */

import { describe, expect, it } from "vitest";
import type { ToolContext } from "@mythxengine/types";
import { ShowPictureInputSchema, showPictureTool } from "../show-picture.js";
import { showPictureTool as exported } from "../index.js";

const ctx = {} as unknown as ToolContext;

describe("show_picture", () => {
  it("is exported from the imagegen index", () => {
    expect(exported).toBe(showPictureTool);
    expect(showPictureTool.name).toBe("show_picture");
  });

  it("rejects an empty subject", () => {
    expect(ShowPictureInputSchema.safeParse({ subject: "", kind: "creature" }).success).toBe(false);
  });

  it("rejects a subject over 120 characters", () => {
    expect(
      ShowPictureInputSchema.safeParse({ subject: "x".repeat(121), kind: "object" }).success
    ).toBe(false);
  });

  it("rejects an unknown kind", () => {
    expect(
      ShowPictureInputSchema.safeParse({ subject: "the docks", kind: "location" }).success
    ).toBe(false);
  });

  it("rejects extra keys", () => {
    expect(
      ShowPictureInputSchema.safeParse({ subject: "a drowned lantern", kind: "object", url: "x" })
        .success
    ).toBe(false);
  });

  it("accepts the session id every frame-turn dispatch stamps on the input", () => {
    expect(
      ShowPictureInputSchema.safeParse({ subject: "a gull", kind: "creature", sessionId: "s-1" })
        .success
    ).toBe(true);
  });

  it.each(["character", "creature", "object"] as const)(
    "accepts a valid %s and returns accepted",
    async (kind) => {
      const input = ShowPictureInputSchema.parse({ subject: "the harbormaster", kind });
      await expect(showPictureTool.handler(input, ctx)).resolves.toEqual({
        accepted: true,
        subject: "the harbormaster",
        kind,
      });
    }
  );
});
