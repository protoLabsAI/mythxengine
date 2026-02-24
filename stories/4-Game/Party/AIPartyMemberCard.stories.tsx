import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { AIPartyMemberCard, type AIPartyMember } from "@/components/game/AIPartyMemberCard";

const createAIMember = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  conditions: string[] = [],
  currentAction?: string,
  persona?: string,
): AIPartyMember => ({
  id,
  name,
  hp,
  maxHp,
  conditions,
  isPlayer: true,
  currentAction,
  persona,
});

const meta: Meta<typeof AIPartyMemberCard> = {
  title: "4 Game/Party/AIPartyMemberCard",
  component: AIPartyMemberCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof AIPartyMemberCard>;

export const Default: Story = {
  args: {
    character: createAIMember("ai1", "Lyria the Enchantress", 50, 60, [], undefined, "Cautious strategist"),
  },
};

export const Acting: Story = {
  args: {
    character: createAIMember("ai1", "Kael Ironheart", 80, 100, ["blessed"], "Casting Shield of Faith"),
    isCurrentTurn: true,
  },
};

export const WithConditions: Story = {
  args: {
    character: createAIMember("ai1", "Sable the Rogue", 35, 70, ["poisoned", "hasted"], "Searching for antidote"),
  },
};

export const Down: Story = {
  args: {
    character: createAIMember("ai1", "Grimrok the Wise", 0, 50, ["unconscious"]),
  },
};

export const PartyGroup: Story = {
  render: () => {
    const members: AIPartyMember[] = [
      createAIMember("ai1", "Lyria the Enchantress", 50, 60, ["concentrating"], "Maintaining spell"),
      createAIMember("ai2", "Kael Ironheart", 80, 100, ["blessed"], undefined, "Aggressive tank"),
      createAIMember("ai3", "Sable the Rogue", 35, 70, [], "Picking the lock"),
    ];

    return (
      <div className="space-y-2 w-64">
        {members.map((m) => (
          <AIPartyMemberCard key={m.id} character={m} />
        ))}
      </div>
    );
  },
};
