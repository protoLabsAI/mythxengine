/**
 * SQLite-backed world pack manager
 *
 * Implements IWorldPackManager using a shared SQLite database.
 * Same in-memory cache pattern as FileWorldPackManager.
 */

import type { Database, Statement } from "../sqlite/connection.js";
import type { IWorldPackManager } from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";

/** Attempts before `create` gives up on losing id races to other writers. */
const CREATE_ATTEMPTS = 5;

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
    getSummary: Statement;
    exists: Statement;
    insert: Statement;
    upsert: Statement;
    del: Statement;
    list: Statement;
  };

  constructor(db: Database) {
    this.db = db;
    this.stmts = {
      get: db.prepare("SELECT compiled FROM world_packs WHERE id = ?"),
      getSummary: db.prepare(
        "SELECT id, name, tagline, tier, status, created_at, updated_at FROM world_packs WHERE id = ?"
      ),
      exists: db.prepare("SELECT 1 FROM world_packs WHERE id = ?"),
      insert: db.prepare(`
        INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `),
      upsert: db.prepare(`
        INSERT OR REPLACE INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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

    // Check if row exists for created_at preservation
    const existing = this.stmts.getSummary.get(packId) as { created_at: string } | undefined;
    const createdAt = existing?.created_at ?? now;

    this.stmts.upsert.run(
      packId,
      name,
      tagline,
      tier,
      "draft",
      JSON.stringify(pack),
      createdAt,
      now
    );

    this.cache.set(packId, pack as WorldContentPack);
  }

  async create(baseId: string, build: (packId: string) => unknown): Promise<string> {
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
      const now = new Date().toISOString();
      this.stmts.insert.run(packId, name, tagline, tier, "draft", JSON.stringify(pack), now, now);
      return { packId, pack };
    });

    for (let attempt = 1; ; attempt++) {
      try {
        const { packId, pack } = tryCreate();
        this.cache.set(packId, pack as WorldContentPack);
        return packId;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes("UNIQUE") || attempt >= CREATE_ATTEMPTS) throw err;
      }
    }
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
