import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { GameLogDrawer } from "@/components/game-log/GameLogDrawer";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";
import { StressChangeCard } from "@/components/game-events/StressChangeCard";

const meta: Meta<typeof GameLogDrawer> = {
  title: "4 Game/Display/GameLogDrawer",
  component: GameLogDrawer,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-[500px] relative bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof GameLogDrawer>;

const SampleEvents = () => (
  <div className="space-y-2 p-2">
    <DiceRollCard expression="2d6+3" rolls={[4, 5]} total={12} />
    <AttackResultCard
      attackerName="Theron"
      defenderName="Goblin"
      hit={true}
      damage={12}
      outcome="success"
      defenderHp={8}
      defenderMaxHp={20}
    />
    <StressChangeCard
      characterName="Elara"
      previousStress={3}
      newStress={5}
      maxStress={9}
      reason="Pushed a failed roll"
    />
    <DiceRollCard expression="1d20" rolls={[20]} total={20} critical="success" />
  </div>
);

export const Closed: Story = {
  args: {
    defaultOpen: false,
    children: <SampleEvents />,
  },
};

export const Open: Story = {
  args: {
    defaultOpen: true,
    children: <SampleEvents />,
  },
};

export const Empty: Story = {
  args: {
    defaultOpen: true,
    children: (
      <div className="p-4 text-center text-[var(--foreground-muted)] text-xs">
        No events yet
      </div>
    ),
  },
};
