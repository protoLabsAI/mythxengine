/**
 * Game Loop Protocol
 *
 * WebSocket message types for the game loop channel.
 *
 * Client → Server: PlayerActionMessage — typed action variants
 * Server → Client: ServerResponseMessage — state updates, narrative, errors, results
 *
 * The PlayerAction.action field maps to the corresponding shared tool names
 * that the game loop service will invoke via the EventBus action channel.
 */

import { z } from "zod";

// ============================================================================
// Player Action Types
// ============================================================================

/**
 * Action category discriminator.
 * Maps one-to-one with shared tool groups.
 */
export type PlayerActionCategory =
  | "attack"
  | "move"
  | "dialogue_choice"
  | "free_text"
  | "use_item"
  | "rest"
  | "custom_tool";

/**
 * Tool names associated with each action category.
 * Used for documentation and routing hints in handlers.
 */
export const ACTION_TOOL_MAP: Record<PlayerActionCategory, string[]> = {
  attack: ["attack", "apply_damage", "roll_test", "roll_custom_test"],
  move: ["frame_scene", "set_play_mode", "advance_time"],
  dialogue_choice: ["start_dialogue", "advance_dialogue"],
  free_text: ["generate_narrative", "submit_player_action"],
  use_item: ["use_item", "equip_item", "unequip_item"],
  rest: ["take_rest", "recover_stress"],
  custom_tool: [], // any registered tool name
};

// ---- Attack ----------------------------------------------------------------

export const AttackParamsSchema = z.object({
  /** Character performing the attack */
  attackerId: z.string(),
  /** Target character or NPC */
  targetId: z.string(),
  /** Optional weapon or ability name */
  weapon: z.string().optional(),
  /** Optional modifier applied to roll */
  modifier: z.number().optional(),
});
export type AttackParams = z.infer<typeof AttackParamsSchema>;

// ---- Move ------------------------------------------------------------------

export const MoveParamsSchema = z.object({
  /** Destination location ID or description */
  destination: z.string(),
  /** Moving character ID */
  characterId: z.string().optional(),
});
export type MoveParams = z.infer<typeof MoveParamsSchema>;

// ---- Dialogue Choice -------------------------------------------------------

export const DialogueChoiceParamsSchema = z.object({
  /** NPC or entity being spoken to */
  npcId: z.string(),
  /** Selected dialogue option index or free-text response */
  choiceIndex: z.number().optional(),
  /** Free-form dialogue text (used when choiceIndex is absent) */
  text: z.string().optional(),
  /** Active dialogue node ID (from start_dialogue result) */
  nodeId: z.string().optional(),
});
export type DialogueChoiceParams = z.infer<typeof DialogueChoiceParamsSchema>;

// ---- Free Text -------------------------------------------------------------

export const FreeTextParamsSchema = z.object({
  /** The player's free-form text input */
  text: z.string().min(1, "Text cannot be empty"),
  /** Optional actor/character the player is controlling */
  actorId: z.string().optional(),
});
export type FreeTextParams = z.infer<typeof FreeTextParamsSchema>;

// ---- Use Item --------------------------------------------------------------

export const UseItemParamsSchema = z.object({
  /** ID of the item to use */
  itemId: z.string(),
  /** Optional target for the item (character, object, etc.) */
  targetId: z.string().optional(),
  /** Character using the item */
  characterId: z.string().optional(),
});
export type UseItemParams = z.infer<typeof UseItemParamsSchema>;

// ---- Rest ------------------------------------------------------------------

export const RestParamsSchema = z.object({
  /** Rest duration: short (1 segment) or long (full downtime) */
  restType: z.enum(["short", "long"]).default("short"),
  /** Character taking rest */
  characterId: z.string().optional(),
});
export type RestParams = z.infer<typeof RestParamsSchema>;

// ---- Custom Tool -----------------------------------------------------------

