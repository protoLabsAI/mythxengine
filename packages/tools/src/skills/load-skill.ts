/**
 * Load Skill Tool (Shared)
 *
 * The agent calls this when it needs domain-specific guidance that
 * isn't pre-loaded in the system prompt. Skill bodies stay out of
 * the always-loaded pinned slab; the agent reads the skills index
 * (name + one-line description, advertised in the system prompt)
 * and pulls a skill body on demand.
 *
 * Returns the skill markdown verbatim so the model can read it as
 * additional instructions for the current turn.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { getSkill, listSkills } from "@mythxengine/prompts";

// Pull the available-skill list at module load so the schema's
// description includes the canonical names. The list is stable
// per-process (skills are read off disk once and cached); if a new
// skill is added the server restart picks it up.
function describeAvailableSkills(): string {
  try {
    return listSkills()
      .map((s) => `- \`${s.name}\` — ${s.description}`)
      .join("\n");
  } catch {
    // Loader threw — fall back to a generic description so the tool
    // still registers. The handler will surface the real error.
    return "(skill list unavailable at registration time)";
  }
}

export const LoadSkillInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Skill name is required")
    // Skills live at packages/prompts/src/skills/<name>.md; the loader
    // enforces basename === frontmatter.name. Constraining the schema
    // to kebab-case rejects bad calls (whitespace, ../traversal,
    // mixed-case filenames) before the loader even runs.
    .regex(
      /^[a-z0-9][a-z0-9-]*$/,
      "Skill name must be kebab-case (lowercase letters, digits, hyphens)"
    )
    .describe(
      "The skill name to load (the identifier from the skills index). Returns the full skill body as markdown for you to apply on this turn."
    ),
});

export type LoadSkillInput = z.infer<typeof LoadSkillInputSchema>;

export interface LoadSkillResult {
  status: "ok";
  name: string;
  body: string;
}

export const loadSkillTool = defineSharedTool({
  name: "load_skill",
  description: `Load on-demand skill guidance into your context. Use when the current situation matches a skill's purpose (e.g. about to generate images, entering combat). The skill body is markdown — read it and apply it on this turn. Skill names come from the "Available skills" section of your system prompt.\n\nAvailable skills:\n${describeAvailableSkills()}`,
  inputSchema: LoadSkillInputSchema,
  emits: [],
  handler: async (input): Promise<LoadSkillResult> => {
    const skill = getSkill(input.name);
    return {
      status: "ok",
      name: skill.name,
      body: skill.body,
    };
  },
});
