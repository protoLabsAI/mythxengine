import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PartyConfigStep } from "../../apps/web/src/components/solo-wizard/PartyConfigStep";
import type { PartyMember } from "../../apps/web/src/components/solo-wizard/types";

/**
 * PartyConfigStep allows players to configure AI party members for their adventure.
 */
const meta: Meta<typeof PartyConfigStep> = {
  title: "SoloWizard/PartyConfigStep",
  component: PartyConfigStep,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ padding: "24px", minWidth: "600px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PartyConfigStep>;

// Note: These stories require the API to be running for archetype fetching.
// In a real setup, you would use MSW or similar to mock the API responses.

/**
 * Disabled state - Solo play without AI companions
 */
export const Disabled: Story = {
  args: {
    worldId: "demo-world",
    playerArchetypeId: "warrior",
    partyEnabled: false,
    partyMembers: [],
    onToggleParty: (enabled) => console.log("Toggle party:", enabled),
    onAddMember: (id, name) => console.log("Add member:", id, name),
    onRemoveMember: (id) => console.log("Remove member:", id),
  },
};

/**
 * Enabled state - Ready to add party members
 */
export const Enabled: Story = {
  args: {
    worldId: "demo-world",
    playerArchetypeId: "warrior",
    partyEnabled: true,
    partyMembers: [],
    onToggleParty: (enabled) => console.log("Toggle party:", enabled),
    onAddMember: (id, name) => console.log("Add member:", id, name),
    onRemoveMember: (id) => console.log("Remove member:", id),
  },
};

/**
 * With party members selected
 */
export const WithMembers: Story = {
  args: {
    worldId: "demo-world",
    playerArchetypeId: "warrior",
    partyEnabled: true,
    partyMembers: [
      { archetypeId: "mage", archetypeName: "Mage" },
      { archetypeId: "rogue", archetypeName: "Rogue" },
    ],
    onToggleParty: (enabled) => console.log("Toggle party:", enabled),
    onAddMember: (id, name) => console.log("Add member:", id, name),
    onRemoveMember: (id) => console.log("Remove member:", id),
  },
};

/**
 * Full party - maximum 3 members
 */
export const FullParty: Story = {
  args: {
    worldId: "demo-world",
    playerArchetypeId: "warrior",
    partyEnabled: true,
    partyMembers: [
      { archetypeId: "mage", archetypeName: "Mage" },
      { archetypeId: "rogue", archetypeName: "Rogue" },
      { archetypeId: "cleric", archetypeName: "Cleric" },
    ],
    onToggleParty: (enabled) => console.log("Toggle party:", enabled),
    onAddMember: (id, name) => console.log("Add member:", id, name),
    onRemoveMember: (id) => console.log("Remove member:", id),
  },
};

/**
 * Interactive - Full state management
 */
export const Interactive: Story = {
  render: () => {
    const [enabled, setEnabled] = React.useState(false);
    const [members, setMembers] = React.useState<PartyMember[]>([]);

    return (
      <PartyConfigStep
        worldId="demo-world"
        playerArchetypeId="warrior"
        partyEnabled={enabled}
        partyMembers={members}
        onToggleParty={setEnabled}
        onAddMember={(id, name) => {
          if (members.length < 3) {
            setMembers([...members, { archetypeId: id, archetypeName: name }]);
          }
        }}
        onRemoveMember={(id) => {
          setMembers(members.filter((m) => m.archetypeId !== id));
        }}
      />
    );
  },
};
