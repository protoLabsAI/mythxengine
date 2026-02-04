import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import { PixelWindow } from "@/components/fantasy";
import { SidebarHeader, ScrollArea } from "@/components/ui";
import {
  CharacterCard,
  TimeTrackerInline,
  ClockDisplay,
} from "@/components/game";
import type { AIPartyMember } from "@/components/game/AIPartyMemberCard";
import {
  mockParty,
  mockCombat,
  mockCombatInactive,
  mockTime,
  mockClocks,
  MockChat,
  createClock,
  Clock,
} from "./_decorators";

/**
 * SoloView provides a 16-bit RPG-inspired interface for solo play.
 * Features AI party members that act autonomously alongside the player.
 *
 * Note: The actual SoloView requires multiple context providers.
 * This story demonstrates the layout using the underlying components.
 */
const meta: Meta = {
  title: "8 Views/SoloView",
  parameters: {
    layout: "fullscreen",
    viewport: {
      defaultViewport: "retro4x3",
    },
  },
};

export default meta;
type Story = StoryObj;

/**
 * Mock AI party members
 */
const mockAIParty: AIPartyMember[] = [
  {
    id: "ai1",
    name: "Theron the Bold",
    archetype: "Warrior",
    hp: 80,
    maxHp: 100,
    conditions: ["blessed"],
    personality: "Brave and protective, always rushes to defend allies.",
  },
  {
    id: "ai2",
    name: "Luna Shadowstep",
    archetype: "Rogue",
    hp: 55,
    maxHp: 70,
    conditions: ["invisible"],
    personality: "Cunning and quick, prefers stealth and misdirection.",
  },
  {
    id: "ai3",
    name: "Grimrok the Wise",
    archetype: "Mage",
    hp: 40,
    maxHp: 50,
    conditions: ["concentrating"],
    personality: "Scholarly and cautious, thinks before acting.",
  },
];

/**
 * AI Party member compact card
 */
const AIPartyCard = ({
  member,
  isCurrentTurn,
}: {
  member: AIPartyMember;
  isCurrentTurn?: boolean;
}) => (
  <div
    className={`p-2 bg-[var(--surface)]/50 border-2 ${
      isCurrentTurn
        ? "border-[var(--warning)] animate-pixel-pulse"
        : "border-[var(--foreground-muted)]/20"
    } rounded-none`}
  >
    <div className="flex items-center justify-between mb-1">
      <span className="font-pixel text-[10px] text-[var(--foreground)]">
        {member.name}
      </span>
      {isCurrentTurn && (
        <span className="text-[8px] font-pixel text-[var(--warning)]">
          TURN
        </span>
      )}
    </div>
    <div className="text-[8px] text-[var(--foreground-muted)]">
      {member.archetype}
    </div>
    {/* HP bar */}
    <div className="mt-1 h-1 bg-[var(--surface)] rounded-none overflow-hidden">
      <div
        className="h-full bg-[var(--success)] transition-all"
        style={{ width: `${(member.hp / member.maxHp) * 100}%` }}
      />
    </div>
  </div>
);

/**
 * Situation panel for showing current scene context
 */
const SituationPanel = ({
  sceneSummary,
  location,
  clocks,
}: {
  sceneSummary?: string;
  location?: string;
  clocks?: Clock[];
}) => (
  <div className="space-y-2">
    {location && (
      <div className="text-[10px] font-pixel text-[var(--primary)]">
        {location}
      </div>
    )}
    {sceneSummary && (
      <p className="text-[10px] text-[var(--foreground-secondary)]">
        {sceneSummary}
      </p>
    )}
    {clocks && clocks.length > 0 && (
      <div className="flex flex-wrap gap-2 mt-2">
        {clocks.map((clock) => (
          <ClockDisplay key={clock.id} clock={clock} variant="compact" />
        ))}
      </div>
    )}
    {!sceneSummary && !clocks?.length && (
      <p className="text-[10px] text-[var(--foreground-muted)] italic">
        Begin your adventure...
      </p>
    )}
  </div>
);

/**
 * Simulated Solo View layout
 */
