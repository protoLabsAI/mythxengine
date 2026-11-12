/**
 * Plugin docs match the tool registry (#797)
 *
 * The bundled world-builder plugin (also exported to the public
 * mythx-mcp repo) teaches agents how to call the tools. An agent that
 * follows a skill calls exactly what the skill shows, so every tool it
 * names must exist, and every example call must use argument names the
 * tool accepts and include the ones it requires.
 *
 * Scanned: every markdown file in the plugin, plus everything under
 * `hooks/` (a SessionStart hook's output lands in the agent's context
 * just like a skill does).
 *
 * Rules:
 * - Names only registered tools. A tool name is either prefixed
 *   (`mcp__rpg__x`, or `mcp__plugin_rpg_rpg__x` as a marketplace install
 *   names it) or unprefixed. An unprefixed snake_case name is taken to be
 *   a tool name when it is called (`load_thing(`) or when its first word
 *   is the first word of some registered tool (`get_`, `load_`,
 *   `update_`, ...). Method calls (`x.run(`), paths and kebab-case are
 *   not names, and neither are GM move ids (`use_their_flaw`), which
 *   share verbs with tools.
 * - Example calls pass an object whose keys the tool accepts, including
 *   every key it requires. `//` comments inside the example are ignored.
 *   A top-level `...` entry (`{ sessionId, ... }`) elides arguments and
 *   skips the required-key check; a `...` nested inside a value doesn't.
 *   Empty parentheses (`attack()`) are a mention in prose, not a call.
 * - A skill or agent with `allowed-tools` allows every tool it uses: every
 *   prefixed name in its body, every registered tool it calls unprefixed
 *   (`get_time(`), and every registered snake_case tool named inside a
 *   fenced code block (example code is what the agent copies). Prose may
 *   still mention tools the skill doesn't use ("don't call
 *   `start_combat` here").
 * - Every MCP tool in `allowed-tools` is listed under both prefixes,
 *   `mcp__rpg__x` and `mcp__plugin_rpg_rpg__x`, so the skill works whether
 *   the server is configured directly or installed with the plugin (#814).
 *
 * Every failure lists each problem as `file:line tool: problem`.
 */

import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { GM_MOVE_DESCRIPTIONS, type MCPToolEntry } from "@mythxengine/types";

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

/** `mcp__rpg__x` and the marketplace form `mcp__plugin_rpg_rpg__x`. */
const PREFIXED = /mcp__(?:plugin_rpg_)?rpg__([a-z0-9_]+)/g;
const ANY_MCP_NAME = /(?<![\w$])mcp__[a-z0-9_]+/g;
/** A recognised prefix, with a tool name or bare (a hook matcher for every tool). */
const RECOGNISED_MCP_NAME = /^mcp__(?:plugin_rpg_)?rpg__[a-z0-9_]*$/;

/**
 * MCP-style names whose prefix is neither recognised form. PREFIXED can't
 * see them (a typo like `mcp__rpg_rpg__x` simply doesn't match), so an
 * allowlist entry with one would silently allow nothing.
 */
function unrecognisedPrefixes(text: string): Array<{ name: string; index: number }> {
  return [...text.matchAll(ANY_MCP_NAME)]
    .filter((m) => !RECOGNISED_MCP_NAME.test(m[0]))
    .map((m) => ({ name: m[0], index: m.index }));
}
/**
 * Allowlist entries missing their other-prefix twin. The same tool is
 * `mcp__rpg__x` when the server is configured directly as `rpg`, and
 * `mcp__plugin_rpg_rpg__x` when the plugin is installed from the
 * marketplace; an allowlist naming only one form lets a skill call
 * nothing under the other (#814). `line` is 1-based within `frontmatter`.
 */