export const CustomToolParamsSchema = z.object({
  /** Exact name of the registered shared tool to invoke */
  toolName: z.string().min(1, "toolName cannot be empty"),
  /** Arbitrary input passed to the tool handler (validated by tool's own schema) */
  input: z.record(z.unknown()).default({}),
});
export type CustomToolParams = z.infer<typeof CustomToolParamsSchema>;

// ============================================================================
// Discriminated Union — PlayerActionMessage (Client → Server)
// ============================================================================

export const PlayerActionMessageSchema = z.discriminatedUnion("action", [
  z.object({
    type: z.literal("action"),
    action: z.literal("attack"),
    params: AttackParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("move"),
    params: MoveParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("dialogue_choice"),
    params: DialogueChoiceParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("free_text"),
    params: FreeTextParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("use_item"),
    params: UseItemParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("rest"),
    params: RestParamsSchema,
  }),
  z.object({
    type: z.literal("action"),
    action: z.literal("custom_tool"),
    params: CustomToolParamsSchema,
  }),
]);

export type PlayerActionMessage = z.infer<typeof PlayerActionMessageSchema>;

// ============================================================================
// Server Response Types (Server → Client)
// ============================================================================

/**
 * State update — full or partial game state snapshot after a tool execution
 */
export interface StateUpdateResponse {
  type: "state_update";
  payload: {
    /** ISO timestamp of the update */
    timestamp: string;
    /** Changed state slices (combat, characters, time, clocks, etc.) */
    changes: Record<string, unknown>;
    /** Tool that produced this state change */
    tool?: string;
  };
}

/**
 * Narrative — GM-narrated text or NPC dialogue delivered to the player
 */
export interface NarrativeResponse {
  type: "narrative";
  payload: {
    /** Narrative text to display */
    text: string;
    /** Optional tone/style hint for rendering */
    tone?: "exposition" | "dialogue" | "action" | "atmosphere";
    /** NPC speaking (if dialogue) */
    speaker?: string;
  };
}

/**
 * Error response — includes an actionable message the client can surface to the player
 */
export interface ErrorResponse {
  type: "error";
  payload: {
    /** Human-readable error message */
    message: string;
    /** Machine-readable error code */
    code:
      | "UNKNOWN_TOOL"
      | "INVALID_INPUT"
      | "TOOL_EXECUTION_FAILED"
      | "NOT_CONNECTED"
      | "UNAUTHORIZED"
      | "SESSION_NOT_FOUND"
      | "PARSE_ERROR";
    /** Actionable suggestion for the player or developer */
    hint?: string;
    /** Original action that caused the error (if available) */
    action?: PlayerActionCategory;
    /** Tool name that failed (if available) */
    tool?: string;
  };
}

/**
 * Action result — the direct output from a tool invocation
 */
export interface ActionResultResponse {
  type: "action_result";
  payload: {
    /** Action category that was performed */
    action: PlayerActionCategory;
    /** Tool that was invoked */
    tool: string;
    /** Tool result data */
    result: unknown;
    /** Whether the action succeeded */
    success: boolean;
  };
}

/**
 * Discriminated union of all server responses
 */
export type ServerResponse =
  | StateUpdateResponse
  | NarrativeResponse
  | ErrorResponse
  | ActionResultResponse;

export type ServerResponseType = ServerResponse["type"];

// ============================================================================
// WS Wire Format helpers
// ============================================================================

/**
 * Parse a raw WS message string into a PlayerActionMessage.
 * Returns a typed parse result — never throws.
 */
export function parsePlayerAction(
  raw: string
): { success: true; data: PlayerActionMessage } | { success: false; error: string } {
  try {
    const json = JSON.parse(raw) as unknown;
    const result = PlayerActionMessageSchema.safeParse(json);
    if (result.success) {
      return { success: true, data: result.data };
    }
    return { success: false, error: result.error.message };
  } catch {
    return { success: false, error: "Invalid JSON" };
  }
}

/**
 * Serialise a ServerResponse to a WS wire string.
 */
export function serializeServerResponse(response: ServerResponse): string {
  return JSON.stringify(response);
}