const SoloViewLayout = ({
  character,
  aiParty = mockAIParty,
  combat = mockCombatInactive,
  time = mockTime,
  clocks = [],
  sceneSummary,
  location,
  loading = false,
}: {
  character: CharacterSnapshot;
  aiParty?: AIPartyMember[];
  combat?: typeof mockCombat | typeof mockCombatInactive;
  time?: typeof mockTime;
  clocks?: Clock[];
  sceneSummary?: string;
  location?: string;
  loading?: boolean;
}) => {
  const isMyTurn = combat.active && combat.currentTurnId === character.id;
  const isConnected = true;

  return (
    <div className="flex h-full min-h-screen bg-[var(--background)]">
      {/* Status Rail (Left) */}
      <aside className="w-56 flex flex-col border-r-2 border-[var(--primary)]">
        <SidebarHeader
          title="SOLO"
          variant="pixel"
          connectionStatus={isConnected ? "connected" : "disconnected"}
        >
          <TimeTrackerInline time={time} />
        </SidebarHeader>

        <ScrollArea
          variant="pixel"
          className="flex-1 px-2 pb-2 flex flex-col"
          style={{ gap: "var(--spacing-2, 16px)" }}
        >
          {/* My Character */}
          <PixelWindow title="CHARACTER" variant="default">
            <CharacterCard
              character={character}
              isCurrentTurn={isMyTurn}
              variant="compact"
              showStress={true}
            />
          </PixelWindow>

          {/* AI Party Members */}
          {aiParty.length > 0 && (
            <PixelWindow title="PARTY" variant="simple">
              <div className="space-y-2">
                {aiParty.map((member) => (
                  <AIPartyCard
                    key={member.id}
                    member={member}
                    isCurrentTurn={combat.active && combat.currentTurnId === member.id}
                  />
                ))}
              </div>
            </PixelWindow>
          )}

          {/* Situation Panel */}
          <PixelWindow title="SITUATION" variant="simple">
            <SituationPanel
              sceneSummary={sceneSummary}
              location={location}
              clocks={clocks}
            />
          </PixelWindow>
        </ScrollArea>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* Main Stage Area */}
        <div className="flex-1 p-4">
          <MockChat />
        </div>

        {/* Command Bar */}
        <div className="p-2 border-t-2 border-[var(--foreground-muted)]/20">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={
                isMyTurn
                  ? "It's your turn! What do you do?"
                  : "What do you do?"
              }
              disabled={loading}
              className="flex-1 px-3 py-2 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none font-pixel text-xs text-[var(--foreground)] placeholder-[var(--foreground-muted)]"
            />
            <button
              type="button"
              className="px-4 py-2 bg-[var(--primary)] text-[var(--background)] font-pixel text-xs border-2 border-[var(--primary-hover)] rounded-none hover:bg-[var(--primary-hover)]"
            >
              {loading ? "..." : "Act"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

/**
 * Default solo view (exploration)
 */
export const Default: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        stress: { current: 3, max: 9 },
      }}
      sceneSummary="You stand at the entrance of the Darkwood Forest. Ancient trees loom overhead, their gnarled branches blocking most of the sunlight."
      location="Darkwood Forest - Entrance"
    />
  ),
};

/**
 * In combat with clocks
 */
export const InCombat: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        stress: { current: 5, max: 9 },
        conditions: ["hasted", "protected"],
      }}
      combat={mockCombat}
      clocks={mockClocks}
      sceneSummary="Orcs have ambushed the party! The shaman is preparing a dark ritual that must be stopped."
      location="Darkwood Forest - Clearing"
    />
  ),
};

/**
 * Your turn in combat
 */
export const YourTurn: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        id: mockCombat.currentTurnId!, // Make it our turn
        stress: { current: 4, max: 9 },
      }}
      combat={mockCombat}
      clocks={[
        createClock("c1", "Ritual Countdown", 8, 7, "countdown"),
      ]}
      sceneSummary="The orc warlord raises his axe. Your party looks to you for leadership."
      location="Darkwood Forest - Clearing"
    />
  ),
};

/**
 * High stress situation
 */
export const HighStress: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        hp: 20,
        stress: { current: 8, max: 9 },
        conditions: ["bleeding", "frightened"],
      }}
      combat={mockCombat}
      clocks={[
        createClock("c1", "Ritual Complete!", 8, 8, "countdown"),
      ]}
      sceneSummary="The ritual is complete! Dark energy swirls around the shaman. You're badly wounded and your nerves are frayed."
      location="Darkwood Forest - Clearing"
    />
  ),
};

/**
 * Solo player (no AI party)
 */
export const NoParty: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        stress: { current: 2, max: 9 },
      }}
      aiParty={[]}
      sceneSummary="You venture alone into the depths. The torch flickers against ancient stone."
      location="The Undercrypt"
    />
  ),
};

/**
 * Loading state
 */
export const Loading: Story = {
  render: () => (
    <SoloViewLayout
      character={{
        ...mockParty[0],
        stress: { current: 3, max: 9 },
      }}
      loading
      sceneSummary="Processing your action..."
      location="Darkwood Forest - Entrance"
    />
  ),
};
