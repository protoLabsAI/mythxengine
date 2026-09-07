import { describe, expect, it } from "vitest";
import { JsonlDecoder } from "../jsonl.js";

describe("native JSONL framing", () => {
  it("handles every byte boundary including split UTF-8 and multiple records", () => {
    const decoder = new JsonlDecoder();
    const records: unknown[] = [];
    for (const byte of Buffer.from('{"text":"旅🦊"}\r\n\n{"n":2}\n')) {
      records.push(...decoder.push(Uint8Array.of(byte)));
    }
    decoder.end();
    expect(records).toEqual([{ text: "旅🦊" }, { n: 2 }]);
  });

  it("does not mistake a JSON string's escaped newline for a boundary", () => {
    const decoder = new JsonlDecoder();
    expect(decoder.push(Buffer.from('"a\\nb"\n'))).toEqual(["a\nb"]);
    decoder.end();
  });

  it.each(['{"secret":"do not leak"}\nnot json\n', '{"x":}\n'])(
    "rejects malformed records without including their content",
    (input) => {
      expect(() => new JsonlDecoder().push(Buffer.from(input))).toThrow(
        "Native runtime failed: protocol"
      );
    }
  );

  it("rejects invalid UTF-8 instead of silently replacing bytes", () => {
    expect(() => new JsonlDecoder().push(Buffer.from([34, 0xff, 34, 10]))).toThrow("protocol");
  });

  it("rejects a truncated final line even if its JSON happens to parse", () => {
    const decoder = new JsonlDecoder();
    decoder.push(Buffer.from('{"x":1}'));
    expect(() => decoder.end()).toThrow("incomplete");
    expect(() => decoder.push(Buffer.from("\n"))).toThrow("protocol");
  });

  it("bounds unterminated lines across chunks and permits the exact byte limit", () => {
    const decoder = new JsonlDecoder(2);
    expect(decoder.push(Buffer.from("{}\n{}\n"))).toEqual([{}, {}]);
    decoder.push(Buffer.from("12"));
    expect(() => decoder.push(Buffer.from("3"))).toThrow("output_limit");
  });

  it.each(["invalid\n", '"\xff"\n', "12345"])(
    "poisons the decoder after malformed or oversized input",
    (input) => {
      const decoder = new JsonlDecoder(4);
      expect(() => decoder.push(Buffer.from(input, "latin1"))).toThrow();
      expect(() => decoder.push(Buffer.from("{}\n"))).toThrow("protocol");
      expect(() => decoder.end()).toThrow("protocol");
    }
  );

  it("accepts a long record fragmented into individual bytes", () => {
    const decoder = new JsonlDecoder(65536);
    const text = "x".repeat(65534);
    for (const byte of Buffer.from(JSON.stringify(text))) {
      expect(decoder.push(Uint8Array.of(byte))).toEqual([]);
    }
    expect(decoder.push(Buffer.from("\n"))).toEqual([text]);
    decoder.end();
    expect(() => decoder.end()).toThrow("protocol");
  });

  it.each([0, -1, NaN, Infinity, 1.5])("rejects an invalid line limit: %s", (limit) => {
    expect(() => new JsonlDecoder(limit)).toThrow("configuration");
  });
});
