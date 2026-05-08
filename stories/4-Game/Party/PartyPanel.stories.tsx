import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PartyPanel } from "@/components/game/PartyPanel";
import type { CharacterSnapshot } from "@mythxengine/types";

function character(opts: {
  id: string;
  name: string;
  hp?: [number, number];
  conditions?: string[];
  stress?: [number, number];
  trauma?: Array<{ name: string; description?: string }>;
  isPlayer?: boolean;
}): CharacterSnapshot {
  const [hp, maxHp] = opts.hp ?? [11, 11];
  return {
    id: opts.id,
    name: opts.name,
    hp,
    maxHp,
    conditions: opts.conditions ?? [],
    isPlayer: opts.isPlayer ?? false,
    ...(opts.stress ? { stress: { current: opts.stress[0], max: opts.stress[1] } } : {}),
    ...(opts.trauma
      ? {
          trauma: opts.trauma.map((t, i) => ({
            id: `${opts.id}-t${i}`,
            name: t.name,
            description: t.description ?? "",
            acquiredAt: new Date(2026, 0, 1).toISOString(),
          })),
        }
      : {}),
  };
}

const meta: Meta<typeof PartyPanel> = {
  title: "4 Game/Party/PartyPanel",
  component: PartyPanel,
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
type Story = StoryObj<typeof PartyPanel>;

export const SoloPlayerOnly: Story = {
  name: "Solo — player only (no companions)",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roz",
      hp: [9, 11],
      stress: [3, 9],
      isPlayer: true,
    }),
    partyMembers: [],
  },
};

export const SmallParty: Story = {
  name: "Small party (player + 2 companions)",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roz",
      hp: [9, 11],
      stress: [3, 9],
      isPlayer: true,
    }),
    partyMembers: [
      character({ id: "p2", name: "Marco", hp: [7, 12], conditions: ["bleeding"] }),
      character({ id: "p3", name: "Dez", hp: [14, 14], stress: [1, 9] }),
    ],
  },
};

export const PlayerInTraumaZone: Story = {
  name: "Player — in trauma zone",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roz",
      hp: [4, 11],
      stress: [8, 9],
      conditions: ["bleeding", "frightened"],
      trauma: [{ name: "Pushed Too Far", description: "Gained pushing past her limit." }],
      isPlayer: true,
    }),
    partyMembers: [character({ id: "p2", name: "Marco", hp: [12, 12] })],
  },
};

export const CompanionWithMultipleTrauma: Story = {
  name: "Companion focus — 3 trauma + heavy conditions",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roz",
      hp: [11, 11],
      stress: [2, 9],
      isPlayer: true,
    }),
    partyMembers: [
      character({
        id: "p2",
        name: "Thorne",
        hp: [3, 14],
        stress: [7, 9],
        conditions: ["exhausted", "burning"],
        trauma: [{ name: "Pushed Too Far" }, { name: "Breaking Point" }, { name: "Haunted" }],
      }),
      character({ id: "p3", name: "Dez", hp: [14, 14] }),
    ],
  },
};

export const CompanionDown: Story = {
  name: "Companion down (0 HP)",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roz",
      hp: [6, 11],
      stress: [4, 9],
      isPlayer: true,
    }),
    partyMembers: [
      character({ id: "p2", name: "Marco", hp: [0, 12] }),
      character({ id: "p3", name: "Dez", hp: [10, 14] }),
    ],
  },
};

export const LargeParty: Story = {
  name: "Large party (5 members, varied state)",
  args: {
    sessionId: "demo-session",
    currentCharacter: character({
      id: "p1",
      name: "Roselyn",
      hp: [11, 11],
      stress: [3, 9],
      isPlayer: true,
    }),
    partyMembers: [
      character({ id: "p2", name: "Marco", hp: [8, 12], conditions: ["bleeding"] }),
      character({ id: "p3", name: "Dez", hp: [12, 14] }),
      character({
        id: "p4",
        name: "Thorne",
        hp: [4, 10],
        stress: [7, 9],
        trauma: [{ name: "Breaking Point" }],
      }),
      character({ id: "p5", name: "Kira", hp: [0, 8] }),
    ],
  },
};

export const Empty: Story = {
  name: "Empty (no characters)",
  args: {
    sessionId: "demo-session",
    partyMembers: [],
  },
};
