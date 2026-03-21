-- Push Subscriptions Schema
-- NOTE: This app uses Payload CMS (SQLite adapter) which manages its own schema.
-- The PushSubscriptions Payload collection (src/collections/PushSubscriptions.ts)
-- generates the equivalent table automatically via Payload's ORM.
-- This file is provided for reference / PostgreSQL migration if the DB is ever migrated.

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  auth_key VARCHAR(255) NOT NULL,
  p256dh_key VARCHAR(255) NOT NULL,
  expires_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  last_accessed_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT push_subscriptions_user_endpoint_unique UNIQUE(user_id, endpoint_hash),
  CONSTRAINT push_subscriptions_endpoint_https CHECK (endpoint LIKE 'https://%'),
  CONSTRAINT push_subscriptions_auth_key_format CHECK (auth_key ~ '^[A-Za-z0-9_-]+$'),
  CONSTRAINT push_subscriptions_p256dh_key_format CHECK (p256dh_key ~ '^[A-Za-z0-9_-]+$'),
  CONSTRAINT push_subscriptions_endpoint_hash_format CHECK (endpoint_hash ~ '^[a-f0-9]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions ON push_subscriptions(user_id, expires_at DESC NULLS FIRST);
CREATE INDEX IF NOT EXISTS idx_endpoint_lookup ON push_subscriptions(endpoint_hash);
CREATE INDEX IF NOT EXISTS idx_expiry_cleanup ON push_subscriptions(expires_at DESC NULLS LAST);
