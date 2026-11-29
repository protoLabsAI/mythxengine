import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getRawPrompt } from "../langfuse-executor.js";
import { PromptName } from "../generated/prompt-names.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GM_MD_PATH = resolve(__dirname, "../raw/frame/gm.md");

// Chat-era orchestration doctrine that must never leak back into the
// frame prompt (#863 §3.5 / §10.5 — the frame GM narrates directly;
// there is no subagent dispatch, persona split, or card tool surface).
const BANNED_DOCTRINE = [
  "dispatch_subagent",
  "You emit tool calls only",
  "What do you do?",
  "showDialogue",
  "requestCombatAction",
];

// The pinned-slab budget for the frame GM prompt. The chat-era slab it
// replaces was ~24.6KB (system.md + phase-gameplay.md). Raised from 8KB
// to 9KB for the default-no-roll rules (#1245 playtest).
const MAX_BYTES = 9216;

describe("Frame GM prompt", () => {
  it("loads via getRawPrompt and matches raw/frame/gm.md exactly", async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    expect(prompt.length).toBeGreaterThan(0);
    expect(prompt).toBe(readFileSync(GM_MD_PATH, "utf-8"));
  });

  it(`is under ${MAX_BYTES} bytes`, async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    expect(Buffer.byteLength(prompt, "utf-8")).toBeLessThan(MAX_BYTES);
  });

  it("contains none of the banned chat-era doctrine strings", async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    for (const banned of BANNED_DOCTRINE) {
      expect(prompt).not.toContain(banned);
    }
  });

  it("keeps the direct-narration contract and the surviving rulings", async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    // One beat of second-person, present-tense prose, written directly.
    expect(prompt).toContain("2–5 sentences of second-person, present-tense prose");
    // Rulings carried over from the chat-era slab.
    expect(prompt).toContain("critical_success");
    expect(prompt).toContain("Controlled");
    expect(prompt).toContain("Stress mechanics");
    // `flashback` is in every gameplay hot set; the stress-mechanics
    // paragraph must spell out its cost alongside push / resist (#929 follow-up).
    expect(prompt).toContain("`flashback` spends the world's flashback cost");
    // Template variables compiled by buildPinnedSlab.
    expect(prompt).toContain("{{SESSION_ID}}");
    expect(prompt).toContain("{{WORLD_PACK_ID}}");
  });

  it("frames rolls as the exception: no roll unless failure has a consequence (#1245)", async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    // Not rolling is the default; the three-part test gates every roll.
    expect(prompt).toContain("Not rolling is the default.");
    expect(prompt).toContain("The outcome is genuinely uncertain.");
    expect(prompt).toContain("Something opposes or threatens the PC.");
    expect(prompt).toContain("Failure would change the situation");
    expect(prompt).toContain("If you can't name what failure costs, don't roll.");
    // The explicit no-roll list.
    expect(prompt).toContain("**No roll for:**");
    expect(prompt).toContain("moving through a space with no hazard");
    expect(prompt).toContain("talking to an ally or companion");
    expect(prompt).toContain("using comms");
    expect(prompt).toContain("recalling what the character knows");
    // One roll per action; no retry in the same turn.
    expect(prompt).toContain("At most one roll per player action outside combat.");
    expect(prompt).toContain("Never roll again to retry the same action in the same turn.");
    // Ability from the world's list; no cycling after a denied roll_test.
    expect(prompt).toContain("Pick the test's ability from the world's ability list");
    expect(prompt).toContain(
      "If `roll_test` is denied, do not try other abilities: resolve the action in the fiction without a roll."
    );
    expect(prompt).toContain("A turn with no roll is a normal turn.");
  });

  it("states the no-roll rules inside <resolution>, before position/effect framing", async () => {
    const prompt = await getRawPrompt(PromptName.FrameGm);
    const resolution = prompt.slice(
      prompt.indexOf("<resolution>"),
      prompt.indexOf("</resolution>")
    );
    const defaultRule = resolution.indexOf("Not rolling is the default.");
    expect(defaultRule).toBeGreaterThan(-1);
    expect(defaultRule).toBeLessThan(
      resolution.indexOf("**Set position + effect before rolling**")
    );
  });
});
