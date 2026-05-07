#!/usr/bin/env tsx
/**
 * Training Export CLI — Phase 3 of the fine-tuning data pipeline.
 *
 * Reads the on-device `gameplay_events` SQLite table and writes the
 * canonical intermediate JSONL (one line per chat turn) used by the
 * downstream shapers (OpenAI SFT, DPO pairs, etc.). See
 * `docs/finetuning-data-pipeline.md` §5.2 for the exact schema.
 *
 * ─── Commands ──────────────────────────────────────────────────────
 *
 *   export [flags]
 *     Query gameplay_events, group by turn, emit canonical JSONL.
 *
 *   stats [flags]
 *     Per-session summary — turn count, tool-call counts, errors,
 *     synthetic-traffic ratio. Prints a table; useful for spot-
 *     checking corpus health before exporting.
 *
 * ─── Flags ─────────────────────────────────────────────────────────
 *
 *   --db <path>          Override DB path (default: apps/web/data/mythx.db
 *                        or whatever MYTHX_DB_PATH env points at).
 *   --since <ISO>        Only include sessions with events after this
 *                        timestamp. Accepts YYYY-MM-DD or any Date()-
 *                        parseable string.
 *   --until <ISO>        Symmetric upper bound.
 *   --session <id>       Restrict to a single session (eval / debug).
 *   --out <path>         Output JSONL path. Defaults to stdout if omitted.
 *   --include-synthetic  Include harness-tagged sessions in the corpus.
 *                        Default: filter them out (Phase-3 spec — real
 *                        users only).
 *   --only-synthetic     Inverse — only export harness-tagged sessions
 *                        (eval baselines, regression suites).
 *   --tag <id>           Filter by harness-run tag. Implies
 *                        --include-synthetic. Useful for exporting one
 *                        eval run's data without including others.
 *   --max-turns <N>      Cap each session at the first N turns
 *                        (debugging / sampling).
 *
 * ─── Output shape (per turn, one JSONL line) ───────────────────────
 *
 *   {
 *     "turn_id": "abc123",
 *     "session_id": "xyz",
 *     "world_pack_id": "the-drowned-cathedral" | null,
 *     "system_prompt_hash": "sha256:..." | null,
 *     "active_act_number": 1 | null,
 *     "harness_run_id": "harness-..." | null,
 *     "started_at": 1730000000000,
 *     "events": [                       // ordered events for this turn
 *       { "id", "type", "actor", "actor_id", "payload", "trace_id" }
 *     ],
 *     "rewards": {
 *       "regenerated": boolean,         // any event was_undone
 *       "thumbed": -1 | 0 | 1 | null,  // any event was_thumbed
 *       "caused_crash": boolean,
 *     }
 *   }
 *
 * ─── What gets dropped ────────────────────────────────────────────
 *
 *   - Events with `turn_id IS NULL` — most of these come from older
 *     captures before the chat route set `meta.causedBy`. Logged as a
 *     warning total so you can see how much corpus you're losing.
 *   - Sessions with zero turns (entered the table for some reason
 *     but never emitted a chat_turn_started). Logged.
 *   - Synthetic-traffic sessions unless --include-synthetic /
 *     --only-synthetic / --tag.
 *
 * ─── Pre-reqs ──────────────────────────────────────────────────────
 *
 *   The DB must exist (running the dev server once is enough). The
 *   schema migration creates `gameplay_events` automatically.
 */

/* global process, console */
// `better-sqlite3` instead of `bun:sqlite` so the script runs under
// plain Node — the rest of the storage package uses bun:sqlite, but
// this CLI is invoked offline (and possibly on machines without Bun).
// Schema is identical; the API surface this script uses (prepare,
// all, run) is interchangeable.
import Database from "better-sqlite3";
import { existsSync, createWriteStream, mkdirSync } from "fs";
import { dirname, join, resolve } from "path";

interface Flags {
  command: "export" | "stats";
  db?: string;
  since?: number;
  until?: number;
  sessionId?: string;
  out?: string;
  includeSynthetic?: boolean;
  onlySynthetic?: boolean;
  tag?: string;
  maxTurns?: number;
}

