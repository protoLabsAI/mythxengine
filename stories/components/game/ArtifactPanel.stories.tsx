import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { UIMessage } from "ai";
import { ArtifactPanel } from "@/components/game/ArtifactPanel";

/**
 * ArtifactPanel displays visual artifacts from the game session.
 *
 * Shows character portraits, scene images (from showPortrait / showSceneImage
 * tool calls), recent dice roll visualizations, expandable inventory changes,
 * and a mini-map placeholder.
 *
 * Defaults to placeholder states when no artifacts are available yet.
 * Wrapped in a GlyphKit PixelWindow frame.
 */
const meta: Meta<typeof ArtifactPanel> = {
  title: "Components/Game/ArtifactPanel",
  component: ArtifactPanel,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)] p-4">
        <div className="h-full max-w-sm mx-auto">
          <Story />
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ArtifactPanel>;

// ─── Helper to build completed tool part messages ────────────────────────────

function makeToolMessage(
  id: string,
  toolName: string,
  args: Record<string, unknown>
): UIMessage {
  return {
    id,
    role: "assistant",
    content: "",
    parts: [
      {
        type: "tool-invocation" as "tool-invocation",
        toolInvocationId: id,
        toolCallId: id,
        toolName,
        state: "output-available" as "output-available",
        input: args,
        output: { ok: true },
      } as unknown as UIMessage["parts"][0],
    ],
  };
}

// ─── Mock Data ───────────────────────────────────────────────────────────────

const portraitMessage = makeToolMessage("portrait-1", "showPortrait", {
  imageUrl: "https://placehold.co/200x200/1a1a2e/d4af37?text=Elara",
  entityName: "Elara the Swift",
  caption: "Level 5 Rogue",
});

const sceneMessage = makeToolMessage("scene-1", "showSceneImage", {
  imageUrl: "https://placehold.co/400x200/0f2027/a8956c?text=Darkwood+Forest",
  entityName: "Darkwood Forest",
  caption: "Ancient trees block out most of the sunlight.",
});

const diceMessage1 = makeToolMessage("dice-1", "showDiceRoll", {
  expression: "1d20+5",
  rolls: [14],
  total: 19,
  critical: null,
});

const diceMessage2 = makeToolMessage("dice-2", "showDiceRoll", {
  expression: "2d6",
  rolls: [4, 6],
  total: 10,
  critical: null,
});

const diceMessage3 = makeToolMessage("dice-3", "showDiceRoll", {
  expression: "1d20",
  rolls: [20],
  total: 20,
  critical: "success",
});

const inventoryGain = makeToolMessage("inv-1", "showInventoryChange", {
  characterName: "Elara",
  itemName: "Iron Sword",
  acquired: true,
  quantity: 1,
});

const inventoryLoss = makeToolMessage("inv-2", "showInventoryChange", {
  characterName: "Elara",
  itemName: "Health Potion",
  acquired: false,
  quantity: 2,
});

const inventoryGold = makeToolMessage("inv-3", "showInventoryChange", {
  characterName: "Elara",
  itemName: "Gold Coins",
  acquired: true,
  quantity: 50,
  currentGold: 150,
});

// ─── Stories ─────────────────────────────────────────────────────────────────

/** Empty state — no artifacts yet, shows placeholders */
export const Empty: Story = {
  args: {
    messages: [],
  },
};

/** Character portrait only */
export const PortraitOnly: Story = {
  name: "Portrait Only",
  args: {
    messages: [portraitMessage],
  },
};

/** Portrait + scene image */
export const PortraitAndScene: Story = {
  name: "Portrait + Scene Image",
  args: {
    messages: [portraitMessage, sceneMessage],
  },
};

/** Dice roll visualizations — last 3 dice rolls */
export const WithDiceRolls: Story = {
  name: "With Dice Rolls",
  args: {
    messages: [portraitMessage, diceMessage1, diceMessage2, diceMessage3],
  },
};

/** Expandable inventory list */
export const WithInventory: Story = {
  name: "With Inventory Changes",
  args: {
    messages: [portraitMessage, inventoryGain, inventoryLoss, inventoryGold],
  },
};

/** Full state — portrait, scene, dice, inventory all present */
export const FullState: Story = {
  name: "Full Combined State",
  args: {
    messages: [
      portraitMessage,
      sceneMessage,
      diceMessage1,
      diceMessage2,
      diceMessage3,
      inventoryGain,
      inventoryLoss,
      inventoryGold,
    ],
  },
};
