/**
 * Genre Icons - Theme/genre icons for the 5 supported genres
 *
 * Uses emoji fallbacks for now. Can be extended with custom icons later.
 */

import { registerIcons, type IconDefinition } from "./icon-registry.js";

// Genre icon definitions with emoji fallbacks
const genreIconDefinitions: Record<string, IconDefinition> = {
  "genre-fantasy": {
    name: "fantasy",
    category: "genre",
    emoji: "⚔️",
  },
  "genre-scifi": {
    name: "scifi",
    category: "genre",
    emoji: "🤖",
  },
  "genre-paranoia": {
    name: "paranoia",
    category: "genre",
    emoji: "👁️",
  },
  "genre-horror": {
    name: "horror",
    category: "genre",
    emoji: "💀",
  },
  "genre-dungeon": {
    name: "dungeon",
    category: "genre",
    emoji: "🏰",
  },
};

// Register all genre icons
registerIcons(genreIconDefinitions);

// Export for direct access if needed
export { genreIconDefinitions };

/**
 * Get the icon ID for a genre
 */
export function getGenreIconId(genre: string): string {
  const id = `genre-${genre}`;
  return genreIconDefinitions[id] ? id : "genre-fantasy";
}
