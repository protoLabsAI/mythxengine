import type { Meta, StoryObj } from "@storybook/react";
import React, { useEffect, useRef } from "react";
import { EntityEditor } from "@/components/world-browser/EntityEditor";

/**
 * EntityEditor — schema-aware field editor for world-pack entities.
 *
 * Reads the JSON Schema for the entity type via the `useEntitySchema`
 * hook and renders type-aware widgets:
 * - String → text input
 * - Number → number input with min/max hints
 * - Boolean → toggle
 * - Enum → select dropdown (index-keyed to handle colliding String() values)
 * - Array → list editor (string[] vs object[] both supported)
 * - Object → nested fields
 * - Null → type-selector chip (user picks string / number / boolean
 *   before getting a real editor)
 *
 * Save fires PATCH to /api/worlds/{id}/entities/{id}; Cancel rolls back.
 * Dirty state is exposed via `onDirtyChange` so the parent can prompt
 * before discarding unsaved edits on navigation.
 *
 * Stories below stub the schema fetch via window.fetch so the widgets
 * render without a real backend.
 */
const meta: Meta<typeof EntityEditor> = {
  title: "9 Features/WorldEditor/EntityEditor",
  component: EntityEditor,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Type-aware entity editor. Drives widget choice from the per-type JSON Schema endpoint, with sensible fallbacks for pack-authored extra fields.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof EntityEditor>;

// ─── Fetch mocking ────────────────────────────────────────────────

interface MockResponse {
  status?: number;
  body?: unknown;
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

// ─── Schema fixtures ──────────────────────────────────────────────

/**
 * Helper: build the schema-endpoint response shape the editor expects.
 * Matches what `/api/worlds/[id]/schema/[entityType]` returns —
 * a JSON Schema with definitions[entityType] as the root.
 */
function schemaResponse(
  entityType: string,
  properties: Record<string, unknown>,
  required: string[] = []
) {
  return {
    entityType,
    schema: {
      $ref: `#/definitions/${entityType}`,
      definitions: {
        [entityType]: {
          type: "object",
          properties,
          required,
        },
      },
    },
  };
}

const NPC_SCHEMA = schemaResponse(
  "npcs",
  {
    id: { type: "string", description: "Unique identifier" },
    name: { type: "string", description: "Display name" },
    description: { type: "string", description: "Long-form character notes" },
    attitude: {
      type: "string",
      enum: ["friendly", "neutral", "hostile", "unknown"],
      description: "Default disposition toward the party",
    },
    level: { type: "number", minimum: 1, maximum: 20 },
    isQuestGiver: { type: "boolean" },
  },
  ["id", "name"]
);

// ─── Stories ──────────────────────────────────────────────────────

const sampleNpc = {
  id: "captain-ravens",
  name: "Captain Ravens",
  description: "A weathered sea captain with a peg leg and a parrot.",
  attitude: "neutral",
  level: 7,
  isQuestGiver: true,
};

/**
 * Default — fully populated NPC entity. Demonstrates the spread of
 * widgets the editor produces from a typical schema:
 * - Text inputs for id / name / description
 * - Enum dropdown for attitude
 * - Number input for level
 * - Boolean toggle for isQuestGiver
 */
export const PopulatedNPC: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/npcs": { body: NPC_SCHEMA },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: sampleNpc,
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * Null fields — entity has fields with null values. The editor
 * surfaces a type-selector chip ("Empty: string | number | boolean")
 * so the user can declare intent before typing.
 *
 * Without this, the legacy editor coerced anything typed into a
 * string — a null number field becoming "42" silently broke
 * downstream consumers.
 */
export const NullFields: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/npcs": { body: NPC_SCHEMA },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: {
      id: "captain-ravens",
      name: "Captain Ravens",
      description: null, // → type selector
      goal: null, // → type selector (no schema entry, falls through)
      level: null, // → type selector
    },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * Required fields marked — when a field is in the schema's `required`
 * array, the editor adds a visual marker (asterisk + tooltip).
 * Here, id and name are required.
 */
export const RequiredFieldsMarked: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/npcs": { body: NPC_SCHEMA },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: { id: "captain-ravens", name: "Captain Ravens" },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * Enum widget — attitude is constrained to a 4-value enum. Renders
 * as a select with options keyed by index (handles colliding String()
 * values like enum [1, "1"] without losing user identity).
 */
export const EnumWidget: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/npcs": { body: NPC_SCHEMA },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: { id: "test", name: "Test", attitude: "friendly" },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * No schema — malformed schema response or untyped entity type. The
 * editor falls back to detecting types from the value itself (string
 * value → text input, number value → number input, etc.). Pack-authored
 * extra fields use this path.
 */
export const NoSchema: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/": { body: {} }, // empty schema → fall back to detected types
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "custom-type",
    entity: {
      id: "x",
      title: "Some title",
      count: 5,
      enabled: true,
      tags: ["fantasy", "noir"],
      meta: { author: "ari", year: 1923 },
    },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * Array of strings — common pattern for tags / dialogueHints / etc.
 * Each entry gets its own input + remove button; an Add row appears
 * at the bottom.
 */
export const ArrayOfStrings: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/": { body: {} },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: {
      id: "x",
      name: "X",
      dialogueHints: [
        "Speaks in half-quoted scripture.",
        "Never breaks eye contact.",
        "Ends sentences with proverbs.",
      ],
    },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};

/**
 * Object field — nested object editor. Each leaf field gets the same
 * type-aware widget treatment.
 */
export const NestedObject: Story = {
  decorators: [withMockedFetch],
  parameters: {
    mockFetch: {
      "/schema/": { body: {} },
    } satisfies MockFetchConfig,
  },
  args: {
    worldId: "sample-world",
    entityType: "npcs",
    entity: {
      id: "x",
      name: "X",
      motivation: {
        want: "redemption for past sins",
        fear: "her old crew tracking her down",
        lie: "she's already paid for what she's done",
      },
    },
    onSave: () => console.log("save"),
    onCancel: () => console.log("cancel"),
  },
};
