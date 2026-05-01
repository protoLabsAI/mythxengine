# Phase 1: SQLite Migration

Add dual database adapter support to allow SQLite for desktop deployments while keeping MongoDB for cloud.

## Overview

PayloadCMS supports multiple database adapters. We'll add conditional adapter selection based on environment variables, allowing the same codebase to run with either MongoDB (cloud) or SQLite (desktop).

## Prerequisites

- PayloadCMS 3.x (current)
- All 6 collections must be SQLite-compatible

## Collection Compatibility Check

| Collection | SQLite Compatible | Notes                                   |
| ---------- | ----------------- | --------------------------------------- |
| Users      | Yes               | Standard fields                         |
| Sessions   | Yes               | JSON fields supported via `jsonb`       |
| Characters | Yes               | JSON fields supported                   |
| Worlds     | Yes               | JSON fields supported                   |
| Messages   | Yes               | Standard fields                         |
| Media      | Yes               | File uploads unchanged (stored on disk) |

**Note**: The only unsupported type is Point/GeoJSON fields, which we don't use.

## Implementation Steps

### Step 1: Add SQLite Dependency

```bash
pnpm --filter @mythxengine/web add @payloadcms/db-sqlite
```

### Step 2: Update Payload Config

**File**: `apps/web/src/payload.config.ts`

```typescript
import { buildConfig } from "payload";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

// Collections
import { Users } from "./collections/Users";
import { Sessions } from "./collections/Sessions";
import { Characters } from "./collections/Characters";
import { Worlds } from "./collections/Worlds";
import { Messages } from "./collections/Messages";
import { Media } from "./collections/Media";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

// Fail fast if PAYLOAD_SECRET is missing in production
const getPayloadSecret = (): string => {
  const secret = process.env.PAYLOAD_SECRET;
  if (secret) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error("PAYLOAD_SECRET environment variable is required in production");
  }

  console.warn("[Payload] Using default secret - set PAYLOAD_SECRET for production");
  return "DEV_ONLY_SECRET_CHANGE_IN_PRODUCTION";
};

/**
 * Get database adapter based on DATABASE_TYPE environment variable.
 * - 'sqlite': Use SQLite (desktop deployments)
 * - 'mongodb' or unset: Use MongoDB (cloud deployments, default)
 */
const getAdapter = () => {
  const dbType = process.env.DATABASE_TYPE;

  if (dbType === "sqlite") {
    // Dynamic import to avoid loading unnecessary adapter
    const { sqliteAdapter } = require("@payloadcms/db-sqlite");
    const dbPath = process.env.DATABASE_URL || "file:./data/rpg-mcp.db";
    console.log(`[Payload] Using SQLite adapter: ${dbPath}`);
    return sqliteAdapter({
      client: { url: dbPath },
    });
  }

  // Default: MongoDB
  const { mongooseAdapter } = require("@payloadcms/db-mongodb");
  const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017/rpg-mcp";
  console.log(
    `[Payload] Using MongoDB adapter: ${mongoUri.replace(/\/\/[^:]+:[^@]+@/, "//***:***@")}`
  );
  return mongooseAdapter({
    url: mongoUri,
  });
};

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: "- RPG MCP",
    },
  },
  collections: [Users, Sessions, Characters, Worlds, Messages, Media],
  editor: lexicalEditor(),
  secret: getPayloadSecret(),
  typescript: {
    outputFile: path.resolve(dirname, "payload-types.ts"),
  },
  db: getAdapter(),
  sharp,
  plugins: [],
});
```

### Step 3: Update Environment Variables

**Desktop `.env`**:

```env
DATABASE_TYPE=sqlite
DATABASE_URL=file:./data/rpg-mcp.db
PAYLOAD_SECRET=your-production-secret-here
```

**Cloud `.env`** (unchanged):

```env
# DATABASE_TYPE not set = MongoDB (default)
MONGODB_URI=mongodb://localhost:27017/rpg-mcp
PAYLOAD_SECRET=your-production-secret-here
```

### Step 4: Create Data Directory

Ensure the data directory exists before startup:

