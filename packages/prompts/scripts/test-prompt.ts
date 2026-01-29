#!/usr/bin/env tsx
/**
 * Test script for executing prompts with mock model
 *
 * Usage: pnpm run test:prompt
 */

import { getRawPrompt, compileTemplate, getAvailablePrompts } from '../src/langfuse-executor.js';
import { PromptName } from '../src/generated/prompt-names.js';

async function main() {
  console.log('🧪 Testing RPG MCP Prompts\n');

  // List available prompts
  const prompts = getAvailablePrompts();
  console.log('📋 Available Prompts:');
  for (const prompt of prompts) {
    console.log(`   - ${prompt}`);
  }
  console.log();

  // Test loading each prompt
  console.log('📖 Loading Prompts:');
  for (const promptName of prompts) {
    try {
      const content = await getRawPrompt(promptName);
      console.log(`   ✅ ${promptName} (${content.length} chars)`);
    } catch (error) {
      console.log(`   ❌ ${promptName}: ${error}`);
    }
  }
  console.log();

  // Test variable compilation
  console.log('🔧 Testing Variable Compilation:');
  const worldCreatorPrompt = await getRawPrompt(PromptName.WorldCreatorSystem);
  const compiled = compileTemplate(worldCreatorPrompt, {
    SESSION_ID: 'test-session-123',
    CAMPAIGN_SEED: 'A cursed land where the dead do not rest...',
    WORLD_TIER: 'medium',
  });

  // Verify variables were replaced
  const hasSessionId = !compiled.includes('{{SESSION_ID}}');
  const hasSeed = !compiled.includes('{{CAMPAIGN_SEED}}');
  const hasTier = !compiled.includes('{{WORLD_TIER}}');

  console.log(`   SESSION_ID replaced: ${hasSessionId ? '✅' : '❌'}`);
  console.log(`   CAMPAIGN_SEED replaced: ${hasSeed ? '✅' : '❌'}`);
  console.log(`   WORLD_TIER replaced: ${hasTier ? '✅' : '❌'}`);
  console.log();

  // Show a sample of compiled prompt
  console.log('📝 Sample of compiled World Creator prompt:');
  console.log('─'.repeat(60));
  console.log(compiled.slice(0, 500) + '...');
  console.log('─'.repeat(60));
  console.log();

  // Test Game Master prompt
  console.log('🎮 Testing Game Master prompt:');
  const gmPrompt = await getRawPrompt(PromptName.GameMasterSystem);
  const gmCompiled = compileTemplate(gmPrompt, {
    SESSION_ID: 'game-session-456',
    WORLD_PACK_ID: 'dark-fantasy-pack',
    GAME_STATE: JSON.stringify({
      location: 'Ruined Temple',
      characters: ['Korrin the Warrior', 'Lyra the Mage'],
      time: 'night',
    }),
    PLAYER_ACTION: 'I want to search the altar for hidden compartments.',
  });

  const gmVarsReplaced =
    !gmCompiled.includes('{{SESSION_ID}}') &&
    !gmCompiled.includes('{{WORLD_PACK_ID}}') &&
    !gmCompiled.includes('{{GAME_STATE}}') &&
    !gmCompiled.includes('{{PLAYER_ACTION}}');

  console.log(`   All variables replaced: ${gmVarsReplaced ? '✅' : '❌'}`);
  console.log();

  console.log('✨ All tests completed!');
}

main().catch((error) => {
  console.error('❌ Test failed:', error);
  process.exit(1);
});