function parseDate(s: string): number {
  const n = Date.parse(s);
  if (Number.isNaN(n)) throw new Error(`unparseable date: ${s}`);
  return n;
}

function parseFlags(argv: string[]): Flags {
  const cmd = argv[0];
  if (cmd !== "export" && cmd !== "stats") {
    throw new Error(`unknown command: ${cmd ?? "<missing>"}. Use 'export' or 'stats'.`);
  }
  const out: Flags = { command: cmd };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--db" && i + 1 < argv.length) out.db = argv[++i];
    else if (a === "--since" && i + 1 < argv.length) out.since = parseDate(argv[++i]);
    else if (a === "--until" && i + 1 < argv.length) out.until = parseDate(argv[++i]);
    else if (a === "--session" && i + 1 < argv.length) out.sessionId = argv[++i];
    else if (a === "--out" && i + 1 < argv.length) out.out = argv[++i];
    else if (a === "--include-synthetic") out.includeSynthetic = true;
    else if (a === "--only-synthetic") out.onlySynthetic = true;
    else if (a === "--tag" && i + 1 < argv.length) {
      out.tag = argv[++i];
      out.includeSynthetic = true;
    } else if (a === "--max-turns" && i + 1 < argv.length) out.maxTurns = Number(argv[++i]);
    else throw new Error(`unknown flag: ${a}`);
  }
  return out;
}

function resolveDbPath(override?: string): string {
  if (override) return resolve(override);
  if (process.env.MYTHX_DB_PATH) return resolve(process.env.MYTHX_DB_PATH);
  // Same resolution lib/data-paths.ts uses — apps/web/data/mythx.db
  // is the canonical dev location.
  const repoRoot = resolve(import.meta.dirname, "..");
  const candidate = join(repoRoot, "apps/web/data/mythx.db");
  if (existsSync(candidate)) return candidate;
  // Fallback: top-level data/mythx.db (older runs may have used this).
  return join(repoRoot, "data/mythx.db");
}

interface RawEvent {
  id: number;
  session_id: string;
  turn_id: string | null;
  trace_id: string | null;
  span_id: string | null;
  event_type: string;
  actor: string;
  actor_id: string | null;
  payload: string;
  was_undone: number | null;
  was_thumbed: number | null;
  caused_crash: number | null;
  created_at: number;
}

interface ExportTurn {
  turn_id: string;
  session_id: string;
  world_pack_id: string | null;
  system_prompt_hash: string | null;
  active_act_number: number | null;
  harness_run_id: string | null;
  started_at: number;
  events: Array<{
    id: number;
    type: string;
    actor: string;
    actor_id: string | null;
    payload: unknown;
    trace_id: string | null;
    created_at: number;
  }>;
  rewards: {
    regenerated: boolean;
    thumbed: -1 | 0 | 1 | null;
    caused_crash: boolean;
  };
}

interface SessionStats {
  sessionId: string;
  turnCount: number;
  eventCount: number;
  toolCallCount: number;
  errorEvents: number;
  harnessRunId: string | null;
  firstAt: number;
  lastAt: number;
}

function loadEvents(db: Database.Database, flags: Flags): RawEvent[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (flags.sessionId) {
    where.push("session_id = ?");
    params.push(flags.sessionId);
  }
  if (flags.since != null) {
    where.push("created_at >= ?");
    params.push(flags.since);
  }
  if (flags.until != null) {
    where.push("created_at <= ?");
    params.push(flags.until);
  }
  const sql = `SELECT * FROM gameplay_events ${
    where.length > 0 ? "WHERE " + where.join(" AND ") : ""
  } ORDER BY session_id, id ASC`;
  return db.prepare(sql).all(...params) as RawEvent[];
}

interface GroupedSession {
  sessionId: string;
  events: RawEvent[];
  /** Turn-id ordered by first appearance. */
  turnOrder: string[];
  /** turn_id → events that share it (in row-id order). */
  byTurn: Map<string, RawEvent[]>;
  /** turn_id → the chat_turn_started row for that turn (or undefined). */
  turnStart: Map<string, RawEvent>;
}

