import type { Meta, StoryObj } from "@storybook/react";
import React, { useEffect, useRef } from "react";
import { CreateWorldDialog } from "@/components/world-library/CreateWorldDialog";

/**
 * CreateWorldDialog — modal form for creating an empty world pack
 * via POST /api/worlds.
 *
 * The server derives the slug-id from `name` and rejects unsluggable
 * inputs (pure emoji, etc.) — those errors surface verbatim from the
 * response. On success the caller navigates the user into the new
 * world's browser to start filling in entities.
 *
 * Stories below stub fetch per-story to drive the success / error /
 * slow-network states without a real backend.
 */
const meta: Meta<typeof CreateWorldDialog> = {
  title: "9 Features/WorldLibrary/CreateWorldDialog",
  component: CreateWorldDialog,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Modal form for creating an empty world pack. Three-tier dropdown (small/medium/large), name + tagline inputs, server-side slug derivation.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof CreateWorldDialog>;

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

/**
 * Default open state — empty form, name field auto-focused. The
 * three-tier dropdown defaults to "medium" (Short campaign).
 */
export const Open: Story = {
  decorators: [withMockedFetch],
  args: {
    open: true,
    onClose: () => console.log("close"),
    onCreated: (id: string) => console.log("created", id),
  },
};

/**
 * Closed — modal mounts but doesn't render. Baseline for mount tests.
 */
export const Closed: Story = {
  decorators: [withMockedFetch],
  args: {
    open: false,
    onClose: () => console.log("close"),
    onCreated: () => {},
  },
};

/**
 * Slow create — POST takes 3 seconds, demonstrating the busy state
 * (button label flips to "Creating...", inputs disabled).
 */
export const SlowCreate: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/api/worlds": {
        body: { id: "the-twilight-compact" },
        delayMs: 3000,
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => console.log("close"),
    onCreated: (id: string) => console.log("created", id),
  },
};

/**
 * Slug error — server rejects with 400 because the name is
 * unsluggable (emoji-only, control chars, etc.). Error message
 * surfaces verbatim from the response under the form.
 */
export const SlugError: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/api/worlds": {
        status: 400,
        body: { error: "Name must contain at least one alphanumeric character to derive a slug." },
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => console.log("close"),
    onCreated: () => {},
  },
};

/**
 * Conflict error — slug collision with an existing pack. Server
 * returns 409. The dialog stays open with the error visible so the
 * user can pick a different name.
 */
export const ConflictError: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/api/worlds": {
        status: 409,
        body: {
          error: "A world named 'The Twilight Compact' already exists. Pick a different name.",
        },
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => console.log("close"),
    onCreated: () => {},
  },
};
