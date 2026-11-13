/**
 * GM-facing text / tool-set agreement (#907 L2, #929).
 *
 * Every tool a GM-facing text names must be callable in at least one
 * gameplay phase. A name in the prose that no phase offers is dead text at
 * best and a NoSuchTool error at worst: the GM is told to call something it
 * cannot. Review kept catching these one at a time, so this scans every
 * source the GM reads and holds each name to the real sets:
 *
 * - the frame GM prompt (`packages/prompts/src/raw/frame/gm.md`);
 * - the pinned and state prompt sections: the string literals in
 *   `system-prompt-pinned.ts` / `system-prompt-state.ts`, plus every prompt
 *   file the pinned slab adds conditionally in gameplay (tone guidance by
 *   world tone, auto-mode rules when `playMode === "auto"`);
 * - every runtime skill (`packages/prompts/src/skills/*.md`), reachable
 *   through `load_skill`;
 * - every prose string literal in the `packages/tools/src` files a gameplay
 *   tool runs (tool descriptions, result hints and error messages the model
 *   reads back, such as the stress-overflow note in
 *   `custom-tests/apply-effects.ts`).
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { allSharedTools } from "@mythxengine/tools";
import { getActiveToolNames, type GamePhase } from "../active-tools";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const PACKAGES = join(REPO, "packages");
const GAMEPLAY: GamePhase[] = ["exploration", "combat", "dialogue"];

const TOOL_UNIVERSE = allSharedTools.map((tool) => tool.name);
const PLAYABLE = new Set(GAMEPLAY.flatMap((phase) => getActiveToolNames(phase)));

/**
 * Names a GM-facing text may mention although no gameplay phase offers them.
 * Each entry says why the mention is not an instruction to call the tool.
 * Keep this short: a new entry needs the same justification.
 */
const NOT_AN_INSTRUCTION: Record<string, string> = {
  load_session: 'gm.md / system-prompt-state.ts: "do NOT call" (the session is preloaded)',
  load_world_summary: 'system-prompt-state.ts: "do NOT call" (the world is preloaded)',
  create_character: 'gm.md: "no create_character calls" (enemies go inline in start_combat)',
  upgrade_inventory:
    'modify-gold.ts / use-item.ts narrative-mode error, and attack.ts\' no-weapon error: "If upgrade_inventory is available, call it first; otherwise narrate the change" — MCP-only recovery path (MCP clients see the full registry; the frame GM, which never offers it, is told to narrate / resolve another way instead)',
  start_situation_clock:
    'clocks/tick-clock.ts no-active-clocks gate reason: "If start_situation_clock is available, start one ...; otherwise carry the pressure in narration" — MCP-only recovery path (long-tail, not in any gameplay phase; the frame GM is given the narration fallback)',
  resume_clock:
    'clocks/tick-clock.ts paused-clock gate reason: "If resume_clock is available, resume it ...; otherwise carry the pressure in narration" — MCP-only recovery path (not in any gameplay phase; the frame GM is given the narration fallback)',
  add_item:
    'combat/attack.ts no-weapon error names the inventory tools (upgrade_inventory, then add_item and equip_item) — MCP-only recovery path (dropped from the gameplay hot set; the frame GM is told to resolve the blow with roll_test and damage_character instead)',
  equip_item:
    'combat/attack.ts no-weapon error names the inventory tools (upgrade_inventory, then add_item and equip_item) — MCP-only recovery path (dropped from the gameplay hot set; the frame GM is told to resolve the blow with roll_test and damage_character instead)',
  roll_custom_test:
    'dice/roll-test.ts difficulty description: "For a test the world pack defines ..., use roll_custom_test with its testId if available" — MCP-only path for world-pack-defined tests (not in any gameplay phase; both transports are told to pick the nearest difficulty level and tune it with modifiers for an in-between DC)',
};

/**
 * Whether the gameplay GM can read a tool source file's strings: it defines
 * a tool some gameplay phase offers, or it defines no tool at all (a helper a
 * tool calls, like `custom-tests/apply-effects.ts`, whose notes ride back in
 * that tool's result). A file that only defines unoffered tools (world-gen,
 * image generation, the dropped long tail) never reaches the gameplay model.
 */
function gameplayReachable(source: string): boolean {
  const defined = [...source.matchAll(/\bname:\s*"([a-z_]+)"/g)]
    .map((match) => match[1])
    .filter((name) => TOOL_UNIVERSE.includes(name));
  return defined.length === 0 || defined.some((name) => PLAYABLE.has(name));
}

