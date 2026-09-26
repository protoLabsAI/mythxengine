#!/bin/bash
# PreCompact hook: saves current RPG session state to checkpoint file.
#
# Reads the most recently updated session from the MCP server's SQLite
# database ($RPG_MCP_DATA_DIR/mythx.db, via latest-session.mjs) and
# extracts key fields: sessionId, name, characters (HP/conditions/stress),
# current location, game time, active clocks, and deadlines.
#
# Output is saved to ${CLAUDE_PLUGIN_DATA}/session-state.json
# Completes in well under 500ms (one indexed SELECT + node transform).

set -euo pipefail

# Plugin-aware paths: use CLAUDE_PLUGIN_DATA if available, fall back to <plugin>/data
PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DATA_DIR="${CLAUDE_PLUGIN_DATA:-${PLUGIN_ROOT}/data}"
CHECKPOINT="${DATA_DIR}/session-state.json"
READER="${PLUGIN_ROOT}/hooks/latest-session.mjs"

# RPG data directory (RPG_MCP_DATA_DIR override, or the server's default)
RPG_DATA="${RPG_MCP_DATA_DIR:-${HOME}/.mythxengine/data}"

mkdir -p "${DATA_DIR}"

SAVED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Find node (required to read SQLite and process JSON)
NODE_BIN="$(command -v node 2>/dev/null || true)"
if [ -z "${NODE_BIN}" ]; then
  # Fallback: write empty checkpoint and exit gracefully
  printf '{"savedAt":"%s","session":null,"error":"node_not_found"}\n' "${SAVED_AT}" > "${CHECKPOINT}"
  exit 0
fi

# Extract key fields from the latest session using the SessionState schema.
# With no database or no sessions, the checkpoint records session: null.
"${NODE_BIN}" --no-warnings --input-type=module - "${READER}" "${RPG_DATA}" "${SAVED_AT}" "${CHECKPOINT}" << 'NODE_EOF'
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , readerPath, rpgData, savedAt, checkpointPath] = process.argv;
const { readLatestSession } = await import(pathToFileURL(readerPath).href);

const s = await readLatestSession(rpgData);
if (!s) {
  fs.writeFileSync(checkpointPath, JSON.stringify({ savedAt, session: null }) + '\n');
  process.exit(0);
}

const characters = Object.entries(s.characters || {}).map(([id, c]) => ({
  id,
  name: c.name,
  hp: c.hp?.current ?? null,
  maxHp: c.hp?.max ?? null,
  stress: c.stress?.current ?? null,
  maxStress: c.stress?.max ?? null,
  conditions: (c.conditions || []).map((cond) => cond.name),
}));

const gt = s.gameTime || {};
const gameTime = { day: gt.day, hour: gt.hour, minute: gt.minute };

const activeClocks = (s.activeClocks || [])
  .filter((c) => !c.paused)
  // currentStage is 0-based in state; tool outputs (and this checkpoint) say stage N of totalStages.
  .map((c) => ({ clockId: c.clockId, name: c.name, doom: c.doom, stage: c.currentStage + 1, totalStages: c.totalStages }));

const deadlines = (s.deadlines || []).map((d) => ({
  id: d.id,
  name: d.name,
  description: d.description,
  expiresAt: d.expiresAt ?? null,
}));

const recentNotes = (s.notes || []).slice(-3).map((n) => ({
  timestamp: n.timestamp,
  content: n.content,
  tags: n.tags,
}));

const checkpoint = {
  savedAt,
  session: {
    sessionId: s.metadata.id,
    name: s.metadata.name,
    worldPackId: s.worldPackId ?? null,
    characters,
    location: s.currentLocationId,
    gameTime,
    activeClocks,
    deadlines,
    recentNotes,
  },
};

fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2) + '\n');
NODE_EOF

exit 0
