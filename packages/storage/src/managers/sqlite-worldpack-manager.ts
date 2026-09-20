/**
 * SQLite-backed world pack manager
 *
 * Implements IWorldPackManager using a shared SQLite database.
 * Same in-memory cache pattern as FileWorldPackManager.
 */

import { createHash } from "node:crypto";
import type { Database, Statement } from "../sqlite/connection.js";
import type { IWorldPackManager, ReplaceIfUnchangedResult } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";

/** Attempts before `create` gives up on losing id races to other writers. */
const CREATE_ATTEMPTS = 5;

/** Fingerprint of a pack as stored: its compiled JSON text. */
function fingerprintOf(compiled: string): string {
  return createHash("sha256").update(compiled).digest("hex");
}

/** Indexed columns stored alongside the compiled blob. */
function indexedColumns(packId: string, pack: unknown) {
  const wcp = pack as WorldContentPack;
  return {
    name: wcp?.meta?.name ?? packId,
    tagline: wcp?.meta?.tagline ?? null,
    tier: ((wcp?.meta as Record<string, unknown>)?.tier as string) ?? "medium",
  };
}

export class SqliteWorldPackManager implements IWorldPackManager {
  private cache = new Map<string, WorldContentPack>();
  private db: Database;
  private stmts: {
    get: Statement;
    exists: Statement;
    insert: Statement;
    update: Statement;
    upsert: Statement;
    del: Statement;
    list: Statement;
  };

  constructor(db: Database) {
    this.db = db;
    this.stmts = {
      get: db.prepare("SELECT compiled FROM world_packs WHERE id = ?"),
      exists: db.prepare("SELECT 1 FROM world_packs WHERE id = ?"),
      insert: db.prepare(`
        INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `),
      // Like every other compiled write, bumps compiled_version (queries.ts).
      update: db.prepare(`
        UPDATE world_packs
        SET name = ?, tagline = ?, tier = ?, compiled = ?, updated_at = ?,
            compiled_version = COALESCE(compiled_version, 0) + 1
        WHERE id = ?
      `),
      // Updating an existing pack touches only the pack's own data. Other
      // writers own the rest of the row: status (generation, publishing)
      // and the licence columns. compiled_version is bumped like every
      // other compiled write, so it never goes backwards (see queries.ts).
      upsert: db.prepare(`
        INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          tagline = excluded.tagline,
          tier = excluded.tier,
          compiled = excluded.compiled,
          updated_at = excluded.updated_at,
          compiled_version = COALESCE(world_packs.compiled_version, 0) + 1
      `),
      del: db.prepare("DELETE FROM world_packs WHERE id = ?"),
      list: db.prepare("SELECT id FROM world_packs ORDER BY updated_at DESC"),
    };
  }

  async get(packId: string): Promise<WorldContentPack | null> {
    const cached = this.cache.get(packId);
    if (cached) return cached;

    const row = this.stmts.get.get(packId) as { compiled: string } | undefined;
    if (!row || !row.compiled) return null;

    const pack = JSON.parse(row.compiled) as WorldContentPack;
    this.cache.set(packId, pack);
    return pack;
  }

  async getSummary(packId: string): Promise<WorldContentPack | null> {
    // For now, returns the full pack (same as file-based impl).
    // The lightweight metadata query is available via queries.ts for API routes.
    return this.get(packId);
  }

  async save(packId: string, pack: unknown): Promise<void> {
    const now = new Date().toISOString();
    const { name, tagline, tier } = indexedColumns(packId, pack);

    this.stmts.upsert.run(packId, name, tagline, tier, "draft", JSON.stringify(pack), now, now);

    this.cache.set(packId, pack as WorldContentPack);
  }

  async create(
    baseId: string,
    build: (packId: string) => unknown
  ): Promise<{ packId: string; fingerprint: string }> {
    // Pick the id and insert in one transaction. The insert is a plain
    // INSERT, so a writer in another process that takes the same id
    // first makes it fail on the primary key rather than be replaced;
    // then pick again.
    const tryCreate = this.db.transaction(() => {
      let packId = baseId;
      for (let n = 2; this.stmts.exists.get(packId) != null; n++) {
        packId = `${baseId}-${n}`;
      }
      const pack = build(packId);
      const { name, tagline, tier } = indexedColumns(packId, pack);
      const compiled = JSON.stringify(pack);
      const now = new Date().toISOString();
      this.stmts.insert.run(packId, name, tagline, tier, "draft", compiled, now, now);
      return { packId, pack, fingerprint: fingerprintOf(compiled) };
    });

    for (let attempt = 1; ; attempt++) {
      try {
        const { packId, pack, fingerprint } = tryCreate();
        this.cache.set(packId, pack as WorldContentPack);
        return { packId, fingerprint };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes("UNIQUE") || attempt >= CREATE_ATTEMPTS) throw err;
      }
    }
  }

  async replaceIfUnchanged(
    packId: string,
    expectedFingerprint: string,
    pack: unknown
  ): Promise<ReplaceIfUnchangedResult> {
    // Read and write in one transaction, from the table rather than the
    // cache: another process (the web app) may have edited the pack, or
    // deleted it and let a different world take the id.
    const result = this.db.transaction((): ReplaceIfUnchangedResult => {
      const row = this.stmts.get.get(packId) as { compiled: string | null } | null | undefined;
      if (row == null) return { status: "missing" };
      if (row.compiled == null || fingerprintOf(row.compiled) !== expectedFingerprint) {
        return { status: "changed" };
      }
      const { name, tagline, tier } = indexedColumns(packId, pack);
      const compiled = JSON.stringify(pack);
      this.stmts.update.run(name, tagline, tier, compiled, new Date().toISOString(), packId);
      return { status: "replaced", fingerprint: fingerprintOf(compiled) };
    })();

    this.cache.delete(packId);
    return result;
  }

  async delete(packId: string): Promise<void> {
    this.cache.delete(packId);
    this.stmts.del.run(packId);
  }

  async list(): Promise<string[]> {
    const rows = this.stmts.list.all() as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  clearCache(): void {
    this.cache.clear();
  }
}