function groupBySession(events: RawEvent[]): GroupedSession[] {
  const sessions = new Map<string, GroupedSession>();
  for (const e of events) {
    let s = sessions.get(e.session_id);
    if (!s) {
      s = {
        sessionId: e.session_id,
        events: [],
        turnOrder: [],
        byTurn: new Map(),
        turnStart: new Map(),
      };
      sessions.set(e.session_id, s);
    }
    s.events.push(e);
    if (e.turn_id) {
      let bucket = s.byTurn.get(e.turn_id);
      if (!bucket) {
        bucket = [];
        s.byTurn.set(e.turn_id, bucket);
        s.turnOrder.push(e.turn_id);
      }
      bucket.push(e);
      if (e.event_type === "chat_turn_started") {
        s.turnStart.set(e.turn_id, e);
      }
    }
  }
  return [...sessions.values()];
}

function safeParse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function shouldIncludeSession(s: GroupedSession, flags: Flags): boolean {
  // Find harnessRunId from any chat_turn_started event in this session.
  // (All turns in a harness run share the same id, so first one wins.)
  let harnessRunId: string | null = null;
  for (const e of s.events) {
    if (e.event_type !== "chat_turn_started") continue;
    const p = safeParse(e.payload) as { harnessRunId?: string } | null;
    if (p?.harnessRunId) {
      harnessRunId = p.harnessRunId;
      break;
    }
  }
  if (flags.tag) return harnessRunId === flags.tag;
  if (flags.onlySynthetic) return harnessRunId !== null;
  if (flags.includeSynthetic) return true;
  return harnessRunId === null;
}

function buildTurnRecord(
  sessionId: string,
  turnId: string,
  events: RawEvent[],
  turnStart: RawEvent | undefined
): ExportTurn {
  const startPayload = turnStart ? (safeParse(turnStart.payload) as Record<string, unknown>) : null;
  let regenerated = false;
  let causedCrash = false;
  let thumbed: -1 | 0 | 1 | null = null;
  for (const e of events) {
    if (e.was_undone) regenerated = true;
    if (e.caused_crash) causedCrash = true;
    if (
      e.was_thumbed != null &&
      (e.was_thumbed === -1 || e.was_thumbed === 0 || e.was_thumbed === 1)
    ) {
      thumbed = e.was_thumbed as -1 | 0 | 1;
    }
  }
  return {
    turn_id: turnId,
    session_id: sessionId,
    world_pack_id: (startPayload?.worldPackId as string | undefined) ?? null,
    system_prompt_hash: (startPayload?.systemPromptHash as string | undefined) ?? null,
    active_act_number: (startPayload?.activeActNumber as number | undefined) ?? null,
    harness_run_id: (startPayload?.harnessRunId as string | undefined) ?? null,
    started_at: turnStart?.created_at ?? events[0]?.created_at ?? 0,
    events: events.map((e) => ({
      id: e.id,
      type: e.event_type,
      actor: e.actor,
      actor_id: e.actor_id,
      payload: safeParse(e.payload),
      trace_id: e.trace_id,
      created_at: e.created_at,
    })),
    rewards: {
      regenerated,
      thumbed,
      caused_crash: causedCrash,
    },
  };
}

