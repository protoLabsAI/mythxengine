/**
 * @mythxengine/prompts - Main Entry Point
 *
 * RPG MCP agent prompts with Langfuse integration and local markdown fallbacks
 */

// Re-export types
export * from "./types.js";

// Re-export Langfuse executor
export * from "./langfuse-executor.js";

// Re-export generated prompt types
export * from "./generated/prompt-names.js";

// Skills system — on-demand prompt fragments the agent loads at runtime.
// See ./skills.ts for the loader and packages/tools/src/skills/load-skill.ts
// for the agent-facing tool.
export {
  type Skill,
  type SkillFrontmatter,
  parseSkillFrontmatter,
  resetSkillsCache,
  listSkills,
  getSkill,
} from "./skills.js";
