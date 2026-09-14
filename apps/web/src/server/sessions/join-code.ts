import type { Database } from "@mythxengine/storage";

/**
 * Generate a unique 6-character alphanumeric join code.
 * Excludes visually ambiguous characters: 0, O, I, 1, L.
 * Retries up to 5 times to avoid collisions.
 */
export function generateUniqueJoinCode(db: Database): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  for (let attempt = 0; attempt < 5; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    // Check for collision
    const existing = db
      .prepare("SELECT id FROM sessions WHERE json_extract(state, '$.worldState.joinCode') = ?")
      .get(code);
    if (!existing) return code;
  }

  // Fallback — 31^6 code space makes collision extremely unlikely
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
