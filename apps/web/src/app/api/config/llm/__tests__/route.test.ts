/**
 * Integration tests for /api/config/llm — POST/GET roundtrip of the
 * server-side ConnectionsConfig mirror.
 *
 * Uses a real on-disk file via $RPG_MCP_DATA_DIR pointing at a tmpdir.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, existsSync, statSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { GET, POST } from "../route";
import { resetConnectionsCache } from "@mythxengine/agents/config";

describe("/api/config/llm", () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), "rpg-api-llm-test-"));
    // Stub only the env var we care about so vi can restore it cleanly via
    // unstubAllEnvs(). Replacing the whole process.env reference can leak
    // mutations across files in shared workers.
    vi.stubEnv("RPG_MCP_DATA_DIR", dataDir);
    resetConnectionsCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetConnectionsCache();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("GET returns null when no config exists", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it("POST persists a valid config and GET returns it", async () => {
    const config = {
      version: 1 as const,
      connections: [
        {
          id: "c1",
          kind: "anthropic" as const,
          name: "Test",
          apiKey: "sk-test",
          availableModels: ["claude-opus-4-7"],
          enabled: true,
        },
      ],
      assignment: {
        tiers: { smart: { connectionId: "c1", modelId: "claude-opus-4-7" } },
        roles: {},
      },
    };

    const postRes = await POST(
      new Request("http://localhost/api/config/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      })
    );
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toMatchObject({ ok: true });

    // File should exist with 0o600 perms
    const path = join(dataDir, "llm-connections.json");
    expect(existsSync(path)).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(0o600);

    const getRes = await GET();
    const loaded = await getRes.json();
    expect(loaded.connections[0].id).toBe("c1");
    expect(loaded.assignment.tiers.smart.modelId).toBe("claude-opus-4-7");
  });

  it("POST rejects invalid JSON", async () => {
    const res = await POST(
      new Request("http://localhost/api/config/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "not json{",
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid JSON" });
  });

  it("POST rejects schema-invalid payloads", async () => {
    // openai-compatible without baseUrl is the regression case from the
    // discriminated-union fix — must 400.
    const res = await POST(
      new Request("http://localhost/api/config/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: 1,
          connections: [
            {
              id: "bad",
              kind: "openai-compatible",
              name: "No URL",
              apiKey: "sk",
              availableModels: ["m"],
              enabled: true,
            },
          ],
          assignment: { tiers: {}, roles: {} },
        }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid ConnectionsConfig");
    expect(body.issues).toBeTruthy();
  });
});
