#!/usr/bin/env tsx
/**
 * Generate TypeScript types from Langfuse prompts
 *
 * This script:
 * 1. Fetches all prompts with 'rpg-mcp' tag from Langfuse
 * 2. Generates TypeScript enum of prompt names
 * 3. Creates union type for type-safe access
 * 4. Falls back to FILE_MAP when Langfuse unavailable
 *
 * Run with: pnpm run codegen
 */

import { writeFileSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import 'dotenv/config';

import { extractFileMapEntries } from './extract-file-map.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const OUTPUT_FILE = resolve(__dirname, '../src/generated/prompt-names.ts');

/**
 * Auto-discover prompts from FILE_MAP in langfuse-executor.ts
 * This is the single source of truth for available prompts.
 */
function getPromptsFromFileMap(): Array<{
  name: string;
  version: number;
  type: string;
  labels: string[];
  tags: string[];
}> {
  // Read the langfuse-executor.ts source file
  const executorPath = resolve(__dirname, '../src/langfuse-executor.ts');
  const executorSource = readFileSync(executorPath, 'utf-8');

  // Extract FILE_MAP entries (quote-style-agnostic, multi-line tolerant —
  // see extract-file-map.ts and its tests)
  return extractFileMapEntries(executorSource).map(({ name, path }) => {
    // Infer tags from the file path
    const pathParts = path.split('/');
    const category = pathParts[0]; // e.g., "deep-agent", "game-master", "world-creator", "shared"
    const filename = pathParts[pathParts.length - 1]; // e.g., "system", "world-generator"

    const tags = ['rpg-mcp'];

    // Add category tag
    if (category === 'deep-agent') {
      tags.push('deep-agent');

      // Add subcategory tags based on filename
      if (filename.includes('combat')) tags.push('combat');
      if (filename.includes('world')) tags.push('world-gen');
      if (filename.includes('player')) tags.push('ai-player');
      if (filename.includes('phase')) tags.push('phase');
      if (filename.includes('subagent')) tags.push('subagent');
      if (filename.includes('roleplay')) tags.push('roleplay');
      if (filename.includes('tone')) tags.push('tone');
      if (filename.includes('stage')) tags.push('stage');
      if (filename.includes('assist')) tags.push('assist');
      if (filename.includes('pacing')) tags.push('pacing');
      if (filename.includes('image')) tags.push('image');
      if (filename.includes('interrupt')) tags.push('interrupt');
      if (filename.includes('engine')) tags.push('engine');
      if (filename.includes('coordinator')) tags.push('coordinator');
    } else {
      tags.push(category);
    }

    return {
      name,
      version: 1,
      type: 'text',
      labels: ['production'],
      tags,
    };
  });
}

// Default prompts when Langfuse is unavailable - auto-generated from FILE_MAP
const DEFAULT_PROMPTS = getPromptsFromFileMap();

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
    const _client = new Langfuse({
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

  // Format with the repo's prettier config before writing. The pre-commit
  // hook runs `prettier --write` over staged .ts files, so unformatted
  // codegen output would never survive a commit byte-identical — and
  // "codegen is a no-op on a clean checkout" is the invariant we want.
  const prettierOptions = await resolveConfig(OUTPUT_FILE);
  const formatted = await format(code, { ...prettierOptions, filepath: OUTPUT_FILE });

  // Write to file
  writeFileSync(OUTPUT_FILE, formatted, 'utf-8');

  console.log(`✅ Generated ${OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error('❌ Code generation failed:', error);
  process.exit(1);
});
