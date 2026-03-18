#!/usr/bin/env bash
# RPG MCP Statusline
# Queries the most recently updated session and displays:
#   session name | lead character HP | game time | active clock count
# Must complete in under 1 second.

DATA_DIR="${RPG_MCP_DATA_DIR:-./data}"

# Find the most recently modified session file
SESSION_FILE=$(ls -t "$DATA_DIR"/*.session.json 2>/dev/null | head -1)

if [[ -z "$SESSION_FILE" ]]; then
  exit 0
fi

RPG_SESSION_FILE="$SESSION_FILE" node --input-type=module << 'EOF'
import { readFileSync } from 'fs';

const file = process.env.RPG_SESSION_FILE;
try {
  const session = JSON.parse(readFileSync(file, 'utf8'));

  const name = session.metadata?.name ?? 'Unknown Session';

  // Lead character: first character in the record
  const chars = Object.values(session.characters ?? {});
  const lead = chars[0];
  const hpStr = lead ? `${lead.name} ${lead.hp.current}/${lead.hp.max}hp` : null;

  // Game time
  const t = session.gameTime;
  const timeStr = t
    ? `Day ${t.day} ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`
    : null;

  // Active clocks (non-paused)
  const clocks = (session.activeClocks ?? []).filter(c => !c.paused).length;
  const clockStr = clocks > 0 ? `${clocks} clock${clocks === 1 ? '' : 's'}` : null;

  const parts = [name, hpStr, timeStr, clockStr].filter(Boolean);
  if (parts.length > 0) {
    process.stdout.write(parts.join(' | ') + '\n');
  }
} catch {
  // Silent failure — no statusline when session unreadable
}
EOF