function unpairedAllowlistEntries(
  frontmatter: string
): Array<{ line: number; entry: string; missing: string }> {
  const direct = new Set<string>();
  const plugin = new Set<string>();
  const entries: Array<{ line: number; entry: string; tool: string; isPlugin: boolean }> = [];
  frontmatter.split("\n").forEach((text, i) => {
    const m = /^\s*-\s*mcp__(plugin_rpg_)?rpg__([a-z0-9_]+)\s*$/.exec(text);
    if (!m) return;
    const isPlugin = Boolean(m[1]);
    (isPlugin ? plugin : direct).add(m[2]);
    entries.push({ line: i + 1, entry: text.trim().slice(1).trim(), tool: m[2], isPlugin });
  });
  return entries
    .filter(({ tool, isPlugin }) => !(isPlugin ? direct : plugin).has(tool))
    .map(({ line, entry, tool, isPlugin }) => ({
      line,
      entry,
      missing: isPlugin ? `mcp__rpg__${tool}` : `mcp__plugin_rpg_rpg__${tool}`,
    }));
}

/** An unprefixed snake_case identifier, and whether it is called. */
const UNPREFIXED = /(?<![\w$./-])([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?![\w$])(\()?/g;
/** A call to a prefixed or unprefixed name, not a method call. */
const CALL = /(?<![\w$.])(mcp__(?:plugin_rpg_)?rpg__)?([a-z][a-z0-9_]*)\(/g;
const FENCED_BLOCK = /^```[^\n]*\n[\s\S]*?^```/gm;

interface JsonSchema {
  properties?: Record<string, unknown>;
  required?: string[];
}

interface ToolCall {
  line: number;
  tool: string;
  /**
   * Top-level argument keys, or null when the argument is not an object
   * literal. Empty parentheses (`attack()`) are a mention of the tool in
   * prose, not an example call, and are not collected.
   */
  keys: string[] | null;
  /** A top-level `...` elides arguments, so missing required ones are expected. */
  elided: boolean;
  /**
   * String-literal values given for a key (`outcome: "victory" | "fled"`
   * gives both), to check against the property's enum.
   */
  literals: Record<string, string[]>;
}

function pluginFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pluginFiles(path);
    const inHooks = relative(PLUGIN_DIR, path).split(sep)[0] === "hooks";
    return name.endsWith(".md") || inHooks ? [path] : [];
  });
}

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

/**
 * Walks `source` from `start`, tracking string literals and skipping `//`
 * line comments outside them. Calls `visit` with each code character's
 * index; returning true stops the walk. Returns the index it stopped at.
 */
function walkCode(source: string, start: number, visit: (i: number) => boolean): number {
  let quote: string | null = null;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === "/" && source[i + 1] === "/") {
      const eol = source.indexOf("\n", i);
      if (eol < 0) break;
      i = eol - 1;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (visit(i)) return i;
  }
  return -1;
}

/** Index just past the bracket that closes the one at `open`. */
function matchingClose(text: string, open: number): number {
  let depth = 0;
  const at = walkCode(text, open, (i) => {
    const c = text[i];
    if ("({[".includes(c)) depth++;
    else if (")}]".includes(c) && --depth === 0) return true;
    return false;
  });
  return at < 0 ? -1 : at + 1;
}

/** The source with its `//` line comments removed; newlines are kept. */
function stripLineComments(source: string): string {
  let out = "";
  let from = 0;
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === "/" && source[i + 1] === "/") {
      out += source.slice(from, i);
      const eol = source.indexOf("\n", i);
      from = eol < 0 ? source.length : eol;
      i = from - 1;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
  }
  return out + source.slice(from);
}

/**
 * Top-level entries of an object literal's source (comments already
 * stripped): `{ a: 1, b, ...c }` → keys ["a", "b"], elided.
 */
function objectKeys(source: string): {
  keys: string[];
  elided: boolean;
  literals: Record<string, string[]>;
} {
  const keys: string[] = [];
  const literals: Record<string, string[]> = {};
  let elided = false;
  let depth = 0;
  let entryStart = 1;
  const takeEntry = (end: number) => {
    const entry = source.slice(entryStart, end).trim();
    if (entry.startsWith("...")) {
      elided = true;
      return;
    }
    const key = /^["']?([A-Za-z_$][\w$]*)["']?\s*(?::|$)/.exec(entry);
    if (!key) return;
    keys.push(key[1]);
    const value = entry.slice(key[0].length).trim();
    if (/^"[^"]*"(\s*\|\s*"[^"]*")*$/.test(value)) {
      literals[key[1]] = [...value.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    }
  };
  walkCode(source.slice(0, -1), 1, (i) => {
    const c = source[i];
    if ("({[".includes(c)) depth++;
    else if (")}]".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      takeEntry(i);
      entryStart = i + 1;
    }
    return false;
  });
  takeEntry(source.length - 1);
  return { keys, elided, literals };
}

function toolCalls(text: string, toolNames: Set<string>): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const match of text.matchAll(CALL)) {
    const [, prefix, tool] = match;
    if (!prefix && !toolNames.has(tool)) continue;
    const open = match.index + match[0].length - 1;
    const close = matchingClose(text, open);
    if (close < 0) continue;
    const args = stripLineComments(text.slice(open + 1, close - 1)).trim();
    if (args === "") continue;
    const isObject = args.startsWith("{") && args.endsWith("}");
    const object = isObject ? objectKeys(args) : null;
    calls.push({
      line: lineAt(text, match.index),
      tool,
      keys: object?.keys ?? null,
      elided: object?.elided ?? false,
      literals: object?.literals ?? {},
    });
  }
  return calls;
}

