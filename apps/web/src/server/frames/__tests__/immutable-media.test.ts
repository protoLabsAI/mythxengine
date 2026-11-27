import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "../../../lib/session-token";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { closeSqliteConnections, FileMediaManager } from "@mythxengine/storage";
import { generateSceneImageTool, generateWorldImagesTool } from "@mythxengine/tools";
import { NextRequest } from "next/server";
import { rmSync } from "node:fs";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-immutable-images-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    config: {
      imagesApi: { url: "http://images.test", apiKey: "test", model: "test" },
      pixelgenUrl: null as string | null,
      steps: 6,
      cfgScale: 2,
      pixelCleanup: false,
      upscaleFactor: 2,
    },
  };
});
vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("../../imagegen-config", () => ({ getRuntimeImageGenConfig: () => fixture.config }));

const { getSessionManager, getWorldPackManager, getWorldMediaManager, createSqliteToolContext } =
  await import("../../../lib/sqlite-tool-context");
const { generateEntityImage, uploadEntityImage } = await import("../../../lib/entity-image-gen");
const { getDb } = await import("@mythxengine/storage");
const { projectGameFrame } = await import("../project");
const { GET: historyGET } =
  await import("../../../app/api/sessions/[sessionId]/frame/history/route");
const { GET: worldGET } = await import("../../../app/api/media/world/[packId]/[filename]/route");
const { GET: sessionGET } = await import("../../../app/api/media/[sessionId]/[filename]/route");
const { startImageGenHandler } = await import("../../imagegen/handler");
const { MemoryEventBusProvider } = await import("../../eventBus");

let serial = 0;
let worldId: string;
let sessionId: string;
let generated: Buffer[];

function fakePng(serial: number, width = 64, height = 64): Buffer {
  const data = Buffer.alloc(25);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write("IHDR", 12, "ascii");
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  data[24] = serial;
  return data;
}

beforeEach(async () => {
  worldId = `world-${++serial}`;
  sessionId = `session-${serial}`;
  generated = [];
  fixture.config.pixelgenUrl = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const bytes = fakePng(generated.length);
      generated.push(bytes);
      // Images API responses contain no effective seed metadata.
      return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
    })
  );
  await getWorldPackManager().save(worldId, {
    meta: { name: "Harbor" },
    locations: { harbor: { id: "harbor", name: "Harbor", description: "Old docks" } },
  });
  const session = createEmptySession(sessionId, "Media history fixture");
  session.worldPackId = worldId;
  session.currentLocationId = "harbor";
  await getSessionManager().create(session);
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

async function readPublic(url: string) {
  const filename = url.split("/").at(-1)!;
  const request = new NextRequest(`http://test${url}`);
  const response = url.startsWith("/api/media/world/")
    ? await worldGET(request, { params: Promise.resolve({ packId: worldId, filename }) })
    : await sessionGET(request, { params: Promise.resolve({ sessionId, filename }) });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  return Buffer.from(await response.arrayBuffer());
}

async function remember(url: string) {
  const frame = (await projectGameFrame(sessionId, { turn: 1 }))!;
  frame.image = { status: "ready", url };
  const session = (await getSessionManager().get(sessionId))!;
  session.worldState = { ...session.worldState, frameHistory: [frame], lastFrame: frame };
  await getSessionManager().save(session);
}
async function readRemembered() {
  const response = await historyGET(await sessionRequest("http://test/history", sessionId), {
    params: Promise.resolve({ sessionId }),
  });
  const { frames } = (await response.json()) as { frames: GameFrame[] };
  expect(frames).toHaveLength(1);
  return readPublic(frames[0].image.url!);
}

