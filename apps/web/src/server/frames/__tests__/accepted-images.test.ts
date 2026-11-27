import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { issueSessionToken, SESSION_COOKIE_NAME } from "../../../lib/session-token";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { resolveWorldImage, resolveWorldImages } from "@mythxengine/worlds";
import { generateSceneImageTool } from "@mythxengine/tools";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LocationPage } from "../../../components/world-browser/pages/LocationPage";
import { rmSync } from "node:fs";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-accepted-images-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});
vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
const { getSessionManager, getWorldPackManager, getWorldMediaManager, createSqliteToolContext } =
  await import("../../../lib/sqlite-tool-context");
const { GET: entitiesGET } = await import("../../../app/api/worlds/[worldId]/entities/route");
const { GET: archetypesGET } = await import("../../../app/api/worlds/[worldId]/archetypes/route");
const { GET: historyGET } =
  await import("../../../app/api/sessions/[sessionId]/frame/history/route");
const { projectGameFrame } = await import("../project");
const { rebuildOpeningFraming } = await import("../../../lib/lifecycle/on-session-start");

let serial = 0;
let worldId: string;
let sessionId: string;
beforeEach(() => {
  worldId = `world-${++serial}`;
  sessionId = `session-${serial}`;
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});
const subjects = [
  { type: "npcs", singular: "npc", id: "captain", role: "portrait" },
  { type: "archetypes", singular: "archetype", id: "scout", role: "portrait" },
  { type: "locations", singular: "location", id: "harbor", role: "scene" },
] as const;

async function setup(bundled: boolean) {
  const pack = Object.fromEntries(
    subjects.map((subject) => [
      subject.type,
      {
        [subject.id]: {
          id: subject.id,
          name: subject.id,
          ...(bundled
            ? { images: { [subject.role]: { url: `/bundled-${subject.id}.png`, alt: subject.id } } }
            : {}),
        },
      },
    ])
  );
  await getWorldPackManager().save(worldId, { meta: { name: "Harbor" }, ...pack });
  const session = createEmptySession(sessionId, "Accepted image fixture");
  session.worldPackId = worldId;
  session.currentLocationId = "harbor";
  await getSessionManager().create(session);
}

async function stage(label: string) {
  const manager = getWorldMediaManager();
  for (const subject of subjects) {
    await manager.saveAsPending(
      worldId,
      {
        id: `${label}-${subject.id}`,
        filename: `${label}-${subject.id}.png`,
        entityType: subject.singular,
        entityId: subject.id,
        role: subject.role,
        mimeType: "image/png",
        createdAt: "2026-09-13T00:00:00.000Z",
      },
      Buffer.from(label)
    );
  }
}
async function currentImages() {
  const results: Record<string, string | undefined> = {};
  for (const subject of subjects) {
    const response = await entitiesGET(new Request(`http://test/entities?type=${subject.type}`), {
      params: Promise.resolve({ worldId }),
    });
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      entities: Record<string, { images?: Record<string, { url?: string }> }>;
    };
    results[subject.id] = data.entities[subject.id].images?.[subject.role]?.url;
  }
  const wizard = await archetypesGET(new Request("http://test/archetypes"), {
    params: Promise.resolve({ worldId }),
  });
  const data = (await wizard.json()) as { archetypes: Array<{ imageUrl?: string }> };
  results.wizard = data.archetypes[0].imageUrl;
  results.frame = (await projectGameFrame(sessionId))?.image.url ?? undefined;
  const session = (await getSessionManager().get(sessionId))!;
  results.opening = (
    await rebuildOpeningFraming(createSqliteToolContext(), { worldPackId: worldId, session })
  )?.sceneCard.imageUrl;
  return results;
}
function expected(label: string, bundled = false) {
  const url = (id: string) =>
    bundled ? `/bundled-${id}.png` : `/api/media/world/${worldId}/${label}-${id}.png`;
  return {
    captain: url("captain"),
    scout: url("scout"),
    harbor: url("harbor"),
    wizard: url("scout"),
    frame: url("harbor"),
    opening: url("harbor"),
  };
}

