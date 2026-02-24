import type { Meta, StoryObj } from "@storybook/react";
import { ScenePacingPanel } from "@/components/game/ScenePacingPanel";
import type { ScenePacingState } from "@/hooks/use-scene-pacing";

const meta: Meta<typeof ScenePacingPanel> = {
  title: "4 Game/Situation/ScenePacingPanel",
  component: ScenePacingPanel,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof ScenePacingPanel>;

const basePacing: ScenePacingState = {
  status: "good",
  sceneType: "exploration",
  messageCount: 12,
  avgResponseTime: 2500,
  suggestions: [],
};

export const GoodPacing: Story = {
  args: {
    pacing: { ...basePacing },
  },
};

export const Dragging: Story = {
  args: {
    pacing: {
      ...basePacing,
      status: "dragging",
      sceneType: "social",
      messageCount: 35,
      avgResponseTime: 8000,
      suggestions: ["Consider introducing a complication", "Cut to a new scene"],
    },
  },
};

export const Rushed: Story = {
  args: {
    pacing: {
      ...basePacing,
      status: "rushed",
      sceneType: "combat",
      messageCount: 3,
      avgResponseTime: 800,
      suggestions: ["Slow down to describe the environment", "Add sensory details"],
    },
  },
};

export const CombatScene: Story = {
  args: {
    pacing: {
      ...basePacing,
      sceneType: "combat",
      messageCount: 8,
    },
  },
};

export const ExplorationScene: Story = {
  args: {
    pacing: {
      ...basePacing,
      sceneType: "exploration",
      messageCount: 18,
    },
  },
};
