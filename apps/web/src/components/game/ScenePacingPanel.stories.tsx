import type { Meta, StoryObj } from "@storybook/react";
import { ScenePacingPanel } from "./ScenePacingPanel";

const meta: Meta<typeof ScenePacingPanel> = {
  title: "Game/ScenePacingPanel",
  component: ScenePacingPanel,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ScenePacingPanel>;

export const GoodPacing: Story = {
  args: {
    pacing: {
      sceneType: "investigation",
      pacing: "good",
      minutesInScene: 12,
      playerEnergy: "high",
      suggestions: [],
      recommendation: "Scene is flowing well. Continue at this pace.",
      thresholds: { normal: 20, long: 35 },
      resetTimer: () => console.log("Reset timer"),
    },
  },
};

export const Dragging: Story = {
  args: {
    pacing: {
      sceneType: "conversation",
      pacing: "dragging",
      minutesInScene: 28,
      playerEnergy: "low",
      suggestions: [
        "Introduce a new NPC or event",
        "Move to the next scene",
        "Add a time pressure element",
      ],
      recommendation: "Scene has been running long. Consider a transition.",
      thresholds: { normal: 15, long: 25 },
      resetTimer: () => console.log("Reset timer"),
    },
  },
};

export const Rushed: Story = {
  args: {
    pacing: {
      sceneType: "combat",
      pacing: "rushed",
      minutesInScene: 3,
      playerEnergy: "high",
      suggestions: [
        "Slow down and describe the environment",
        "Give players a moment to plan",
      ],
      recommendation: "Scene is moving quickly. Let players absorb the moment.",
      thresholds: { normal: 10, long: 20 },
      resetTimer: () => console.log("Reset timer"),
    },
  },
};

export const Travel: Story = {
  args: {
    pacing: {
      sceneType: "travel",
      pacing: "good",
      minutesInScene: 8,
      playerEnergy: "medium",
      suggestions: [],
      recommendation: "Travel scene on track.",
      thresholds: { normal: 15, long: 30 },
      resetTimer: () => console.log("Reset timer"),
    },
  },
};
