import type { Meta, StoryObj } from "@storybook/react";
import { AIPartyMemberCard, AIPartyMemberList } from "./AIPartyMemberCard";
import type { AIPartyMember } from "./AIPartyMemberCard";

const meta: Meta<typeof AIPartyMemberCard> = {
  title: "Game/AIPartyMemberCard",
  component: AIPartyMemberCard,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AIPartyMemberCard>;

const baseMember: AIPartyMember = {
  id: "ai-1",
  name: "Grimjaw the Stalwart",
  hp: 35,
  maxHp: 40,
  conditions: [],
  isPlayer: false,
  persona: "A gruff but loyal dwarf fighter",
  currentAction: "Guarding the rear flank",
  inventory: { gold: 25, items: [], equipped: {} },
};

const injuredMember: AIPartyMember = {
  id: "ai-2",
  name: "Whisper",
  hp: 8,
  maxHp: 18,
  conditions: ["poisoned", "exhausted"],
  isPlayer: false,
  persona: "A quiet halfling rogue with sharp eyes",
  currentAction: "Scouting ahead cautiously",
  inventory: { gold: 50, items: [], equipped: {} },
};

const idleMember: AIPartyMember = {
  id: "ai-3",
  name: "Sage Elara",
  hp: 15,
  maxHp: 15,
  conditions: [],
  isPlayer: false,
  persona: "An elven wizard obsessed with ancient lore",
  inventory: { gold: 10, items: [], equipped: {} },
};

export const Default: Story = {
  args: { character: baseMember },
};

export const Injured: Story = {
  args: { character: injuredMember },
};

export const CurrentTurn: Story = {
  args: {
    character: baseMember,
    isCurrentTurn: true,
  },
};

export const Idle: Story = {
  args: { character: idleMember },
};

export const PartyList: StoryObj<typeof AIPartyMemberList> = {
  render: (args) => <AIPartyMemberList {...args} />,
  args: {
    members: [baseMember, injuredMember, idleMember],
    currentTurnId: "ai-1",
  },
};
