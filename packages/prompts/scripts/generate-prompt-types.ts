#!/usr/bin/env tsx
/**
 * Generate TypeScript types from Langfuse prompts
 *
 * This script:
 * 1. Fetches all prompts with 'rpg-mcp' tag from Langfuse
 * 2. Generates TypeScript enum of prompt names
 * 3. Creates union type for type-safe access
 * 4. Falls back gracefully if Langfuse unavailable
 *
 * Run with: pnpm run codegen
 */

import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const OUTPUT_FILE = resolve(__dirname, '../src/generated/prompt-names.ts');

// Default prompts when Langfuse is unavailable
const DEFAULT_PROMPTS = [
  {
    name: 'RPG MCP World Creator System',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'world-creator'],
  },
  {
    name: 'RPG MCP Seed Review',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'world-creator'],
  },
  {
    name: 'RPG MCP Game Master System',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'game-master'],
  },
  {
    name: 'RPG MCP Action Resolution',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'game-master'],
  },
  {
    name: 'RPG MCP Combat Narration',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'game-master'],
  },
  {
    name: 'RPG MCP Tone Guide',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'shared'],
  },
  // Deep Agent prompts
  {
    name: 'RPG MCP Deep Agent System',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent'],
  },
  {
    name: 'RPG MCP Combat Resolver',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'combat'],
  },
  {
    name: 'RPG MCP World Generator',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'world-gen'],
  },
  {
    name: 'RPG MCP AI Player',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'ai-player'],
  },
  // Deep Agent subagent prompts
  {
    name: 'RPG MCP GM Researcher',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'subagent'],
  },
  {
    name: 'RPG MCP Player Researcher',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'subagent'],
  },
  {
    name: 'RPG MCP Deep Roleplay',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'subagent', 'roleplay'],
  },
  // Phase-specific prompts
  {
    name: 'RPG MCP Phase Session Selection',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'phase'],
  },
  {
    name: 'RPG MCP Phase World Creation',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'phase'],
  },
  {
    name: 'RPG MCP Phase Character Creation',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'phase'],
  },
  {
    name: 'RPG MCP Phase Gameplay',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'phase'],
  },
  {
    name: 'RPG MCP Tone Guidance',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'tone'],
  },
  // World generation subagent prompts
  {
    name: 'RPG MCP Content Generator',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'world-gen', 'subagent'],
  },
  {
    name: 'RPG MCP World Gen Coordinator',
    version: 1,
    type: 'text',
    labels: ['production'],
    tags: ['rpg-mcp', 'deep-agent', 'world-gen', 'coordinator'],
  },
];

/**
 * Convert prompt name to valid TypeScript enum key
 * "RPG MCP World Creator System" -> "WorldCreatorSystem"
 */
function toEnumKey(name: string): string {
  return name
    .replace(/^RPG MCP\s+/i, '') // Remove prefix
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

interface PromptInfo {
  name: string;
  version: number;
  type: string;
  labels: string[];
  tags: string[];
}

async function fetchPromptsFromLangfuse(): Promise<PromptInfo[] | null> {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  const baseUrl = process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com';

  if (!publicKey || !secretKey) {
    console.warn('⚠️  Langfuse credentials not found, using default prompt list');
    return null;
  }

  try {
    // Use Langfuse API to list prompts
    const { Langfuse } = await import('@langfuse/langfuse');
    const client = new Langfuse({
      publicKey,
      secretKey,
      baseUrl,
    });

    // Fetch prompts - filter by prefix
    // Note: Langfuse SDK doesn't have listPrompts, use API directly
    const auth = Buffer.from(`${publicKey}:${secretKey}`).toString('base64');
    const response = await fetch(`${baseUrl}/api/public/v2/prompts`, {
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Langfuse API error: ${response.status}`);
    }

    const data = (await response.json()) as { data: PromptInfo[] };
    const prompts = data.data || [];

    // Filter to only RPG MCP prompts
    const rpgMcpPrompts = prompts.filter(
      (p: PromptInfo) =>
        p.name.startsWith('RPG MCP') || (p.tags && p.tags.includes('rpg-mcp'))
    );

    if (rpgMcpPrompts.length === 0) {
      console.warn('⚠️  No RPG MCP prompts found in Langfuse, using defaults');
      return null;
    }

    return rpgMcpPrompts;
  } catch (error) {
    console.warn(`⚠️  Failed to fetch from Langfuse: ${error}`);
    return null;
  }
}

function generateCode(prompts: PromptInfo[]): string {
  // Check for enum key collisions
  const enumKeys = new Map<string, string>();
  for (const prompt of prompts) {
    const key = toEnumKey(prompt.name);
    if (enumKeys.has(key)) {
      console.warn(
        `⚠️  Enum key collision: "${key}" for "${prompt.name}" and "${enumKeys.get(key)}"`
      );
    }
    enumKeys.set(key, prompt.name);
  }

  // Generate enum entries
  const enumEntries = prompts
    .map((p) => `  ${toEnumKey(p.name)} = '${p.name}',`)
    .join('\n');

  // Generate union type
  const unionType = prompts.map((p) => `  | '${p.name}'`).join('\n');

  // Generate metadata
  const metadataEntries = prompts
    .map(
      (p) => `  '${p.name}': {
    version: ${p.version},
    type: '${p.type}',
    labels: ${JSON.stringify(p.labels || [])},
    tags: ${JSON.stringify(p.tags || [])},
  },`
    )
    .join('\n');

  return `/**
 * Auto-generated prompt names from Langfuse
 * Generated by scripts/generate-prompt-types.ts
 *
 * DO NOT EDIT MANUALLY - this file is overwritten during build
 */

/**
 * Enum of all available prompt names
 * Use these values when calling executeTrackedPrompt
 */
export enum PromptName {
${enumEntries}
}

/**
 * Union type of all valid prompt name strings
 */
export type PromptNameType =
${unionType};

/**
 * Metadata for each prompt
 */
export interface PromptInfo {
  version: number;
  type: string;
  labels: string[];
  tags: string[];
}

/**
 * Prompt metadata lookup
 * Will be populated by codegen when Langfuse prompts exist
 */
export const PROMPT_METADATA: Record<PromptNameType, PromptInfo> = {
${metadataEntries}
};
`;
}

async function main() {
  console.log('🔄 Generating prompt types...');

  // Try to fetch from Langfuse
  const prompts = (await fetchPromptsFromLangfuse()) || DEFAULT_PROMPTS;

  console.log(`📝 Found ${prompts.length} prompts`);
  for (const p of prompts) {
    console.log(`   - ${p.name}`);
  }

  // Generate TypeScript code
  const code = generateCode(prompts);

  // Write to file
  writeFileSync(OUTPUT_FILE, code, 'utf-8');

  console.log(`✅ Generated ${OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error('❌ Code generation failed:', error);
  process.exit(1);
});