let tools: Map<string, MCPToolEntry>;
let docs: Array<{ file: string; text: string }>;

beforeAll(async () => {
  const { allTools } = await import("../tools/index.js");
  tools = new Map(allTools.map((t) => [t.name, t]));
  docs = pluginFiles(PLUGIN_DIR).map((path) => ({
    file: relative(REPO_ROOT, path),
    text: readFileSync(path, "utf-8"),
  }));
});

describe("world-builder plugin tool references", () => {
  it("finds the plugin docs and hooks", () => {
    expect(docs.length).toBeGreaterThan(5);
    expect(docs.some(({ file }) => file.endsWith("session-context.sh"))).toBe(true);
  });

  it("names only registered tools", () => {
    const verbs = new Set(
      [...tools.keys()].filter((name) => name.includes("_")).map((name) => name.split("_")[0])
    );
    const notTools = new Set(Object.keys(GM_MOVE_DESCRIPTIONS));
    const unknown: string[] = [];
    for (const { file, text } of docs) {
      for (const m of text.matchAll(PREFIXED)) {
        if (!tools.has(m[1])) {
          unknown.push(`${file}:${lineAt(text, m.index)} ${m[1]}: not a registered tool`);
        }
      }
      for (const { name, index } of unrecognisedPrefixes(text)) {
        unknown.push(
          `${file}:${lineAt(text, index)} ${name}: unrecognised prefix (use mcp__rpg__ or mcp__plugin_rpg_rpg__)`
        );
      }
      for (const m of text.matchAll(UNPREFIXED)) {
        const [, name, called] = m;
        if (tools.has(name) || notTools.has(name)) continue;
        if (!called && !verbs.has(name.split("_")[0])) continue;
        unknown.push(`${file}:${lineAt(text, m.index)} ${name}: not a registered tool`);
      }
    }
    expect(unknown, `\n${unknown.join("\n")}\n`).toEqual([]);
  });

  it("allows every tool a skill uses in that skill's allowed-tools", () => {
    const problems: string[] = [];
    for (const { file, text } of docs) {
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text);
      if (!frontmatter || !/^allowed-tools:/m.test(frontmatter[1])) continue;
      const allowed = new Set([...frontmatter[1].matchAll(PREFIXED)].map((m) => m[1]));
      const bodyStart = frontmatter[0].length;
      const body = text.slice(bodyStart);
      const blocks = [...body.matchAll(FENCED_BLOCK)].map((m) => [m.index, m.index + m[0].length]);
      const inBlock = (i: number) => blocks.some(([from, to]) => i >= from && i < to);

      // tool → index in `body` of its first use
      const used = new Map<string, number>();
      const use = (tool: string, index: number) => {
        if (tools.has(tool) && !used.has(tool)) used.set(tool, index);
      };
      for (const m of body.matchAll(PREFIXED)) use(m[1], m.index);
      for (const m of body.matchAll(CALL)) if (!m[1]) use(m[2], m.index);
      for (const m of body.matchAll(UNPREFIXED)) if (inBlock(m.index)) use(m[1], m.index);

      for (const [tool, index] of used) {
        if (allowed.has(tool)) continue;
        const line = lineAt(text, bodyStart + index);
        problems.push(`${file}:${line} ${tool}: used but not in allowed-tools`);
      }
    }
    expect(problems, `\n${problems.join("\n")}\n`).toEqual([]);
  });

  it("allowlists every MCP tool under both install prefixes", () => {
    const problems: string[] = [];
    for (const { file, text } of docs) {
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text);
      if (!frontmatter || !/^allowed-tools:/m.test(frontmatter[1])) continue;
      problems.push(
        ...unpairedAllowlistEntries(frontmatter[1]).map(
          ({ line, entry, missing }) => `${file}:${line + 1} ${entry}: allowlist ${missing} too`
        )
      );
    }
    expect(problems, `\n${problems.join("\n")}\n`).toEqual([]);
  });

  it("shows every tool call with arguments the tool accepts", () => {
    const names = new Set(tools.keys());
    const problems: string[] = [];
    for (const { file, text } of docs) {
      for (const call of toolCalls(text, names)) {
        const entry = tools.get(call.tool);
        if (!entry) continue; // reported by "names only registered tools"
        const where = `${file}:${call.line} ${call.tool}`;
        if (call.keys === null) {
          problems.push(`${where}: pass the arguments as an object`);
          continue;
        }
        const schema = entry.inputSchema as JsonSchema;
        const accepted = new Set(Object.keys(schema.properties ?? {}));
        for (const key of call.keys) {
          if (!accepted.has(key)) problems.push(`${where}: unknown argument "${key}"`);
        }
        for (const [key, values] of Object.entries(call.literals)) {
          const allowed = (schema.properties?.[key] as { enum?: unknown[] } | undefined)?.enum;
          if (!allowed) continue;
          for (const value of values) {
            if (!allowed.includes(value)) {
              problems.push(
                `${where}: "${value}" is not a value of "${key}" (accepts ${allowed.join(", ")})`
              );
            }
          }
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

  describe("the extractor", () => {
    it("flags an MCP name with an unrecognised prefix", () => {
      const text =
        "mcp__rpg__roll_dice mcp__plugin_rpg_rpg__roll_dice mcp__plugin_rpg_rpg__ mcp__plugin_rpg__get_session(x) mcp__rpg_rpg__x mcp__mythx__y";
      expect(unrecognisedPrefixes(text).map((m) => m.name)).toEqual([
        "mcp__plugin_rpg__get_session",
        "mcp__rpg_rpg__x",
        "mcp__mythx__y",
      ]);
    });

    it("flags an allowlist entry without its other-prefix twin", () => {
      const frontmatter = [
        "allowed-tools:",
        "  - Task",
        "  - mcp__rpg__roll_dice",
        "  - mcp__plugin_rpg_rpg__roll_dice",
        "  - mcp__rpg__add_note",
        "  - mcp__plugin_rpg_rpg__get_time",
      ].join("\n");
      expect(unpairedAllowlistEntries(frontmatter)).toEqual([
        { line: 5, entry: "mcp__rpg__add_note", missing: "mcp__plugin_rpg_rpg__add_note" },
        { line: 6, entry: "mcp__plugin_rpg_rpg__get_time", missing: "mcp__rpg__get_time" },
      ]);
    });

    const names = new Set(["add_note", "start_combat"]);

    it("ignores // comments inside an example, including the keys after them", () => {
      const [call] = toolCalls(
        'add_note({\n  sessionId, // don\'t drop the next key\n  content: "x", // or this\n  tags: ["a"]\n})',
        names
      );
      expect(call.keys).toEqual(["sessionId", "content", "tags"]);
    });

    it("elides only on a top-level ...", () => {
      const [nested] = toolCalls("start_combat({ sessionId, enemies: [...pcIds] })", names);
      expect(nested.elided).toBe(false);
      const [top] = toolCalls("start_combat({ sessionId, ... })", names);
      expect(top).toMatchObject({ keys: ["sessionId"], elided: true });
    });

    it("collects string-literal values to check against enums", () => {
      const [call] = toolCalls(
        'end_combat({ sessionId, outcome: "victory" | "fled", note: someVar })',
        new Set(["end_combat"])
      );
      expect(call.literals).toEqual({ outcome: ["victory", "fled"] });
    });

    it("skips method calls and prose mentions", () => {
      expect(toolCalls("session.add_note({ x }) and add_note()", names)).toEqual([]);
    });
  });
});