/** Underscore names are unambiguous; plain words (`attack`) only count backticked. */
function namedTools(text: string): string[] {
  const found = new Set<string>();
  for (const name of TOOL_UNIVERSE) {
    const pattern = name.includes("_") ? new RegExp(`\\b${name}\\b`) : new RegExp(`\`${name}\``);
    if (pattern.test(text)) found.add(name);
  }
  return [...found];
}

/** Prose string literals (anything with whitespace) in one TypeScript file. */
function proseLiterals(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf-8"), ts.ScriptTarget.Latest);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (/\s/.test(node.text)) out.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === "__tests__" ? [] : sourceFiles(path);
    return entry.endsWith(".ts") && !entry.endsWith(".test.ts") ? [path] : [];
  });
}

/** Every GM-facing text, keyed by its repo-relative path. */
function gmFacingTexts(): Record<string, string> {
  const texts: Record<string, string> = {};
  const add = (path: string, text: string): void => {
    const key = relative(REPO, path);
    texts[key] = texts[key] ? `${texts[key]}\n${text}` : text;
  };

  const prompts = join(PACKAGES, "prompts/src");
  add(join(prompts, "raw/frame/gm.md"), readFileSync(join(prompts, "raw/frame/gm.md"), "utf-8"));
  // Prompt files the pinned slab adds conditionally during gameplay: tone
  // guidance (by world tone) and auto-mode rules (by playMode === "auto").
  for (const conditional of ["raw/deep-agent/tone-guidance.md", "raw/deep-agent/auto-mode.md"]) {
    const path = join(prompts, conditional);
    add(path, readFileSync(path, "utf-8"));
  }
  for (const skill of readdirSync(join(prompts, "skills"))) {
    if (!skill.endsWith(".md")) continue;
    const path = join(prompts, "skills", skill);
    add(path, readFileSync(path, "utf-8"));
  }

  for (const slab of ["system-prompt-pinned.ts", "system-prompt-state.ts"]) {
    const path = join(PACKAGES, "agents/src", slab);
    for (const literal of proseLiterals(path)) add(path, literal);
  }

  const toolsSrc = join(PACKAGES, "tools/src");
  for (const path of sourceFiles(toolsSrc)) {
    if (!gameplayReachable(readFileSync(path, "utf-8"))) continue;
    for (const literal of proseLiterals(path)) add(path, literal);
  }
  return texts;
}

describe("GM-facing text names only tools a gameplay phase offers (#929)", () => {
  const texts = gmFacingTexts();

  it("scans every source it is meant to (guards against a silently-empty scan)", () => {
    const paths = Object.keys(texts);
    expect(paths).toEqual(
      expect.arrayContaining([
        "packages/prompts/src/raw/frame/gm.md",
        "packages/prompts/src/raw/deep-agent/auto-mode.md",
        "packages/prompts/src/raw/deep-agent/tone-guidance.md",
        "packages/prompts/src/skills/engine-flows.md",
        "packages/prompts/src/skills/combat-runner.md",
        "packages/agents/src/system-prompt-state.ts",
        "packages/agents/src/system-prompt-pinned.ts",
        "packages/tools/src/custom-tests/apply-effects.ts",
      ])
    );
    // The stress-overflow result hint is the canonical tool-returned mention.
    expect(namedTools(texts["packages/tools/src/custom-tests/apply-effects.ts"])).toContain(
      "adjust_stress"
    );
    expect(namedTools(texts["packages/prompts/src/raw/frame/gm.md"])).toEqual(
      expect.arrayContaining(["roll_test", "attack", "end_combat"])
    );
  });

  it("finds no tool named in GM-facing text outside every gameplay phase", () => {
    const offenders: string[] = [];
    for (const [path, text] of Object.entries(texts)) {
      for (const name of namedTools(text)) {
        if (!PLAYABLE.has(name) && !(name in NOT_AN_INSTRUCTION)) {
          offenders.push(`${path}: ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the allowlist honest: each entry is still mentioned and still unoffered", () => {
    const all = Object.values(texts).join("\n");
    for (const name of Object.keys(NOT_AN_INSTRUCTION)) {
      expect(namedTools(all)).toContain(name);
      expect(PLAYABLE.has(name)).toBe(false);
    }
  });
});
