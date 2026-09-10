import { describe, it, expect, vi } from "vitest";

const store = vi.hoisted(() => ({
  session: { combat: undefined as { active: boolean } | undefined },
  act: { actNumber: 1, messageCount: 16 },
  pages: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: async () => store.session }),
  getActManager: () => ({ getActiveAct: async () => store.act }),
  getStoryPageManager: () => ({ listForSession: async () => store.pages }),
}));

import { parsePageJson, shouldGenerateStoryPage } from "../story-page";

describe("shouldGenerateStoryPage", () => {
  const complete = { actNumber: 1, status: "complete", createdAt: new Date().toISOString() };

  it("fires once the act has eight exchanges and no chat page yet", async () => {
    store.pages = [];
    expect(await shouldGenerateStoryPage("s1")).toBe(true);
    store.pages = [complete];
    expect(await shouldGenerateStoryPage("s1")).toBe(false);
  });

  it("does not count frame play's pages against the chat cadence", async () => {
    // The same table holds pages frame memory wrote from committed
    // frames. They cover beats this act's message count knows nothing
    // about, so they must not stand in for the chat window's own page.
    store.pages = [
      { ...complete, triggerTurnId: "frame-8-aaaaaaaa", frameTurns: { first: 1, last: 8 } },
    ];
    expect(await shouldGenerateStoryPage("s1")).toBe(true);
  });
});

describe("parsePageJson", () => {
  it("parses raw valid JSON", () => {
    const raw = '{"title":"X","text":"hello","keyEvents":["a"]}';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "hello", keyEvents: ["a"] });
  });

  it("strips markdown json fences", () => {
    const raw = '```json\n{"title":"X","text":"hello"}\n```';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "hello" });
  });

  it("strips bare ``` fences", () => {
    const raw = '```\n{"title":"X","text":"hello"}\n```';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "hello" });
  });

  it("recovers JSON from prose-wrapped responses", () => {
    const raw = 'Sure, here is the page:\n{"title":"X","text":"hello"}\nLet me know if…';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "hello" });
  });

  it("returns null for empty input", () => {
    expect(parsePageJson("")).toBeNull();
    expect(parsePageJson("   ")).toBeNull();
  });

  it("returns null for unparseable garbage", () => {
    expect(parsePageJson("totally not json")).toBeNull();
  });

  it("returns null for JSON arrays (we expect an object)", () => {
    expect(parsePageJson('["nope"]')).toBeNull();
  });

  it("returns null for JSON null/booleans/numbers", () => {
    expect(parsePageJson("null")).toBeNull();
    expect(parsePageJson("true")).toBeNull();
    expect(parsePageJson("42")).toBeNull();
  });

  it("handles fence with trailing prose", () => {
    const raw = 'Here you go:\n```json\n{"title":"X","text":"y"}\n```\nDone.';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "y" });
  });

  it("falls back to brace-slice when no fences but extra prose", () => {
    const raw = 'OK {"title":"X","text":"y","keyEvents":[]} done';
    expect(parsePageJson(raw)).toEqual({ title: "X", text: "y", keyEvents: [] });
  });
});
