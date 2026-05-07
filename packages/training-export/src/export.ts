/**
 * Export command: reads gameplay_events from SQLite, groups by turn_id,
 * and writes one canonical TurnRecord per line to a JSONL file.
 *
 * Spec: docs/finetuning-data-pipeline.md §5.2
 */

import { createWriteStream } from "node:fs";
import { getDb, listGameplayEventsBySession } from "@mythxengine/storage";
import type { GameplayEventRow } from "@mythxengine/storage";
import type { TurnRecord } from "./types.js";

export interface ExportOptions {
  /** Path to the SQLite database file. */
  db: string;
  /** ISO date string; only export events created at or after this date. */
  since?: string;
  /** Output file path for raw JSONL. */
  out: string;
  /** install_id to embed in turn records (defaults to "unknown"). */
  installId?: string;
  /** Log function for progress messages. */
  log?: (msg: string) => void;
}

/**
 * Group events by turn_id. Events without a turn_id get their own synthetic
 * turn keyed by their database row id (stringified) so they're not silently
 * dropped — they're just ungrouped.
 */
function groupByTurn(events: GameplayEventRow[]): Map<string, GameplayEventRow[]> {
  const groups = new Map<string, GameplayEventRow[]>();
  for (const ev of events) {
    const key = ev.turn_id ?? `__no_turn_${ev.id}`;
    const list = groups.get(key) ?? [];
    list.push(ev);
    groups.set(key, list);
  }
  return groups;
}

/**
 * Derive reward signals from a group of events belonging to the same turn.
 */
function deriveRewards(events: GameplayEventRow[]): TurnRecord["rewards"] {
  const regenerated = events.some((e) => e.was_undone === 1);

  // Use the thumbed score from the first rated event in the turn, if any.
  const thumbedEvent = events.find(
    (e) => e.was_thumbed !== null && e.was_thumbed !== undefined
  );
  const thumbed = thumbedEvent?.was_thumbed ?? null;

  return {
    regenerated,
    thumbed,
    // next_session_within_24h cannot be determined at single-session level;
    // set to false. A post-processing step across sessions can backfill this.
    next_session_within_24h: false,
  };
}

/**
 * Extract metadata from the chat_turn_started event in the group, if present.
 */
function extractTurnMeta(events: GameplayEventRow[]): {
  systemPromptHash: string | null;
  worldPackId: string | null;
} {
  const starter = events.find((e) => e.event_type === "chat_turn_started");
  if (!starter) return { systemPromptHash: null, worldPackId: null };
  try {
    const payload = JSON.parse(starter.payload) as Record<string, unknown>;
    return {
      systemPromptHash:
        typeof payload.system_prompt_hash === "string" ? payload.system_prompt_hash : null,
      worldPackId:
        typeof payload.world_pack_id === "string" ? payload.world_pack_id : null,
    };
  } catch {
    return { systemPromptHash: null, worldPackId: null };
  }
}

/**
 * Fetch all distinct session IDs from gameplay_events that have at least one
 * event at or after `sinceMs`.
 */
function listSessionIds(db: ReturnType<typeof getDb>, sinceMs: number): string[] {
  const rows = db
    .prepare(
      "SELECT DISTINCT session_id FROM gameplay_events WHERE created_at >= ? ORDER BY session_id"
    )
    .all(sinceMs) as Array<{ session_id: string }>;
  return rows.map((r) => r.session_id);
}

export async function runExport(opts: ExportOptions): Promise<void> {
  const log = opts.log ?? console.error.bind(console);
  const sinceMs = opts.since ? new Date(opts.since).getTime() : 0;
  const installId = opts.installId ?? "unknown";

  log(`Opening database: ${opts.db}`);
  const db = getDb(opts.db);

  const sessionIds = listSessionIds(db, sinceMs);
  log(`Found ${sessionIds.length} session(s) with events since ${opts.since ?? "beginning"}`);

  const out = createWriteStream(opts.out, { encoding: "utf-8" });

  let totalTurns = 0;
  let totalEvents = 0;

  for (const sessionId of sessionIds) {
    const events = listGameplayEventsBySession(db, sessionId).filter(
      (e) => e.created_at >= sinceMs
    );
    totalEvents += events.length;

    const groups = groupByTurn(events);

    for (const [turnId, turnEvents] of groups) {
      const meta = extractTurnMeta(turnEvents);
      const record: TurnRecord = {
        turn_id: turnId,
        session_id: sessionId,
        install_id: installId,
        system_prompt_hash: meta.systemPromptHash,
        world_pack_id: meta.worldPackId,
        events: turnEvents,
        rewards: deriveRewards(turnEvents),
      };
      out.write(JSON.stringify(record) + "\n");
      totalTurns++;
    }
  }

  await new Promise<void>((resolve, reject) => {
    out.end((err?: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });

  log(`Wrote ${totalTurns} turn(s) (${totalEvents} event(s)) to ${opts.out}`);
}
