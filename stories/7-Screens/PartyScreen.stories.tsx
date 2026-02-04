import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PartyScreen } from "@/components/screens/PartyScreen";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Helper to create party members
 */
const createPartyMember = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  className: string,
  conditions: string[] = []
): CharacterSnapshot => ({
  id,
  name,
  hp,
  maxHp,
  conditions,
  isPlayer: true,
  class: className,
  level: Math.floor(Math.random() * 5) + 3,
});

// Sample party
const sampleParty: CharacterSnapshot[] = [
  createPartyMember("p1", "Theron the Bold", 75, 100, "Fighter", ["blessed"]),
  createPartyMember("p2", "Elara the Swift", 45, 80, "Rogue", ["hasted"]),
  createPartyMember("p3", "Grimrok the Wise", 60, 60, "Wizard", ["concentrating"]),
  createPartyMember("p4", "Luna Shadowstep", 35, 70, "Ranger", []),
];

const largeParty: CharacterSnapshot[] = [
  ...sampleParty,
  createPartyMember("p5", "Brother Marcus", 55, 55, "Cleric", ["protected"]),
  createPartyMember("p6", "Zara the Blade", 40, 65, "Monk", []),
];

const woundedParty: CharacterSnapshot[] = [
  createPartyMember("w1", "Wounded Warrior", 12, 100, "Fighter", ["exhausted"]),
  createPartyMember("w2", "Hurt Healer", 8, 50, "Cleric", ["poisoned"]),
  createPartyMember("w3", "Fallen Hero", 0, 80, "Paladin", ["unconscious"]),
  createPartyMember("w4", "Last Standing", 65, 70, "Barbarian", ["raging"]),
];

const meta: Meta<typeof PartyScreen> = {
  title: "7 Screens/PartyScreen",
  component: PartyScreen,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-screen p-4 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PartyScreen>;

/**
 * Default party screen
 */
export const Default: Story = {
  args: {
    party: sampleParty,
    leaderId: "p1",
  },
};

/**
 * With selection
 */
export const WithSelection: Story = {
  args: {
    party: sampleParty,
    leaderId: "p1",
    selectedId: "p2",
  },
};

/**
 * Large party (6 members)
 */
export const LargeParty: Story = {
  args: {
    party: largeParty,
    leaderId: "p1",
  },
};

/**
 * Wounded/Mixed condition party
 */
export const WoundedParty: Story = {
  args: {
    party: woundedParty,
    leaderId: "w4",
  },
};

/**
 * Single member
 */
export const SingleMember: Story = {
  args: {
    party: [sampleParty[0]],
    leaderId: "p1",
  },
};

/**
 * Empty party
 */
export const EmptyParty: Story = {
  args: {
    party: [],
  },
};

/**
 * Interactive with all actions
 */
export const Interactive: Story = {
  render: () => {
    const [leaderId, setLeaderId] = useState("p1");
    const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
    const [log, setLog] = useState<string[]>([]);

    const addLog = (msg: string) => setLog((prev) => [msg, ...prev.slice(0, 4)]);

    return (
      <div className="h-full flex flex-col gap-4">
        <PartyScreen
          party={sampleParty}
          leaderId={leaderId}
          selectedId={selectedId}
          onSelectCharacter={(char) => {
            setSelectedId(char.id);
            addLog(`Selected: ${char.name}`);
          }}
          onViewCharacter={(char) => addLog(`View: ${char.name}`)}
          onSwitchLeader={(char) => {
            setLeaderId(char.id);
            addLog(`New leader: ${char.name}`);
          }}
          onFormation={() => addLog("Formation screen opened")}
          onBack={() => addLog("Back pressed")}
        />
        <div className="p-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/30 text-xs">
          <strong>Log:</strong>
          {log.map((l, i) => (
            <div key={i} className="text-[var(--foreground-muted)]">{l}</div>
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Keyboard navigation demo
 */
export const KeyboardNavDemo: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 text-sm">
        <strong className="text-yellow-400">Keyboard Controls:</strong>
        <ul className="mt-2 text-[var(--foreground-muted)] list-disc list-inside">
          <li>↑/↓ or W/S to navigate party list</li>
          <li>Enter to select character</li>
          <li>Tab to move to action buttons</li>
          <li>Escape to go back</li>
        </ul>
      </div>
      <PartyScreen
        party={sampleParty}
        leaderId="p1"
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Party roster screen with full keyboard navigation.",
      },
    },
  },
};
