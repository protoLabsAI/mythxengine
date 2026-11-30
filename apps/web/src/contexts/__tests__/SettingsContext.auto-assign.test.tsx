/**
 * SettingsProvider applies the sole-connection auto-assignment (#1351)
 * once LLM settings are hydrated, and the existing POST effect mirrors
 * the filled tiers to /api/config/llm. Nothing is posted before hydration.
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor, cleanup } from "@testing-library/react";
import type { Connection, ConnectionsConfig } from "@mythxengine/agents/config";
import { SettingsProvider } from "../SettingsContext";

const CLAUDE_CODE: Connection = {
  id: "claude-code",
  kind: "anthropic-oauth",
  name: "Claude Code",
  availableModels: ["claude-opus-4-7", "claude-sonnet-4-6", "claude-haiku-4-5"],
  enabled: true,
};

const SERVER_CONFIG: ConnectionsConfig = {
  version: 1,
  connections: [CLAUDE_CODE],
  assignment: { tiers: {}, roles: {} },
};

type FetchArgs = [input: RequestInfo | URL, init?: RequestInit];

function llmPosts(fetchMock: ReturnType<typeof vi.fn<(...args: FetchArgs) => Promise<Response>>>) {
  return fetchMock.mock.calls
    .filter(([url, init]) => String(url) === "/api/config/llm" && init?.method === "POST")
    .map(([, init]) => JSON.parse(String(init?.body)) as ConnectionsConfig);
}

const FILLED_TIERS = {
  fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" },
  smart: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
  creative: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
};

describe("SettingsProvider sole-connection auto-assign", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("posts the filled tiers after hydrating one connection with an empty assignment", async () => {
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>(async (url, init) => {
      if (String(url) === "/api/config/llm" && !init?.method) {
        return new Response(JSON.stringify(SERVER_CONFIG), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>
    );

    await waitFor(() => {
      const posts = llmPosts(fetchMock);
      expect(posts.at(-1)?.assignment).toEqual({ tiers: FILLED_TIERS, roles: {} });
    });
    // No POST ever carried the empty pre-hydration assignment.
    for (const post of llmPosts(fetchMock)) {
      expect(post.connections).toEqual([CLAUDE_CODE]);
    }
  });

  it("fills tiers for a connection already in localStorage (hydration skips the GET)", async () => {
    localStorage.setItem(
      "rpg-mcp-settings",
      JSON.stringify({ llm: { connections: [CLAUDE_CODE], assignment: { tiers: {}, roles: {} } } })
    );
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>(
      async () => new Response("{}", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(llmPosts(fetchMock).at(-1)?.assignment).toEqual({ tiers: FILLED_TIERS, roles: {} });
    });
  });

  it("posts nothing to /api/config/llm before hydration settles", async () => {
    let resolveGet: ((res: Response) => void) | undefined;
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>((url, init) => {
      if (String(url) === "/api/config/llm" && !init?.method) {
        return new Promise<Response>((resolve) => {
          resolveGet = resolve;
        });
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettingsProvider>
        <div />
      </SettingsProvider>
    );

    // The hydration GET is in flight; the other config mirrors have posted.
    await waitFor(() => expect(resolveGet).toBeDefined());
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/config/imagegen")).toBe(
        true
      )
    );
    expect(llmPosts(fetchMock)).toHaveLength(0);

    resolveGet?.(new Response(JSON.stringify(SERVER_CONFIG), { status: 200 }));
    await waitFor(() => {
      expect(llmPosts(fetchMock).at(-1)?.assignment).toEqual({ tiers: FILLED_TIERS, roles: {} });
    });
  });

  it("loads a stored connection without availableModels/enabled with the schema defaults (#1370)", async () => {
    // Raw localStorage shape: neither `availableModels` nor `enabled`, plus
    // an entry that fails ConnectionSchema and an invalid assignment.
    localStorage.setItem(
      "rpg-mcp-settings",
      JSON.stringify({
        llm: {
          connections: [
            { id: "claude-code", kind: "anthropic-oauth", name: "Claude Code" },
            { id: "broken", kind: "openai-compatible", name: "No baseUrl" },
          ],
          assignment: { tiers: { fast: { connectionId: "" } } },
        },
      })
    );
    const fetchMock = vi.fn<(...args: FetchArgs) => Promise<Response>>(
      async () => new Response("{}", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(() =>
      render(
        <SettingsProvider>
          <div />
        </SettingsProvider>
      )
    ).not.toThrow();

    await waitFor(() => {
      expect(llmPosts(fetchMock).at(-1)).toEqual({
        version: 1,
        connections: [
          {
            id: "claude-code",
            kind: "anthropic-oauth",
            name: "Claude Code",
            availableModels: [],
            enabled: true,
          },
        ],
        assignment: { tiers: {}, roles: {} },
      });
    });
  });
});
