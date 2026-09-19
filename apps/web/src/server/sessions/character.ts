/** Shared pure character construction for regular sessions and staged solo setup. */
import { getWorldCompiled, type Database } from "@mythxengine/storage";
import type { SessionState, WorldRulesConfig } from "@mythxengine/types";
import { newStressTracker } from "./world-stress";
import { z } from "zod";

export const SetupCharacterSchema = z
  .object({
    characterId: z.string().uuid(),
    name: z.string().min(1).max(100),
    archetypeId: z.string().min(1),
    isPlayer: z.boolean(),
    playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]).optional(),
  })
  .strict();
export type SetupCharacter = z.infer<typeof SetupCharacterSchema>;

export function addSessionCharacter(
  db: Database,
  session: SessionState,
  input: SetupCharacter
): SessionState {
  const { characterId, name, archetypeId, isPlayer, playstyle } = input;
  // Try to fetch archetype data from the world pack
  let archetypeData: {
    starting?: {
      abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
      hp?: number;
      maxHp?: number;
    };
    description?: string;
    tagline?: string;
  } | null = null;

  let worldRules: WorldRulesConfig | undefined;
  const worldPackId = session.worldPackId;
  if (worldPackId) {
    const compiledJson = getWorldCompiled(db, worldPackId);
    if (compiledJson) {
      try {
        const compiled = JSON.parse(compiledJson) as {
          archetypes?: Record<
            string,
            {
              starting?: {
                abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
                hp?: number;
                maxHp?: number;
              };
              description?: string;
              tagline?: string;
            }
          >;
          rules?: WorldRulesConfig;
        };
        worldRules = compiled?.rules;

        if (compiled?.archetypes?.[archetypeId]) {
          archetypeData = compiled.archetypes[archetypeId];
        }
      } catch {
        // ignore parse errors
      }
    }
  }

  // Build character sheet from archetype data
  const starting = archetypeData?.starting;
  const abilities = starting?.abilities ?? {};
  const hp = starting?.hp ?? 10;
  const maxHp = starting?.maxHp ?? hp;

  // Update session state with the new character
  const existingCharacters = session.characters ?? {};
  const existingPlayers = session.players ?? {};

  // Add character to session (cast to any for flexible character shape)
  const newCharacter = {
    id: characterId,
    name,
    archetypeId,
    hp: { current: hp, max: maxHp },
    abilities: {
      STR: abilities.STR ?? 0,
      AGI: abilities.AGI ?? 0,
      WIT: abilities.WIT ?? 0,
      CON: abilities.CON ?? 0,
    },
    conditions: [],
    flags: [],
    // Engine's resolveTest does `character.skills.find(...)`; an
    // empty object would crash with `skills.find is not a function`
    // every time the AI rolls a skill check (battle-tested via
    // chat-harness — see scripts/chat-harness.ts trace inspection).
    // Archetype-driven skill seeding is a follow-up; defaulting to
    // [] just unblocks rolls.
    skills: [],
    specialAbilities: [],
    equipment: { worn: {}, carried: [] },
    personality: {},
    background: "",
    stress: newStressTracker(worldRules),
  };

  const updatedCharacters = {
    ...existingCharacters,
    [characterId]: newCharacter,
  };

  // Build players update — skip if characterOnly (multiplayer lobby flow
  // where player records are managed separately via join + token endpoints)
  const updatedPlayers = { ...existingPlayers };

  // Auto-create GM player record if it doesn't exist
  if (!updatedPlayers["gm"]) {
    updatedPlayers["gm"] = {
      role: "gm",
      controlType: "ai",
    } as (typeof updatedPlayers)[string];
  }

  const now = new Date().toISOString();
  if (isPlayer) {
    updatedPlayers[characterId] = {
      id: characterId,
      name,
      role: "pc" as const,
      controlType: "human" as const,
      characterId,
      status: "active" as const,
      joinedAt: now,
      lastActiveAt: now,
    };
  } else {
    const personalityNotes = archetypeData?.description || archetypeData?.tagline || "";
    updatedPlayers[characterId] = {
      id: characterId,
      name,
      role: "pc" as const,
      controlType: "ai" as const,
      characterId,
      status: "active" as const,
      joinedAt: now,
      lastActiveAt: now,
      aiPersona: {
        playstyle: (playstyle as "tactical" | "roleplay" | "cautious" | "reckless") || "tactical",
        talkativeness: 5,
        personalityNotes,
      },
    };
  }

  // Save updated session state
  return {
    ...session,
    characters: updatedCharacters as typeof session.characters,
    players: updatedPlayers as typeof session.players,
  };
}
