/**
 * Seed a session's players: an AI ally listed first, then the human
 * player who plays `hero`. Suites asserting `playerCharacterId` use it to
 * prove the stamp follows the human player, not the first player listed.
 */

import type { ISessionManager } from "@mythxengine/types";

export async function seedPlayers(sessions: ISessionManager, sessionId: string): Promise<void> {
  const at = new Date(0).toISOString();
  await sessions.mutate(sessionId, (current) => {
    current.players = {
      "ai-1": {
        id: "ai-1",
        name: "Ally",
        role: "pc",
        controlType: "ai",
        characterId: "ally",
        status: "active",
        joinedAt: at,
        lastActiveAt: at,
      },
      "player-1": {
        id: "player-1",
        name: "Player",
        role: "pc",
        controlType: "human",
        characterId: "hero",
        status: "active",
        joinedAt: at,
        lastActiveAt: at,
      },
    };
  });
}
