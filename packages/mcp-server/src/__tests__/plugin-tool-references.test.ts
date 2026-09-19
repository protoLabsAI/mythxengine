/**
 * Plugin docs match the tool registry (#797)
 *
 * The bundled world-builder plugin (also exported to the public
 * mythx-mcp repo) teaches agents how to call the tools. An agent that
 * follows a skill calls exactly what the skill shows, so every tool it
 * names must exist, and every example call must use argument names the
 * tool accepts and include the ones it requires.
 */

import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { MCPToolEntry } from "@mythxengine/types";

// The state managers open the SQLite database at import time, so the
// data dir must point somewhere disposable before the tools index loads.
process.env.RPG_MCP_DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-plugin-refs-test-"));

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
// plugins/world-builder here; world-builder/ at the root of the public
// mythx-mcp export (scripts/export-public.sh relocates plugin contents).
const PLUGIN_DIR =
  [join(REPO_ROOT, "plugins/world-builder"), join(REPO_ROOT, "world-builder")].find((dir) =>
    existsSync(dir)
  ) ?? join(REPO_ROOT, "plugins/world-builder");

interface JsonSchema {
  properties?: Record<string, unknown>;
  required?: string[];
}

interface ToolCall {
  file: string;
  line: number;
  tool: string;
  /**
   * Top-level argument keys, or null when the argument is not an object
   * literal. Empty parentheses (`attack()`) are a mention of the tool in
   * prose, not an example call, and are not collected.
   */
  keys: string[] | null;
  /** The call elides arguments with `...`, so missing required ones are expected. */
  elided: boolean;
}

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return name.endsWith(".md") ? [path] : [];
  });
}

/** Index just past the bracket that closes the one at `open`, skipping strings. */
function matchingClose(text: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("({[".includes(c)) depth++;
    else if (")}]".includes(c) && --depth === 0) return i + 1;
  }
  return -1;
}

/** Top-level keys of an object literal's source, `{ a: 1, b, ...c }` → ["a", "b"]. */
function objectKeys(source: string): string[] {
  const keys: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let entryStart = 1;
  const takeEntry = (end: number) => {
    const entry = source.slice(entryStart, end).trim();
    const key = /^["']?([A-Za-z_$][\w$]*)["']?\s*(?::|$)/.exec(entry);
    if (key) keys.push(key[1]);
  };
  for (let i = 1; i < source.length - 1; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("({[".includes(c)) depth++;
    else if (")}]".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      takeEntry(i);
      entryStart = i + 1;
    }
  }
  takeEntry(source.length - 1);
  return keys;
}

function toolCalls(file: string, text: string, toolNames: Set<string>): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const match of text.matchAll(/\b([a-z][a-z0-9_]*)\(/g)) {
    const prefixed = match[1].startsWith("mcp__rpg__");
    const tool = prefixed ? match[1].slice("mcp__rpg__".length) : match[1];
    if (!prefixed && !toolNames.has(tool)) continue;
    const open = match.index + match[0].length - 1;
    const close = matchingClose(text, open);
    if (close < 0) continue;
    const args = text.slice(open + 1, close - 1).trim();
    if (args === "") continue;
    const line = text.slice(0, match.index).split("\n").length;
    const isObject = args.startsWith("{") && args.endsWith("}");
    calls.push({
      file,
      line,
      tool,
      keys: isObject ? objectKeys(args) : null,
      elided: /\.\.\.(?![A-Za-z_$])/.test(args),
    });
  }
  return calls;
}

let tools: Map<string, MCPToolEntry>;
let docs: Array<{ file: string; text: string }>;

beforeAll(async () => {
  const { allTools } = await import("../tools/index.js");
  tools = new Map(allTools.map((t) => [t.name, t]));
  docs = markdownFiles(PLUGIN_DIR).map((path) => ({
    file: relative(REPO_ROOT, path),
    text: readFileSync(path, "utf-8"),
  }));
});

describe("world-builder plugin tool references", () => {
  it("finds the plugin docs", () => {
    expect(docs.length).toBeGreaterThan(5);
  });

  it("names only registered tools", () => {
    const unknown = docs.flatMap(({ file, text }) =>
      [...text.matchAll(/mcp__rpg__([a-z0-9_]+)/g)]
        .filter((m) => !tools.has(m[1]))
        .map((m) => `${file}:${text.slice(0, m.index).split("\n").length} ${m[1]}`)
    );
    expect(unknown, `\n${unknown.join("\n")}\n`).toEqual([]);
  });

  it("allows every tool a skill uses in that skill's allowed-tools", () => {
    const problems: string[] = [];
    for (const { file, text } of docs) {
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text);
      if (!frontmatter || !/^allowed-tools:/m.test(frontmatter[1])) continue;
      const names = (source: string) =>
        new Set([...source.matchAll(/mcp__rpg__([a-z0-9_]+)/g)].map((m) => m[1]));
      const allowed = names(frontmatter[1]);
      const used = names(text.slice(frontmatter[0].length));
      for (const tool of used) {
        if (!allowed.has(tool)) problems.push(`${file} uses ${tool} but does not allow it`);
      }
    }
    expect(problems, `\n${problems.join("\n")}\n`).toEqual([]);
  });

  it("shows every tool call with arguments the tool accepts", () => {
    const names = new Set(tools.keys());
    const problems: string[] = [];
    for (const { file, text } of docs) {
      for (const call of toolCalls(file, text, names)) {
        const entry = tools.get(call.tool);
        if (!entry) continue; // reported by the previous test
        const where = `${call.file}:${call.line} ${call.tool}`;
        if (call.keys === null) {
          problems.push(`${where}: pass the arguments as an object`);
          continue;
        }
        const schema = entry.inputSchema as JsonSchema;
        const accepted = new Set(Object.keys(schema.properties ?? {}));
        for (const key of call.keys) {
          if (!accepted.has(key)) problems.push(`${where}: unknown argument "${key}"`);
        }
        if (!call.elided) {
          for (const key of schema.required ?? []) {
            if (!call.keys.includes(key)) problems.push(`${where}: missing required "${key}"`);
          }
        }
      }
    }
    expect(problems, `\n${problems.join("\n")}\n`).toEqual([]);
  });
});
