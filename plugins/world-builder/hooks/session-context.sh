#!/bin/bash
# session-context.sh — SessionStart and SessionEnd lifecycle hook.
#
# SessionStart: reads the saved checkpoint and outputs a game state restoration
# prompt so Claude can resume the RPG session with full context after compaction
# or a fresh session start.
#
# SessionEnd: reads the most recently updated session from the MCP server's
# SQLite database ($RPG_MCP_DATA_DIR/mythx.db, via latest-session.mjs) and
# appends a summary line to ${CLAUDE_PLUGIN_DATA}/session-history.jsonl for
# long-term session tracking.
#
# Completes in well under 500ms (file reads + node transform).

set -euo pipefail

PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DATA_DIR="${CLAUDE_PLUGIN_DATA:-${PLUGIN_ROOT}/data}"
CHECKPOINT="${DATA_DIR}/session-state.json"
HISTORY="${DATA_DIR}/session-history.jsonl"
READER="${PLUGIN_ROOT}/hooks/latest-session.mjs"

# RPG data directory (RPG_MCP_DATA_DIR override, or the server's default)
RPG_DATA="${RPG_MCP_DATA_DIR:-${HOME}/.mythxengine/data}"

mkdir -p "${DATA_DIR}"

# Find node (required for JSON processing)
NODE_BIN="$(command -v node 2>/dev/null || true)"

# Determine which event triggered this hook
INPUT=$(cat)
EVENT=$(printf '%s' "$INPUT" | "${NODE_BIN}" -e \
  'let d=""; process.stdin.on("data",c=>d+=c); process.stdin.on("end",()=>{ try { console.log(JSON.parse(d).hook_event_name||""); } catch { console.log(""); } })' \
  2>/dev/null || true)

# Fallback: parse event from the already-captured INPUT
if [ -z "$EVENT" ] && [ -n "${NODE_BIN}" ]; then
  EVENT=$(printf '%s' "$INPUT" | "${NODE_BIN}" -e \
    'const d=require("fs").readFileSync("/dev/stdin","utf8"); try{process.stdout.write(JSON.parse(d).hook_event_name||"")}catch{}' \
    2>/dev/null || true)
fi

# ──────────────────────────────────────────────────────────────────────────────
# SessionStart: inject game state restoration prompt
# ──────────────────────────────────────────────────────────────────────────────
if [ "$EVENT" = "SessionStart" ]; then
  if [ ! -f "$CHECKPOINT" ] || [ -z "${NODE_BIN}" ]; then
    exit 0
  fi

  "${NODE_BIN}" - "${CHECKPOINT}" << 'NODE_EOF'
const fs = require('fs');
const [, , checkpointPath] = process.argv;

let cp;
try {
  cp = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
} catch {
  process.exit(0);
}

const s = cp.session;
if (!s || s === null) process.exit(0);

const lines = [];
lines.push('## RPG Session Context Restored');
lines.push('');
lines.push(`The conversation was compacted. Here is the saved game state from **${s.name}** (ID: \`${s.sessionId}\`), captured at ${cp.savedAt}.`);
lines.push('');

// Characters
lines.push('### Characters');
if (s.characters && s.characters.length > 0) {
  for (const c of s.characters) {
    let line = `  - ${c.name}: HP ${c.hp ?? '?'}/${c.maxHp ?? '?'}`;
    if (c.stress != null) line += ` | Stress ${c.stress}/${c.maxStress ?? '?'}`;
    if (c.conditions && c.conditions.length > 0) line += ` | Conditions: ${c.conditions.join(', ')}`;
    lines.push(line);
  }
} else {
  lines.push('  (none)');
}
lines.push('');

// Location
lines.push('### Location');
lines.push(s.location || 'unknown');
lines.push('');

// Game time
const gt = s.gameTime || {};
const min = String(gt.minute ?? 0).padStart(2, '0');
lines.push('### Game Time');
lines.push(`Day ${gt.day ?? '?'}, ${gt.hour ?? '?'}:${min}`);

// Active clocks
if (s.activeClocks && s.activeClocks.length > 0) {
  lines.push('');
  lines.push('### Active Clocks');
  for (const c of s.activeClocks) {
    lines.push(`  - ${c.name}: stage ${c.stage}/${c.totalStages} → ${c.doom}`);
  }
}

// Deadlines
if (s.deadlines && s.deadlines.length > 0) {
  lines.push('');
  lines.push('### Active Deadlines');
  for (const d of s.deadlines) {
    const due = d.expiresAt ? ` (expires Day ${d.expiresAt.day}, ${d.expiresAt.hour}:${String(d.expiresAt.minute ?? 0).padStart(2, '0')})` : '';
    lines.push(`  - ${d.name}: ${d.description}${due}`);
  }
}

// Recent notes
if (s.recentNotes && s.recentNotes.length > 0) {
  lines.push('');
  lines.push('### Recent Notes');
  for (const n of s.recentNotes) {
    lines.push(`  - [${n.timestamp}] ${n.content}`);
  }
}

lines.push('');
lines.push('---');
lines.push('*Continue the session normally. Use `load_session` or `list_characters` with the session ID above if you need more detail.*');
lines.push('');

process.stdout.write(lines.join('\n'));
NODE_EOF

  exit 0
fi

# ──────────────────────────────────────────────────────────────────────────────
# SessionEnd: persist session summary to session-history.jsonl
# ──────────────────────────────────────────────────────────────────────────────
if [ "$EVENT" = "SessionEnd" ]; then
  if [ -z "${NODE_BIN}" ]; then
    exit 0
  fi

  ENDED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

  # Append a summary line for the latest session to session-history.jsonl
  # (nothing with no database or no sessions)
  "${NODE_BIN}" --no-warnings --input-type=module - "${READER}" "${RPG_DATA}" "${ENDED_AT}" "${HISTORY}" << 'NODE_EOF'
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , readerPath, rpgData, endedAt, historyPath] = process.argv;
const { readLatestSession } = await import(pathToFileURL(readerPath).href);

const s = await readLatestSession(rpgData);
if (!s) process.exit(0);

const gt = s.gameTime || {};
const min = String(gt.minute ?? 0).padStart(2, '0');
const summary = {
  endedAt,
  sessionId: s.metadata.id,
  name: s.metadata.name,
  characterCount: Object.keys(s.characters || {}).length,
  noteCount: (s.notes || []).length,
  gameTime: `Day ${gt.day ?? '?'} ${gt.hour ?? '?'}:${min}`,
  flagCount: (s.flags || []).length,
  worldPackId: s.worldPackId ?? null,
};

fs.appendFileSync(historyPath, JSON.stringify(summary) + '\n');
NODE_EOF

  exit 0
fi

# Unknown or missing event — no-op
exit 0
