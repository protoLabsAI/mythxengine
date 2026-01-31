/**
 * Character Tools
 *
 * Tools for character CRUD operations.
 */

export {
  getCharacterTool,
  type GetCharacterInput,
  type GetCharacterOutput,
} from "./get-character.js";

export {
  createCharacterTool,
  type CreateCharacterInput,
  type CreateCharacterOutput,
} from "./create-character.js";

export {
  updateCharacterTool,
  type UpdateCharacterInput,
  type UpdateCharacterOutput,
} from "./update-character.js";

export {
  listCharactersTool,
  type ListCharactersInput,
  type ListCharactersOutput,
  type CharacterSummary,
} from "./list-characters.js";

import { getCharacterTool } from "./get-character.js";
import { createCharacterTool } from "./create-character.js";
import { updateCharacterTool } from "./update-character.js";
import { listCharactersTool } from "./list-characters.js";

/**
 * All character tools
 */
export const characterTools = [
  getCharacterTool,
  createCharacterTool,
  updateCharacterTool,
  listCharactersTool,
];