describe("accepted image reads through real world/session storage", () => {
  it.each([false, true])(
    "excludes previews and agrees after approval, discard, and reload (bundled=%s)",
    async (bundled) => {
      await setup(bundled);
      const initial = bundled
        ? expected("", true)
        : {
            captain: undefined,
            scout: undefined,
            harbor: undefined,
            wizard: undefined,
            frame: undefined,
            opening: undefined,
          };
      expect(await currentImages()).toEqual(initial);
      // Store the pre-approval beat: reload must refresh accepted art without
      // changing the immutable image reference in historical frames.
      const original = (await projectGameFrame(sessionId, { turn: 1 }))!;
      const session = (await getSessionManager().get(sessionId))!;
      session.worldState = { ...session.worldState, lastFrame: original, frameHistory: [original] };
      await getSessionManager().save(session);

      await stage("first-preview");
      expect(await currentImages()).toEqual(initial);
      const manager = getWorldMediaManager();
      expect((await manager.getPending(worldId, "npc", "captain", "portrait"))?.filename).toBe(
        "first-preview-captain.png"
      );
      expect(await manager.listByEntity(worldId, "npc", "captain")).toEqual([]);
      expect(
        await manager.listByEntity(worldId, "npc", "captain", { includePending: true })
      ).toHaveLength(1);
      for (const subject of subjects)
        await manager.discardPending(worldId, subject.singular, subject.id, subject.role);
      expect(await currentImages()).toEqual(initial);

      await stage("accepted");
      for (const subject of subjects)
        await manager.promotePending(worldId, subject.singular, subject.id, subject.role);
      expect(await currentImages()).toEqual(expected("accepted"));
      expect(await currentImages()).toEqual(expected("accepted")); // Independent refetch/reload.
      const history = await historyGET(await sessionRequest("http://test/history", sessionId), {
        params: Promise.resolve({ sessionId }),
      });
      const { frames } = (await history.json()) as { frames: GameFrame[] };
      expect(frames[0].image).toEqual(original.image);

      await stage("unapproved");
      expect(await currentImages()).toEqual(expected("accepted"));
      for (const subject of subjects)
        await manager.discardPending(worldId, subject.singular, subject.id, subject.role);
      expect(await currentImages()).toEqual(expected("accepted"));

      await stage("replacement");
      for (const subject of subjects)
        await manager.promotePending(worldId, subject.singular, subject.id, subject.role);
      expect(await currentImages()).toEqual(expected("replacement"));
      const historyAfterReplacement = await historyGET(
        await sessionRequest("http://test/history", sessionId),
        {
          params: Promise.resolve({ sessionId }),
        }
      );
      const afterReplacement = (await historyAfterReplacement.json()) as { frames: GameFrame[] };
      expect(afterReplacement.frames[0].image).toEqual(original.image);
    }
  );

  it("runtime cache chooses the latest accepted role while ignoring a newer preview", async () => {
    await setup(false);
    const manager = getWorldMediaManager();
    for (const label of ["old", "new"]) {
      await manager.save(
        worldId,
        {
          id: label,
          filename: `${label}.png`,
          entityType: "location",
          entityId: "harbor",
          role: "scene",
          mimeType: "image/png",
          createdAt: "2026-09-13T00:00:00.000Z",
        },
        Buffer.from(label)
      );
    }
    await stage("preview");
    const result = await generateSceneImageTool.handler(
      { sessionId, locationId: "harbor" },
      createSqliteToolContext()
    );
    expect(result.imageUrl).toBe(`/api/media/world/${worldId}/new.png`);
    expect((await projectGameFrame(sessionId))?.image.url).toBe(result.imageUrl);
  });
});

describe("shared role and source precedence", () => {
  const media = [
    { id: "first", filename: "first.png", role: "scene" },
    { id: "latest", filename: "latest.png", role: "scene" },
    { id: "preview", filename: "preview.png", role: "scene", pending: true },
  ];
  const images = {
    scene: { url: "/scene.png", alt: "Scene" },
    banner: { url: "/banner.png", alt: "Banner" },
    portrait: { url: "/portrait.png", alt: "Portrait" },
  };
  it("latest accepted wins over bundled, but pending never wins", () => {
    expect(resolveWorldImage({ worldId: "pack", media, images, role: "scene" })).toMatchObject({
      source: "accepted",
      image: { url: "/api/media/world/pack/latest.png" },
    });
    expect(resolveWorldImages({ worldId: "pack", media, images }).scene?.url).toBe(
      "/api/media/world/pack/latest.png"
    );
    expect(
      resolveWorldImage({ worldId: "pack", media: [media[2]], role: "scene" })
    ).toBeUndefined();
  });
  it("uses documented role preference before fallback, never an arbitrary unrelated role", () => {
    expect(resolveWorldImage({ images, role: "scene" })?.image.url).toBe("/scene.png");
    expect(
      resolveWorldImage({
        images: { banner: images.banner, portrait: images.portrait },
        role: "scene",
      })?.image.url
    ).toBe("/banner.png");
    expect(
      resolveWorldImage({ images: { portrait: images.portrait }, role: "scene" })?.image.url
    ).toBe("/portrait.png");
    expect(resolveWorldImage({ images, role: "icon" })?.image.url).toBe("/portrait.png");
    expect(
      resolveWorldImage({
        worldId: "pack",
        images,
        media: [{ id: "fallback", filename: "fallback.png", role: "banner" }],
        role: "scene",
      })?.image.url
    ).toBe("/scene.png");
    expect(
      resolveWorldImage({
        worldId: "pack",
        media: [{ id: "wrong", filename: "wrong.png", role: "token" }],
        role: "scene",
      })
    ).toBeUndefined();
  });

  it("preserves legacy bundled URLs without alt through the compatibility parser", () => {
    const malformed = {
      scene: { url: "/missing-alt.png" },
      banner: { url: 42, alt: "Wrong URL type" },
      portrait: { url: "/valid-portrait.png", alt: "Portrait" },
      custom: { url: "/unknown-role.png", alt: "Unknown" },
    };

    expect(resolveWorldImage({ images: malformed, role: "scene", alt: "Harbor" })).toEqual({
      source: "bundled",
      role: "scene",
      image: { url: "/missing-alt.png", alt: "Harbor" },
    });
    expect(resolveWorldImages({ images: malformed })).toEqual({
      scene: { url: "/missing-alt.png", alt: "" },
      portrait: { url: "/valid-portrait.png", alt: "Portrait" },
    });
  });
});

it("the location sourcebook uses the same scene-first and portrait fallback policy", () => {
  const scene = renderToStaticMarkup(
    createElement(LocationPage, {
      entity: {
        name: "Harbor",
        images: {
          scene: { url: "/accepted-scene.png", alt: "Scene" },
          banner: { url: "/bundled-banner.png", alt: "Banner" },
        },
      },
    })
  );
  expect(scene).toContain('src="/accepted-scene.png"');
  expect(scene).not.toContain('src="/bundled-banner.png"');
  const fallback = renderToStaticMarkup(
    createElement(LocationPage, {
      entity: { name: "Harbor", images: { portrait: { url: "/portrait.png", alt: "Portrait" } } },
    })
  );
  expect(fallback).toContain('src="/portrait.png"');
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
