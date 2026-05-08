import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { HudBar } from "@/components/game/HudBar";
import type { CharacterSnapshot, DeadlineSnapshot, TimeSnapshot } from "@mythxengine/types";

// ── Local fixtures ───────────────────────────────────────────────────────────
//
// Storybook ran against an old HudBar API (partyMembers, playMode props that
// don't exist) — replaced with the current shape: { character, time, location,
// deadlines }. Inline fixtures here so this story exercises the full surface,
// including stress/trauma/deadlines added in #461 / #462 / #463.

const mockTime: TimeSnapshot = {
  day: 1,
  hour: 11,
  minute: 0,
  formatted: "Day 1, 11:00 AM",
};

const mockTimeEvening: TimeSnapshot = {
  day: 1,
  hour: 18,
  minute: 30,
  formatted: "Day 1, 06:30 PM",
};

const mockTimeNight: TimeSnapshot = {
  day: 2,
  hour: 23,
  minute: 15,
  formatted: "Day 2, 11:15 PM",
};

function character(opts: {
  name?: string;
  hp?: [number, number];
  conditions?: string[];
  stress?: [number, number];
  trauma?: Array<{ name: string; description?: string }>;
}): CharacterSnapshot {
  const [hp, maxHp] = opts.hp ?? [11, 11];
  return {
    id: "p1",
    name: opts.name ?? "Tester",
    hp,
    maxHp,
    conditions: opts.conditions ?? [],
    isPlayer: true,
    ...(opts.stress ? { stress: { current: opts.stress[0], max: opts.stress[1] } } : {}),
    ...(opts.trauma
      ? {
          trauma: opts.trauma.map((t, i) => ({
            id: `t-${i}`,
            name: t.name,
            description: t.description ?? "",
            acquiredAt: new Date(2026, 0, 1).toISOString(),
          })),
        }
      : {}),
  };
}

function deadline(name: string, minutesRemaining: number, description = ""): DeadlineSnapshot {
  return {
    id: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    description,
    minutesRemaining,
    warnOnApproach: true,
  };
}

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
};

export default meta;
type Story = StoryObj<typeof HudBar>;

// ── Single Player ────────────────────────────────────────────────────────────

export const PlayerOnly: Story = {
  name: "Player Only",
  args: {
    character: character({ name: "Roz", hp: [11, 11] }),
    time: mockTime,
    location: "The Rusty Tap",
  },
};

export const PlayerWounded: Story = {
  name: "Player Wounded",
  args: {
    character: character({ name: "Roz", hp: [4, 11] }),
    time: mockTime,
    location: "The Rusty Tap",
  },
};

export const PlayerCritical: Story = {
  name: "Player Critical",
  args: {
    character: character({ name: "Roz", hp: [1, 11] }),
    time: mockTime,
    location: "Dark Cave Entrance",
  },
};

// ── Stress + Trauma ──────────────────────────────────────────────────────────

export const PlayerWithStress: Story = {
  name: "Player + Stress (mid)",
  args: {
    character: character({ name: "Roz", hp: [9, 11], stress: [4, 9] }),
    time: mockTime,
    location: "The Rusty Tap",
  },
};

export const PlayerInTraumaZone: Story = {
  name: "Player + Stress (trauma zone)",
  args: {
    character: character({ name: "Roz", hp: [6, 11], stress: [8, 9] }),
    time: mockTimeEvening,
    location: "Bunker — Lower Level",
  },
};

export const PlayerWithTrauma: Story = {
  name: "Player + Trauma badge",
  args: {
    character: character({
      name: "Roz",
      hp: [11, 11],
      stress: [3, 9],
      trauma: [{ name: "Pushed Too Far", description: "Gained pushing past her limit." }],
    }),
    time: mockTime,
    location: "Field Camp",
  },
};

export const PlayerWithMultipleTrauma: Story = {
  name: "Player + 3 Trauma",
  args: {
    character: character({
      name: "Roz",
      hp: [7, 11],
      stress: [6, 9],
      trauma: [
        { name: "Pushed Too Far", description: "Gained pushing past her limit." },
        { name: "Breaking Point", description: "Resisted a severe consequence." },
        { name: "Haunted", description: "Witnessed something she can't unsee." },
      ],
    }),
    time: mockTimeNight,
    location: "Subway Tunnels",
  },
};

// ── Conditions ───────────────────────────────────────────────────────────────

