import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { QuestsPanel } from "@/components/game/QuestsPanel";

const meta: Meta<typeof QuestsPanel> = {
  title: "4 Game/Display/QuestsPanel",
  component: QuestsPanel,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="bg-[var(--background)]" style={{ width: "260px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof QuestsPanel>;

export const Empty: Story = {
  name: "Empty (no quests)",
  args: {
    clocks: [],
    deadlines: [],
  },
};

export const DeadlinesOnly: Story = {
  name: "Deadlines only",
  args: {
    clocks: [],
    deadlines: [
      {
        id: "d1",
        name: "Gates close at sundown",
        description: "City gates lock until dawn.",
        minutesRemaining: 240,
        warnOnApproach: true,
      },
      {
        id: "d2",
        name: "Caravan departs",
        description: "Last caravan to the coast.",
        minutesRemaining: 30,
        warnOnApproach: true,
      },
    ],
  },
};

export const ClocksOnly: Story = {
  name: "Active clocks only",
  args: {
    clocks: [
      { id: "c1", name: "Fire spreads", segments: 6, filled: 2, type: "countdown" },
      { id: "c2", name: "Guard rotation", segments: 4, filled: 1, type: "countdown" },
    ],
    deadlines: [],
  },
};

export const Crowded: Story = {
  name: "Crowded (multiple clocks + deadlines)",
  args: {
    clocks: [
      { id: "c1", name: "Fire spreads", segments: 6, filled: 4, type: "countdown" },
      { id: "c2", name: "Guard rotation", segments: 4, filled: 2, type: "countdown" },
      { id: "c3", name: "Suspicion rises", segments: 8, filled: 3, type: "countdown" },
    ],
    deadlines: [
      {
        id: "d1",
        name: "Gates close at sundown",
        description: "City gates lock until dawn.",
        minutesRemaining: 240,
        warnOnApproach: true,
      },
      {
        id: "d2",
        name: "Caravan departs",
        description: "Last caravan to the coast.",
        minutesRemaining: 45,
        warnOnApproach: true,
      },
      {
        id: "d3",
        name: "Ritual completes",
        description: "Cultists finish the binding ritual.",
        minutesRemaining: 15,
        warnOnApproach: true,
      },
    ],
  },
};

export const Expired: Story = {
  name: "Expired deadline",
  args: {
    clocks: [{ id: "c1", name: "Fire spreads", segments: 6, filled: 6, type: "countdown" }],
    deadlines: [
      {
        id: "d1",
        name: "Caravan departs",
        description: "Already gone.",
        minutesRemaining: -10,
        warnOnApproach: true,
      },
    ],
  },
};
