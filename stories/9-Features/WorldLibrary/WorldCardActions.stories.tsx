import type { Meta, StoryObj } from "@storybook/react";
import React, { useEffect, useRef } from "react";
import { WorldCardActions } from "@/components/world-library/WorldCardActions";

/**
 * WorldCardActions — per-card action menu (⋮ → Duplicate / Delete)
 * for the worlds grid.
 *
 * Wires up to the world-pack-level CRUD endpoints from PR #277:
 * - POST /api/worlds/[worldId]/duplicate
 * - DELETE /api/worlds/[worldId][?cascade=true]
 *
 * Delete UX:
 * 1. First click on Delete fires the API.
 * 2. If the pack has sessions, server returns 409 with a session
 *    preview; the menu switches to "Delete pack + N sessions?"
 * 3. Second click adds ?cascade=true to actually delete.
 *
 * The session preview text comes from the 409 body so the user sees
 * the real total, not a guess.
 */
const meta: Meta<typeof WorldCardActions> = {
  title: "9 Features/WorldLibrary/WorldCardActions",
  component: WorldCardActions,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Per-card action menu (⋮) with Duplicate + Delete. Cascade-confirm UX when a delete is blocked by sessions.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof WorldCardActions>;

// ─── Fetch mocking ────────────────────────────────────────────────

interface MockResponse {
  status?: number;
  body?: unknown;
  delayMs?: number;
}

interface MockFetchConfig {
  [matcher: string]: MockResponse;
}

function withMockedFetch(
  Story: React.ComponentType,
  context: { parameters: { mockFetch?: MockFetchConfig } }
) {
  const config = context.parameters.mockFetch ?? {};
  const originalRef = useRef<typeof window.fetch | null>(null);

  useEffect(() => {
    originalRef.current = window.fetch;
    window.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      for (const [matcher, mock] of Object.entries(config)) {
        if (url.includes(matcher)) {
          if (mock.delayMs) await new Promise((r) => setTimeout(r, mock.delayMs));
          return new Response(JSON.stringify(mock.body ?? {}), {
            status: mock.status ?? 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
      return new Response("{}", { status: 200 });
    }) as typeof window.fetch;

    return () => {
      if (originalRef.current) window.fetch = originalRef.current;
    };
  }, [config]);

  return <Story />;
}

// ─── Stories ──────────────────────────────────────────────────────

const baseArgs = {
  worldId: "twilight-compact",
  worldName: "The Twilight Compact",
  onMutated: () => console.log("mutated"),
};

/**
 * Default — closed kebab menu. Click ⋮ to expand the Duplicate /
 * Delete options.
 */
export const Default: Story = {
  decorators: [withMockedFetch],
  args: baseArgs,
};

/**
 * Cascade-confirm prompt — Delete returns 409 because the pack has 7
 * active sessions. Menu switches to "Delete pack + 7 sessions?" —
 * second click fires the cascade delete.
 *
 * Expand the menu, click Delete to trigger the 409 → confirm prompt.
 */
export const CascadeConfirm: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      // First DELETE (no ?cascade=true) returns 409 with session count
      "/api/worlds/twilight-compact": {
        status: 409,
        body: {
          error: "Pack has active sessions. Use ?cascade=true to remove them.",
          sessionCount: 7,
        },
      },
    } satisfies MockFetchConfig,
  },
  args: baseArgs,
};

/**
 * Delete error — server returns 500. Error text surfaces inline in
 * the menu, doesn't auto-dismiss.
 */
export const DeleteError: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/api/worlds/twilight-compact": {
        status: 500,
        body: { error: "Could not delete pack — manifest is locked by another process." },
      },
    } satisfies MockFetchConfig,
  },
  args: baseArgs,
};

/**
 * Slow duplicate — POST takes 2.5 seconds, demonstrating the busy
 * state (action item shows loading hint).
 */
export const SlowDuplicate: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/duplicate": {
        body: { id: "twilight-compact-copy" },
        delayMs: 2500,
      },
    } satisfies MockFetchConfig,
  },
  args: baseArgs,
};
