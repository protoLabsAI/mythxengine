/**
 * Canonical intermediate JSONL format for training-data export.
 * One record per chat turn, grouping all gameplay events that share a turn_id.
 *
 * Spec: docs/finetuning-data-pipeline.md §5.2
 */

import type { GameplayEventRow } from "@mythxengine/storage";

export interface TurnRecord {
  turn_id: string;
  session_id: string;
  install_id: string;
  system_prompt_hash: string | null;
  world_pack_id: string | null;
  events: GameplayEventRow[];
  rewards: {
    regenerated: boolean;
    thumbed: number | null;
    next_session_within_24h: boolean;
  };
}

/** A single line written to the raw JSONL output. */
export type RawJsonlLine = TurnRecord;

/** OpenAI SFT format: { messages: [{role, content}] } */
export interface OpenAISFTLine {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
}

/** DPO pairs format: { prompt, chosen, rejected } */
export interface DPOPairLine {
  prompt: string;
  chosen: string;
  rejected: string;
  turn_id: string;
  session_id: string;
}
