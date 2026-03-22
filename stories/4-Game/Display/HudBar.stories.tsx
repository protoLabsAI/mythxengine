import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { HudBar } from "@/components/game/HudBar";
import { createCharacter, mockTime, mockTimeEvening, mockTimeNight } from "../../8-Views/_decorators";

const meta: Meta<typeof HudBar> = {
  title: "4 Game/Display/HudBar",
  component: HudBar,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="p-4 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    playMode: { control: "select", options: ["interactive", "auto"] },
    location: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof HudBar>;

// ── Single Player ─────────────────────────────────────────────────────────────

export const PlayerOnly: Story = {
  name: "Player Only",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    time: mockTime,
    location: "The Rusty Tap",
    playMode: "interactive",
  },
};

export const PlayerWounded: Story = {
  name: "Player Wounded",
  args: {
    character: createCharacter("p1", "Roz", 4, 11, true),
    time: mockTime,
    location: "The Rusty Tap",
    playMode: "interactive",
  },
};

export const PlayerCritical: Story = {
  name: "Player Critical",
  args: {
    character: createCharacter("p1", "Roz", 1, 11, true),
    time: mockTime,
    location: "Dark Cave Entrance",
    playMode: "interactive",
  },
};

// ── With Party ────────────────────────────────────────────────────────────────

export const SmallParty: Story = {
  name: "Small Party (2 members)",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    partyMembers: [
      createCharacter("p2", "Marco", 12, 12, false),
      createCharacter("p3", "Dez", 14, 14, false),
    ],
    time: mockTimeEvening,
    location: "The Rusty Tap",
    playMode: "interactive",
  },
};

export const LargeParty: Story = {
  name: "Large Party (4 members)",
  args: {
    character: createCharacter("p1", "Elara", 65, 80, true),
    partyMembers: [
      createCharacter("p2", "Theron", 80, 100, false),
      createCharacter("p3", "Grimrok", 40, 50, false),
      createCharacter("p4", "Luna", 55, 70, false),
      createCharacter("p5", "Kira", 30, 45, false),
    ],
    time: mockTimeNight,
    location: "Ancient Ruins — Chamber B",
    playMode: "interactive",
  },
};

export const PartyWithDownedMember: Story = {
  name: "Party — Member Down",
  args: {
    character: createCharacter("p1", "Roz", 8, 11, true),
    partyMembers: [
      createCharacter("p2", "Marco", 0, 12, false),
      createCharacter("p3", "Dez", 6, 14, false),
    ],
    time: mockTime,
    location: "Goblin Warren",
    playMode: "interactive",
  },
};

// ── Auto Mode ─────────────────────────────────────────────────────────────────

export const AutoMode: Story = {
  name: "AUTO Mode Active",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    partyMembers: [
      createCharacter("p2", "Marco", 12, 12, false),
    ],
    time: mockTime,
    location: "The Rusty Tap",
    playMode: "auto",
  },
};

export const AutoModeWounded: Story = {
  name: "AUTO Mode — Wounded",
  args: {
    character: createCharacter("p1", "Roz", 3, 11, true),
    partyMembers: [
      createCharacter("p2", "Marco", 5, 12, false),
      createCharacter("p3", "Dez", 1, 14, false),
    ],
    time: mockTimeNight,
    location: "The Haunted Crypt",
    playMode: "auto",
  },
};

// ── Edge Cases ────────────────────────────────────────────────────────────────

export const NoCharacter: Story = {
  name: "No Character (loading)",
  args: {
    time: mockTime,
    location: "The Rusty Tap",
    playMode: "interactive",
  },
};

export const NoParty: Story = {
  name: "No Party (solo)",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    partyMembers: [],
    time: mockTime,
    location: "Merchant Quarter",
    playMode: "interactive",
  },
};

export const NoLocation: Story = {
  name: "No Location",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    partyMembers: [createCharacter("p2", "Marco", 12, 12, false)],
    time: mockTime,
    playMode: "interactive",
  },
};

export const LongLocationName: Story = {
  name: "Long Location Name (truncated)",
  args: {
    character: createCharacter("p1", "Roz", 11, 11, true),
    partyMembers: [createCharacter("p2", "Marco", 12, 12, false)],
    time: mockTime,
    location: "The Grand Temple of the Eternal Flame, Inner Sanctum, Level 3",
    playMode: "interactive",
  },
};

// ── Variants Showcase ─────────────────────────────────────────────────────────

export const AllVariants: Story = {
  name: "All States Showcase",
  render: () => (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2 uppercase">
          Interactive — Full HP
        </p>
        <HudBar
          character={createCharacter("p1", "Roz", 11, 11, true)}
          partyMembers={[
            createCharacter("p2", "Marco", 12, 12, false),
            createCharacter("p3", "Dez", 14, 14, false),
          ]}
          time={mockTime}
          location="The Rusty Tap"
          playMode="interactive"
        />
      </div>
      <div>
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2 uppercase">
          Interactive — Wounded Party
        </p>
        <HudBar
          character={createCharacter("p1", "Roz", 4, 11, true)}
          partyMembers={[
            createCharacter("p2", "Marco", 3, 12, false),
            createCharacter("p3", "Dez", 0, 14, false),
          ]}
          time={mockTimeEvening}
          location="Goblin Warren"
          playMode="interactive"
        />
      </div>
      <div>
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2 uppercase">
          AUTO Mode — Night
        </p>
        <HudBar
          character={createCharacter("p1", "Elara", 65, 80, true)}
          partyMembers={[
            createCharacter("p2", "Theron", 80, 100, false),
            createCharacter("p3", "Grimrok", 40, 50, false),
          ]}
          time={mockTimeNight}
          location="Ancient Ruins"
          playMode="auto"
        />
      </div>
    </div>
  ),
};
