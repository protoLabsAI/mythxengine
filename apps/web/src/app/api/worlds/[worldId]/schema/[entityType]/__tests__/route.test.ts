/**
 * Integration test for the entity-schema route.
 *
 * Exposes the canonical Zod schema for an entity type as JSON Schema so
 * the UI can introspect the same shape the PATCH/POST routes validate
 * against. Verifies:
 *   - 400 when the entity type is unknown
 *   - 200 with the JSON Schema for each of the 10 supported types
 *   - Cache-Control set so CDNs can serve repeat requests cheaply
 *   - worldId is path-only — schema doesn't vary per world
 */

import { describe, it, expect } from "vitest";
import { GET } from "../route";
import { ENTITY_TYPES } from "@/lib/world-entities";

async function callGET(worldId: string, entityType: string) {
  return GET(new Request(`http://test/api/worlds/${worldId}/schema/${entityType}`), {
    params: Promise.resolve({ worldId, entityType }),
  });
}

describe("GET /api/worlds/[worldId]/schema/[entityType]", () => {
  it("400s when the entity type is invalid", async () => {
    const res = await callGET("any-world", "kobolds");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/Invalid or missing type/);
    expect(body.received).toBe("kobolds");
  });

  it("returns a JSON Schema object with the entity type label", async () => {
    const res = await callGET("any-world", "npcs");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entityType).toBe("npcs");
    expect(body.schema).toBeTypeOf("object");
    // zod-to-json-schema emits draft-07 by default — title at root or under
    // $ref/definitions depending on options. We named it `npcs` so look
    // for that key in the definitions or as the wrapper title.
    const schema = body.schema as Record<string, unknown>;
    const hasDefinitions = "definitions" in schema && typeof schema.definitions === "object";
    expect(hasDefinitions || "type" in schema).toBe(true);
  });

  it("returns a schema for every supported entity type", async () => {
    // Drives off ENTITY_TYPES so a new entity type added in
    // world-entities.ts automatically expands the assertion surface
    // here — no parallel list to keep in sync.
    for (const t of ENTITY_TYPES) {
      const res = await callGET("any-world", t);
      expect(res.status, `type=${t} should be 200`).toBe(200);
      const body = await res.json();
      expect(body.entityType).toBe(t);
      expect(body.schema).toBeTypeOf("object");
    }
  });

  it("sets a long Cache-Control because schema only changes on deploy", async () => {
    const res = await callGET("any-world", "items");
    const cc = res.headers.get("Cache-Control") ?? "";
    expect(cc).toMatch(/max-age=\d+/);
    expect(cc).toMatch(/immutable/);
  });

  it("ignores worldId — same schema regardless of which world is in the path", async () => {
    const a = await callGET("world-a", "monsters");
    const b = await callGET("world-b", "monsters");
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const bodyA = await a.json();
    const bodyB = await b.json();
    expect(bodyA.schema).toEqual(bodyB.schema);
  });
});
