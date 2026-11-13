import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractFileMapEntries } from "../../scripts/extract-file-map.js";
import { getAvailablePrompts } from "../langfuse-executor.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("extractFileMapEntries", () => {
  it("matches double-quoted entries", () => {
    const source = `
      const FILE_MAP: Record<string, string> = {
        "RPG MCP Frame GM": resolve(__dirname, "./raw/frame/gm.md"),
      };
    `;
    expect(extractFileMapEntries(source)).toEqual([
      { name: "RPG MCP Frame GM", path: "frame/gm" },
    ]);
  });

  it("matches single-quoted entries", () => {
    const source = `
      const FILE_MAP: Record<string, string> = {
        'RPG MCP Deep Agent System': resolve(__dirname, './raw/deep-agent/system.md'),
      };
    `;
    expect(extractFileMapEntries(source)).toEqual([
      { name: "RPG MCP Deep Agent System", path: "deep-agent/system" },
    ]);
  });

  it("matches multi-line entries (prettier wraps long ones)", () => {
    const source = `
      const FILE_MAP: Record<string, string> = {
        "RPG MCP Phase Session Selection": resolve(
          __dirname,
          "./raw/deep-agent/phase-session-selection.md"
        ),
      };
    `;
    expect(extractFileMapEntries(source)).toEqual([
      { name: "RPG MCP Phase Session Selection", path: "deep-agent/phase-session-selection" },
    ]);
  });

  it("does not match mismatched quote pairs", () => {
    const source = `"RPG MCP Broken': resolve(__dirname, "./raw/frame/gm.md'),`;
    expect(extractFileMapEntries(source)).toEqual([]);
  });

  it("finds every FILE_MAP entry in the real langfuse-executor.ts", () => {
    // The regression this file exists for: the extractor once only matched
    // single quotes while the executor used double quotes, so codegen found
    // zero prompts and emitted an empty enum.
    const executorSource = readFileSync(resolve(__dirname, "../langfuse-executor.ts"), "utf-8");
    const names = extractFileMapEntries(executorSource).map((entry) => entry.name);
    expect(names).toEqual(getAvailablePrompts());
  });
});
