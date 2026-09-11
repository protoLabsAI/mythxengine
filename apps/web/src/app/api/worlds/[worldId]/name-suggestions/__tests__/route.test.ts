/**
 * GET /api/worlds/[worldId]/name-suggestions — the model-call policy (#722).
 *
 * A name suggestion gets one model attempt, and a caller that goes away
 * (the solo wizard unmounting) stops the model call instead of leaving it
 * to run out — without that abort being logged as a model failure.
 *
 * @vitest-environment node
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateObject } from "ai";
import { GET } from "../route";

vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("@/lib/ai-provider", () => ({ getModel: vi.fn(() => "fast-model") }));
vi.mock("@/lib/langfuse", () => ({ getTelemetryConfig: () => ({}) }));
vi.mock("@/lib/data-paths", () => ({ DB_PATH: "/unused/mythx.db" }));
vi.mock("@mythxengine/storage", () => ({
  getDb: vi.fn(() => ({})),
  getWorldCompiled: vi.fn(() => null),
}));

const mockGenerateObject = vi.mocked(generateObject);

function get(signal?: AbortSignal): Promise<Response> {
  const request = new Request(
    "http://localhost/api/worlds/amber-coast/name-suggestions?archetypeId=archetype%3Avoid-witch&count=4",
    { signal }
  );
  return GET(request, { params: Promise.resolve({ worldId: "amber-coast" }) });
}

beforeEach(() => {
  mockGenerateObject.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/worlds/[worldId]/name-suggestions", () => {
  it("makes one model attempt and hands it the caller's abort signal", async () => {
    mockGenerateObject.mockResolvedValue({
      object: { names: ["Nyx", " nyx ", "Sable"] },
    } as Awaited<ReturnType<typeof generateObject>>);
    const caller = new AbortController();

    const res = await get(caller.signal);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: ["Nyx", "Sable"] });
    expect(mockGenerateObject).toHaveBeenCalledOnce();
    const [options] = mockGenerateObject.mock.calls[0];
    expect(options).toMatchObject({ maxRetries: 0 });
    const { abortSignal } = options as { abortSignal?: AbortSignal };
    expect(abortSignal?.aborted).toBe(false);
    caller.abort();
    expect(abortSignal?.aborted).toBe(true);
  });

  it("does not log a caller's abort as a model failure", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const caller = new AbortController();
    mockGenerateObject.mockImplementation(async () => {
      caller.abort();
      throw new DOMException("This operation was aborted", "AbortError");
    });

    await get(caller.signal);

    expect(error).not.toHaveBeenCalled();
  });

  it("still logs a real model failure and serves stock names", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGenerateObject.mockRejectedValue(new Error("upstream 529"));

    const res = await get();

    expect(error).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
    const { suggestions } = (await res.json()) as { suggestions: string[] };
    expect(suggestions).toHaveLength(4);
  });
});