export const PlayerWithConditions: Story = {
  name: "Player + Conditions",
  args: {
    character: character({
      name: "Roz",
      hp: [8, 11],
      conditions: ["bleeding", "frightened"],
    }),
    time: mockTime,
    location: "Goblin Warren",
  },
};

// ── Deadlines ────────────────────────────────────────────────────────────────

export const WithDeadline: Story = {
  name: "Deadline (3h out)",
  args: {
    character: character({ name: "Roz", hp: [11, 11] }),
    time: mockTime,
    location: "Caravan Camp",
    deadlines: [deadline("Gates close", 180, "City gates lock at sundown.")],
  },
};

export const WithUrgentDeadline: Story = {
  name: "Deadline (45m — warn)",
  args: {
    character: character({ name: "Roz", hp: [9, 11] }),
    time: mockTimeEvening,
    location: "Approaching the City",
    deadlines: [deadline("Gates close", 45, "City gates lock at sundown.")],
  },
};

export const WithMultipleDeadlines: Story = {
  name: "Multiple Deadlines",
  args: {
    character: character({ name: "Roz", hp: [9, 11], stress: [4, 9] }),
    time: mockTimeEvening,
    location: "Smuggler's Run",
    deadlines: [
      deadline("Gates close", 30, "Curfew lockdown."),
      deadline("Patrol returns", 90, "Guards rotate back from the wall."),
      deadline("Storm hits", 240, "Screaming Wind reaches the valley."),
    ],
  },
};

// ── THE CROWDED HUD — every signal active ───────────────────────────────────
//
// This is the "is it too crowded?" stress test. Pushes every visible HUD
// element on at once: long character name, low HP, near-trauma stress,
// 3 conditions, 2 trauma, 3 deadlines, long time, long location.

export const EverythingActive: Story = {
  name: "EVERYTHING active (crowding test)",
  args: {
    character: character({
      name: "Roselyn Of-The-Iron-Vale",
      hp: [3, 11],
      stress: [7, 9],
      conditions: ["bleeding", "exhausted", "frightened"],
      trauma: [
        { name: "Pushed Too Far", description: "Gained pushing past her limit." },
        { name: "Breaking Point", description: "Resisted a severe consequence." },
      ],
    }),
    time: mockTimeEvening,
    location: "The Iron Graveyard — Western Wall",
    deadlines: [
      deadline("Gates close", 25),
      deadline("Patrol returns", 110),
      deadline("Storm hits", 180),
    ],
  },
};

// ── Full showcase ────────────────────────────────────────────────────────────

export const AllVariants: Story = {
  name: "All States Showcase",
  render: () => {
    const Label = ({ children }: { children: React.ReactNode }) => (
      <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2 uppercase">
        {children}
      </p>
    );
    return (
      <div className="flex flex-col gap-4">
        <div>
          <Label>Baseline — full HP, no stress, no deadlines</Label>
          <HudBar
            character={character({ name: "Roz", hp: [11, 11] })}
            time={mockTime}
            location="The Rusty Tap"
          />
        </div>
        <div>
          <Label>Stress + conditions</Label>
          <HudBar
            character={character({
              name: "Roz",
              hp: [8, 11],
              stress: [4, 9],
              conditions: ["bleeding"],
            })}
            time={mockTime}
            location="Goblin Warren"
          />
        </div>
        <div>
          <Label>Trauma badge</Label>
          <HudBar
            character={character({
              name: "Roz",
              hp: [11, 11],
              stress: [3, 9],
              trauma: [{ name: "Pushed Too Far" }, { name: "Breaking Point" }],
            })}
            time={mockTimeEvening}
            location="Field Camp"
          />
        </div>
        <div>
          <Label>Deadline ticking down (warn)</Label>
          <HudBar
            character={character({ name: "Roz", hp: [9, 11] })}
            time={mockTimeEvening}
            location="Approaching the City"
            deadlines={[deadline("Gates close", 45)]}
          />
        </div>
        <div>
          <Label>EVERYTHING — crowding test</Label>
          <HudBar
            character={character({
              name: "Roselyn Of-The-Iron-Vale",
              hp: [3, 11],
              stress: [7, 9],
              conditions: ["bleeding", "exhausted", "frightened"],
              trauma: [{ name: "Pushed Too Far" }, { name: "Breaking Point" }],
            })}
            time={mockTimeEvening}
            location="The Iron Graveyard — Western Wall"
            deadlines={[
              deadline("Gates close", 25),
              deadline("Patrol returns", 110),
              deadline("Storm hits", 180),
            ]}
          />
        </div>
      </div>
    );
  },
};