```typescript
// apps/web/src/lib/ensure-data-dir.ts
import fs from "fs";
import path from "path";

export function ensureDataDir(): string {
  const dataDir = process.env.RPG_MCP_DATA_DIR || "./data";
  const absolutePath = path.resolve(dataDir);

  if (!fs.existsSync(absolutePath)) {
    fs.mkdirSync(absolutePath, { recursive: true });
    console.log(`[ensureDataDir] Created data directory: ${absolutePath}`);
  }

  return absolutePath;
}
```

Call this early in the app startup (e.g., in `next.config.ts` or a custom server).

### Step 5: MongoDB to SQLite Migration Script (Optional)

For users migrating existing data from MongoDB to SQLite.

**File**: `apps/web/src/scripts/migrate-mongo-to-sqlite.ts`

```typescript
#!/usr/bin/env tsx
/**
 * Migration script: MongoDB → SQLite
 *
 * Usage:
 *   MONGODB_URI=mongodb://... DATABASE_URL=file:./data/rpg-mcp.db tsx migrate-mongo-to-sqlite.ts
 */

import { MongoClient } from "mongodb";
import Database from "better-sqlite3";
import { getPayload } from "payload";
import config from "../payload.config";

const COLLECTIONS = ["users", "sessions", "characters", "worlds", "messages", "media"];

async function exportMongoDB(mongoUri: string): Promise<Map<string, any[]>> {
  const client = new MongoClient(mongoUri);
  const data = new Map<string, any[]>();

  try {
    await client.connect();
    const db = client.db();

    for (const collection of COLLECTIONS) {
      const docs = await db.collection(collection).find({}).toArray();
      data.set(collection, docs);
      console.log(`[Export] ${collection}: ${docs.length} documents`);
    }
  } finally {
    await client.close();
  }

  return data;
}

async function importToPayloadSQLite(data: Map<string, any[]>) {
  // Initialize Payload with SQLite
  process.env.DATABASE_TYPE = "sqlite";
  const payload = await getPayload({ config });

  for (const [collection, docs] of data) {
    console.log(`[Import] ${collection}: importing ${docs.length} documents...`);

    for (const doc of docs) {
      // Remove MongoDB-specific fields
      const { _id, __v, ...cleanDoc } = doc;

      try {
        await payload.create({
          collection: collection as any,
          data: cleanDoc,
          // Preserve original IDs if possible
          ...(doc.id ? { id: doc.id } : {}),
        });
      } catch (error) {
        console.error(`[Import] Failed to import ${collection} doc:`, error);
      }
    }
  }

  console.log("[Import] Migration complete");
}

async function main() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error("MONGODB_URI environment variable required");
    process.exit(1);
  }

  console.log("Starting MongoDB → SQLite migration...\n");

  const data = await exportMongoDB(mongoUri);
  await importToPayloadSQLite(data);
}

main().catch(console.error);
```

## Testing

### Test SQLite Locally

```bash
# Start with SQLite
DATABASE_TYPE=sqlite pnpm --filter @mythxengine/web dev

# Run tests against SQLite
DATABASE_TYPE=sqlite pnpm --filter @mythxengine/web test
```

### Verify All Operations

1. **User CRUD**: Create, read, update, delete users via /admin
2. **Session CRUD**: Create game sessions, add notes
3. **Character CRUD**: Create characters with inventory (JSON fields)
4. **World CRUD**: Load world packs (large JSON blobs)
5. **Messages**: Record chat messages
6. **Media**: Upload images/files

### Performance Comparison

SQLite is typically faster for single-user desktop scenarios:

| Operation        | MongoDB | SQLite |
| ---------------- | ------- | ------ |
| Single read      | ~5ms    | ~1ms   |
| Single write     | ~10ms   | ~2ms   |
| Bulk write (100) | ~50ms   | ~20ms  |

## Rollback Plan

If issues arise, simply remove `DATABASE_TYPE` from environment to revert to MongoDB.

## Files Modified

| File                                              | Change                      |
| ------------------------------------------------- | --------------------------- |
| `apps/web/package.json`                           | Add `@payloadcms/db-sqlite` |
| `apps/web/src/payload.config.ts`                  | Dual adapter support        |
| `apps/web/src/lib/ensure-data-dir.ts`             | Create (new)                |
| `apps/web/src/scripts/migrate-mongo-to-sqlite.ts` | Create (new, optional)      |

## Next Phase

Once SQLite migration is verified, proceed to [Phase 2: In-Process Agents](./phase-2-in-process-agents.md).