describe("immutable image URLs through real generation, SQLite history, and HTTP reads", () => {
  it("retains seed-unknown accepted bytes across preview replacement, discard, promote, upload, and deletion", async () => {
    const worldMedia = getWorldMediaManager();
    const input = {
      worldId,
      entityType: "locations" as const,
      entityId: "harbor",
      db: getDb(fixture.dbPath),
      worldMedia,
    };
    const accepted = await generateEntityImage(input);
    await remember(accepted.imageUrl);
    const preview = await generateEntityImage({ ...input, pending: true });
    expect([accepted.seed, preview.seed]).toEqual([null, null]);
    expect(preview.imageUrl).not.toBe(accepted.imageUrl);
    expect(await readPublic(accepted.imageUrl)).toEqual(generated[0]);
    expect(await readPublic(preview.imageUrl)).toEqual(generated[1]);
    await worldMedia.discardPending(worldId, "location", "harbor", "scene");
    expect(await readRemembered()).toEqual(generated[0]);
    const supersededPreview = await generateEntityImage({ ...input, pending: true });
    const replacement = await generateEntityImage({ ...input, pending: true });
    await worldMedia.promotePending(worldId, "location", "harbor", "scene");
    expect(await readRemembered()).toEqual(generated[0]);
    expect(await readPublic(supersededPreview.imageUrl)).toEqual(generated[2]);
    expect(await readPublic(replacement.imageUrl)).toEqual(generated[3]);
    const current = await generateEntityImage(input);
    expect(
      new Set([
        accepted.imageUrl,
        preview.imageUrl,
        supersededPreview.imageUrl,
        replacement.imageUrl,
        current.imageUrl,
      ]).size
    ).toBe(5);
    const uploaded = await uploadEntityImage({
      ...input,
      imageBuffer: Buffer.from("uploaded"),
      mimeType: "image/png",
    });
    expect(await readPublic(uploaded.imageUrl)).toEqual(Buffer.from("uploaded"));
    expect(await worldMedia.listByEntity(worldId, "location", "harbor")).toEqual([
      expect.objectContaining({ id: uploaded.mediaId }),
    ]);
    await worldMedia.delete(worldId, uploaded.mediaId);
    expect(await worldMedia.listByEntity(worldId, "location", "harbor")).toEqual([]);
    expect(await readRemembered()).toEqual(generated[0]);
    expect(await readPublic(current.imageUrl)).toEqual(generated[4]);
    expect(await readPublic(uploaded.imageUrl)).toEqual(Buffer.from("uploaded"));
  });

  it.each([false, true])(
    "shared generation keeps seed-unknown URLs immutable (world=%s)",
    async (world) => {
      const params = {
        sessionId,
        prompt: "Harbor",
        ...(world ? { locationId: "harbor" } : {}),
      };
      const ctx = createSqliteToolContext();
      ctx.imageGen = () => fixture.config;
      ctx.sessionMedia = new FileMediaManager(fixture.directory);
      const first = await generateSceneImageTool.handler(params, ctx);
      await remember(first.imageUrl!);
      if (world) {
        const current = await getWorldMediaManager().listByEntity(worldId, "location", "harbor");
        await getWorldMediaManager().delete(worldId, current[0].id);
      }
      const second = await generateSceneImageTool.handler(params, ctx);
      expect(generated).toHaveLength(2);
      expect(second.imageUrl).not.toBe(first.imageUrl);
      expect(await readRemembered()).toEqual(generated[0]);
      expect(await readPublic(second.imageUrl!)).toEqual(generated[1]);
    }
  );

  it("bulk world regeneration never derives asset identity from the random seed", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      const ctx = createSqliteToolContext();
      ctx.imageGen = () => fixture.config;
      const first = await generateWorldImagesTool.handler(
        { packId: worldId, entityTypes: ["location"] },
        ctx
      );
      expect(first.generated).toBe(1);
      const originalUrl = first.details[0].imageUrl!;
      await remember(originalUrl);
      const selected = await getWorldMediaManager().listByEntity(worldId, "location", "harbor");
      await getWorldMediaManager().delete(worldId, selected[0].id);
      const second = await generateWorldImagesTool.handler(
        { packId: worldId, entityTypes: ["location"] },
        ctx
      );
      expect(second.generated).toBe(1);
      expect(second.details[0].imageUrl).not.toBe(originalUrl);
      expect(await readRemembered()).toEqual(generated[0]);
      expect(await readPublic(second.details[0].imageUrl!)).toEqual(generated[1]);
    } finally {
      random.mockRestore();
    }
  });

  it.each([false, true])(
    "event-bus generation uses fresh assets for distinct jobs (world=%s)",
    async (world) => {
      fixture.config.pixelgenUrl = "http://pixelgen.test";
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          const bytes = fakePng(generated.length);
          generated.push(bytes);
          return new Response(new Uint8Array(bytes), {
            headers: { "X-Seed": "0", "Content-Type": "image/png" },
          });
        })
      );
      const bus = new MemoryEventBusProvider();
      const unsubscribe = startImageGenHandler(bus);
      let requestNumber = 0;
      async function request() {
        const requestId = `immutable-media-${world ? "world" : "session"}-${requestNumber++}`;
        const result = new Promise<string>((resolve, reject) => {
          const stop = bus.subscribe(`imagegen:${requestId}:progress`, (event) => {
            if (event.type === "IMAGEGEN_COMPLETE") {
              stop();
              resolve((event.payload as { imageUrl: string }).imageUrl);
            } else if (event.type === "IMAGEGEN_ERROR") {
              stop();
              reject(new Error(JSON.stringify(event.payload)));
            }
          });
        });
        bus.publish("imagegen:requests", {
          id: requestId,
          type: "IMAGEGEN_REQUEST",
          channel: "imagegen:requests",
          timestamp: Date.now(),
          source: { type: "client", role: "player" },
          sessionId,
          payload: {
            requestId,
            sessionId,
            prompt: "Harbor",
            width: 64,
            height: 64,
            seed: 0,
            quality: "standard",
            ...(world
              ? {
                  worldPackId: worldId,
                  entityId: "harbor",
                  entityType: "location",
                  imageRole: "scene",
                }
              : {}),
          },
        });
        return result;
      }
      try {
        const first = await request();
        await remember(first);
        const second = await request();
        expect(second).not.toBe(first);
        expect(await readRemembered()).toEqual(generated[0]);
        expect(await readPublic(second)).toEqual(generated[1]);
      } finally {
        unsubscribe();
        await bus.close();
      }
    }
  );
});

/** A request carrying `sessionId`'s identity cookie — GET /frame/history requires one. */
async function sessionRequest(url: string, sessionId: string): Promise<Request> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return new Request(url, { headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` } });
}
