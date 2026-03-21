/**
 * SQLite Schema
 *
 * DDL for the shared MythxEngine database.
 * Called once on first connection via initializeSchema().
 */

import type Database from "better-sqlite3";

const SCHEMA_SQL = `
-- Sessions: game session state
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  world_pack_id TEXT,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_world_pack_id ON sessions(world_pack_id);
CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at);

-- World Packs: generated world content
CREATE TABLE IF NOT EXISTS world_packs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT,
  tier TEXT DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'draft',
  compiled TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_world_packs_status ON world_packs(status);

-- Push Subscriptions: Web Push API
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  endpoint_hash TEXT NOT NULL UNIQUE,
  auth_key TEXT NOT NULL,
  p256dh_key TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_user_id ON push_subscriptions(user_id);

-- Messages: chat history
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  text TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'system',
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id);
`;

/**
 * Initialize all tables and indexes.
 * Safe to call multiple times (uses IF NOT EXISTS).
 */
export function initializeSchema(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
}
