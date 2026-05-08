import { describe, it, expect } from "vitest";
import { parsePageJson } from "../story-page";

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
