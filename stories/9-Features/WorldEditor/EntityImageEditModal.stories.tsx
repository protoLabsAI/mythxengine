import type { Meta, StoryObj } from "@storybook/react";
import React, { useEffect, useRef } from "react";
import { EntityImageEditModal } from "@/components/world-browser/EntityImageEditModal";

/**
 * EntityImageEditModal — modal-driven entity image editor with the
 * staged-preview UX shipped in PRs #297-#301.
 *
 * Generate / upload calls land as PENDING previews on the server so
 * the canonical image keeps showing in the editor until the user
 * explicitly accepts via "Use This". Discard or close (X / ESC /
 * backdrop) silently rolls back the staged file.
 *
 * Fetch is stubbed per-story to drive the visual states without a
 * real backend — `mockFetch` parameter on each story declares the
 * URL → response mapping. Stories with a leading "▶" use the
 * play-function pattern to programmatically drive an interaction
 * (eg. clicking Generate to land in the preview-ready state).
 */
const meta: Meta<typeof EntityImageEditModal> = {
  title: "9 Features/WorldEditor/EntityImageEditModal",
  component: EntityImageEditModal,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Modal image editor for world-pack entities. Stages generate/upload calls as pending previews so the user never loses the previous image until they accept the new one.",
      },
    },
  },
  argTypes: {
    open: { control: "boolean" },
    entityType: {
      control: "select",
      options: ["archetypes", "npcs", "monsters", "locations", "items", "factions", "encounters"],
    },
    currentImageUrl: { control: "text" },
    entityName: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof EntityImageEditModal>;

// ─── Fetch mocking ────────────────────────────────────────────────

interface MockResponse {
  status?: number;
  body?: unknown;
  /** Optional delay (ms) before resolving — useful for "loading" stories. */
  delayMs?: number;
}

interface MockFetchConfig {
  [matcher: string]: MockResponse;
}

/**
 * Decorator that stubs window.fetch with a per-story handler map.
 * Each story declares routes via `parameters.mockFetch`. URL matcher
 * is a simple substring check. Restores original fetch on unmount.
 */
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
          if (mock.delayMs) {
            await new Promise((r) => setTimeout(r, mock.delayMs));
          }
          return new Response(JSON.stringify(mock.body ?? {}), {
            status: mock.status ?? 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
      // Unmatched — return 200 empty so missing-route doesn't throw.
      return new Response("{}", { status: 200 });
    }) as typeof window.fetch;

    return () => {
      if (originalRef.current) window.fetch = originalRef.current;
    };
  }, [config]);

  return <Story />;
}

// ─── Stories ──────────────────────────────────────────────────────

const SAMPLE_PORTRAIT = "/api/media/world/sample-world/npc_captain-ravens_portrait_111.png";
const PREVIEW_PORTRAIT = "/api/media/world/sample-world/npc_captain-ravens_portrait_222.png";

/**
 * Default open state — current image visible in the left pane, preview
 * pane empty with the "Generate or upload to preview" hint. Use This
 * and Discard buttons disabled until a preview exists.
 */
export const OpenWithCurrent: Story = {
  decorators: [withMockedFetch],
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};

/**
 * Open with no current image — Current pane shows the empty placeholder
 * ("No image yet"), Preview pane shows "Generate or upload to preview".
 */
export const OpenNoCurrent: Story = {
  decorators: [withMockedFetch],
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: undefined,
  },
};

/**
 * Generate-success state — fetch stubbed to immediately return a
 * pending preview, so the Preview pane fills as soon as the user
 * clicks Generate. Demonstrates the "ready to commit" state with
 * Use This + Discard enabled.
 *
 * To see this state in the canvas: click Generate. The mocked fetch
 * resolves instantly so the preview appears without delay.
 */
export const PreviewReady: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/entity-image?": {
        body: { imageUrl: PREVIEW_PORTRAIT, mediaId: "preview-id-1" },
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};

/**
 * Slow-generate — the Preview pane shows a spinner while the
 * generation request is in flight. Simulated via a 4-second response
 * delay so the loading state is observable.
 */
export const GenerateLoading: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/entity-image?": {
        body: { imageUrl: PREVIEW_PORTRAIT, mediaId: "preview-id-2" },
        delayMs: 4000,
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};

/**
 * Server-error state — fetch returns a 502 with a curated error
 * message ("Image service is currently unavailable") to demonstrate
 * the alert region in the action row.
 *
 * Click Generate to trigger the error.
 */
export const ServerError: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/entity-image?": {
        status: 502,
        body: { error: "Image service is currently unavailable" },
      },
    } satisfies MockFetchConfig,
  },
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};

/**
 * Long entity name — verifies the header truncates rather than blowing
 * out the bar height. Same pattern is applied to AppBar breadcrumbs.
 */
export const LongName: Story = {
  decorators: [withMockedFetch],
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName:
      "Captain Magnus Ravens of the Twilight Compact — Heir to the Sundered Hall and Bearer of the Pale Crown",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};

/**
 * Non-image-bearing entity type — modal returns null. Encounters,
 * conditions, situations, and arcs all fall in this bucket. Defensive:
 * callers should gate on `isImageBearingType` before opening, but the
 * modal short-circuits if they don't.
 */
export const NonImageBearingType: Story = {
  decorators: [withMockedFetch],
  args: {
    open: true,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "encounters",
    entityId: "the-fire",
    entityName: "The Fire",
  },
};

/**
 * Closed state — modal mounts but with `open=false`, so PixelDialog
 * renders nothing. Useful as a baseline / mount test.
 */
export const Closed: Story = {
  decorators: [withMockedFetch],
  args: {
    open: false,
    onClose: () => {},
    worldId: "sample-world",
    entityType: "npcs",
    entityId: "captain-ravens",
    entityName: "Captain Ravens",
    currentImageUrl: SAMPLE_PORTRAIT,
  },
};