function runExport(flags: Flags): void {
  const dbPath = resolveDbPath(flags.db);
  if (!existsSync(dbPath)) {
    console.error(`[export] DB not found: ${dbPath}`);
    process.exit(1);
  }
  console.error(`[export] reading ${dbPath}`);
  const db = new Database(dbPath, { readonly: true });

  const events = loadEvents(db, flags);
  console.error(`[export] ${events.length} events loaded`);

  const sessions = groupBySession(events);
  let droppedNullTurnId = 0;
  for (const s of sessions) {
    droppedNullTurnId += s.events.filter((e) => !e.turn_id).length;
  }
  if (droppedNullTurnId > 0) {
    console.error(
      `[export] warning: ${droppedNullTurnId} events have NULL turn_id and will be dropped (older capture, pre-causedBy fix)`
    );
  }

  const includedSessions = sessions.filter((s) => shouldIncludeSession(s, flags));
  const excluded = sessions.length - includedSessions.length;
  if (excluded > 0) {
    console.error(`[export] excluded ${excluded} sessions by synthetic-traffic / tag filter`);
  }

  const writer: NodeJS.WritableStream = flags.out
    ? (() => {
        mkdirSync(dirname(flags.out!), { recursive: true });
        return createWriteStream(flags.out!, { encoding: "utf8" });
      })()
    : process.stdout;

  let turnsWritten = 0;
  let sessionsWithoutTurns = 0;
  for (const s of includedSessions) {
    if (s.turnOrder.length === 0) {
      sessionsWithoutTurns += 1;
      continue;
    }
    const turns = flags.maxTurns ? s.turnOrder.slice(0, flags.maxTurns) : s.turnOrder;
    for (const tid of turns) {
      const evs = s.byTurn.get(tid)!;
      const start = s.turnStart.get(tid);
      const record = buildTurnRecord(s.sessionId, tid, evs, start);
      writer.write(JSON.stringify(record) + "\n");
      turnsWritten += 1;
    }
  }

  if (flags.out) {
    (writer as ReturnType<typeof createWriteStream>).end();
  }
  if (sessionsWithoutTurns > 0) {
    console.error(
      `[export] warning: ${sessionsWithoutTurns} session(s) had events but no turn_id-grouped data`
    );
  }
  console.error(
    `[export] done — ${turnsWritten} turns from ${includedSessions.length} session(s)${
      flags.out ? ` → ${flags.out}` : ""
    }`
  );
}

function runStats(flags: Flags): void {
  const dbPath = resolveDbPath(flags.db);
  if (!existsSync(dbPath)) {
    console.error(`[stats] DB not found: ${dbPath}`);
    process.exit(1);
  }
  const db = new Database(dbPath, { readonly: true });
  const events = loadEvents(db, flags);
  const sessions = groupBySession(events);
  const stats: SessionStats[] = sessions.map((s) => {
    const startEvents = s.events.filter((e) => e.event_type === "chat_turn_started");
    const harnessRunId = (() => {
      const ev = startEvents[0];
      if (!ev) return null;
      const p = safeParse(ev.payload) as { harnessRunId?: string } | null;
      return p?.harnessRunId ?? null;
    })();
    return {
      sessionId: s.sessionId,
      turnCount: s.turnOrder.length,
      eventCount: s.events.length,
      toolCallCount: s.events.filter((e) => e.event_type === "tool_call").length,
      errorEvents: s.events.filter((e) => e.caused_crash === 1).length,
      harnessRunId,
      firstAt: s.events[0]?.created_at ?? 0,
      lastAt: s.events[s.events.length - 1]?.created_at ?? 0,
    };
  });
  // Sort by most recent first
  stats.sort((a, b) => b.lastAt - a.lastAt);

  const synthetic = stats.filter((s) => s.harnessRunId).length;
  const real = stats.length - synthetic;
  console.log(
    `total: ${stats.length} sessions · ${real} real · ${synthetic} synthetic (harness-tagged)`
  );
  console.log("");
  console.log(["session", "turns", "events", "tools", "errors", "tag"].join("\t"));
  for (const s of stats) {
    console.log(
      [
        s.sessionId.slice(0, 8),
        s.turnCount,
        s.eventCount,
        s.toolCallCount,
        s.errorEvents,
        s.harnessRunId ? s.harnessRunId.slice(0, 24) : "-",
      ].join("\t")
    );
  }
}

function printUsage(): void {
  console.error(
    "Usage:\n" +
      "  pnpm tsx scripts/training-export.ts export [flags]\n" +
      "  pnpm tsx scripts/training-export.ts stats  [flags]\n" +
      "\n" +
      "Flags: --db --since --until --session --out --include-synthetic --only-synthetic --tag --max-turns\n" +
      "See script header docstring for details."
  );
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    printUsage();
    process.exit(argv.length === 0 ? 1 : 0);
  }
  let flags: Flags;
  try {
    flags = parseFlags(argv);
  } catch (err) {
    console.error(`[training-export] ${err instanceof Error ? err.message : String(err)}`);
    printUsage();
    process.exit(1);
  }
  if (flags.command === "export") runExport(flags);
  else runStats(flags);
}

main();
