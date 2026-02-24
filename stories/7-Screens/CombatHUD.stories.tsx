import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { HPBar } from "@/components/game/HPBar";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";

/**
 * Combat HUD Layout Story
 *
 * Demonstrates the battle interface layout without requiring full GameState context.
 * Use this as a reference for combat UI composition.
 */

interface CombatHUDDemoProps {
  round: number;
  currentTurn: string;
  party: Array<{
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    isCurrentTurn?: boolean;
  }>;
  enemies: Array<{
    id: string;
    name: string;
    emoji?: string;
  }>;
}

function CombatHUDDemo({ round, currentTurn, party, enemies }: CombatHUDDemoProps) {
  const COMMANDS = ["ATTACK", "DEFEND", "SKILL", "ITEM", "FLEE"];

  return (
    <div className="flex-1 flex flex-col p-2 bg-[var(--background)]">
      {/* Round indicator */}
      <div className="text-center mb-2">
        <span
          className="font-pixel text-[10px]"
          style={{ color: "var(--foreground-muted)" }}
        >
          ROUND {round}
        </span>
      </div>

      {/* Enemy display area */}
      <div className="flex-1 flex items-center justify-center min-h-32">
        <div className="flex gap-8">
          {enemies.map((enemy) => (
            <div key={enemy.id} className="text-center">
              <span className="text-5xl">{enemy.emoji ?? "👹"}</span>
              <p
                className="font-pixel text-[10px] mt-2"
                style={{ color: "var(--foreground-muted)" }}
              >
                {enemy.name}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom HUD */}
      <div className="grid grid-cols-12 gap-2">
        {/* Party status - left side */}
        <div className="col-span-5">
          <PixelWindow title="PARTY" variant="simple">
            <div className="space-y-2">
              {party.map((member) => (
                <div
                  key={member.id}
                  className={
                    member.isCurrentTurn
                      ? "flex items-center gap-2 bg-[var(--surface-elevated)] -mx-2 px-2 py-1"
                      : "flex items-center gap-2"
                  }
                >
                  <span
                    className="font-pixel text-[10px] w-16 truncate"
                    style={{
                      color: member.isCurrentTurn
                        ? "var(--accent)"
                        : "var(--foreground)",
                    }}
                  >
                    {member.name}
                  </span>
                  <HPBar
                    current={member.hp}
                    max={member.maxHp}
                    variant="compact"
                    showValue={false}
                    className="flex-1"
                  />
                </div>
              ))}
            </div>
          </PixelWindow>
        </div>

        {/* Commands - right side */}
        <div className="col-span-7">
          <PixelWindow title="COMMANDS" variant="simple">
            <div className="grid grid-cols-2 gap-1">
              {COMMANDS.map((cmd) => (
                <PixelMotion
                  key={cmd}
                  as="button"
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="p-2 font-pixel text-[10px] border-2 transition-none hover:bg-[var(--surface-elevated)]"
                  style={{
                    borderColor: "var(--primary)",
                    color: "var(--foreground)",
                  }}
                >
                  {cmd}
                </PixelMotion>
              ))}
            </div>
          </PixelWindow>
        </div>
      </div>

      {/* Turn indicator */}
      <div className="mt-2 text-center">
        <span
          className="font-pixel text-[10px]"
          style={{ color: "var(--accent)" }}
        >
          {currentTurn.toUpperCase()}'S TURN
        </span>
      </div>
    </div>
  );
}

const meta: Meta<typeof CombatHUDDemo> = {
  title: "7 Screens/CombatHUD",
  component: CombatHUDDemo,
  parameters: {
    layout: "fullscreen",
    backgrounds: { default: "dark" },
  },
  decorators: [
    (Story) => (
      <ScreenFrame className="h-screen">
        <Story />
      </ScreenFrame>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CombatHUDDemo>;

export const Default: Story = {
  args: {
    round: 1,
    currentTurn: "Hero",
    party: [
      { id: "1", name: "Hero", hp: 85, maxHp: 100, isCurrentTurn: true },
      { id: "2", name: "Mage", hp: 45, maxHp: 60 },
      { id: "3", name: "Cleric", hp: 70, maxHp: 80 },
    ],
    enemies: [
      { id: "e1", name: "Goblin", emoji: "👺" },
      { id: "e2", name: "Goblin", emoji: "👺" },
    ],
  },
};

export const BossFight: Story = {
  args: {
    round: 5,
    currentTurn: "Mage",
    party: [
      { id: "1", name: "Hero", hp: 45, maxHp: 100 },
      { id: "2", name: "Mage", hp: 30, maxHp: 60, isCurrentTurn: true },
      { id: "3", name: "Cleric", hp: 25, maxHp: 80 },
    ],
    enemies: [
      { id: "e1", name: "Dragon", emoji: "🐉" },
    ],
  },
};

export const LowHealth: Story = {
  args: {
    round: 8,
    currentTurn: "Cleric",
    party: [
      { id: "1", name: "Hero", hp: 12, maxHp: 100 },
      { id: "2", name: "Mage", hp: 5, maxHp: 60 },
      { id: "3", name: "Cleric", hp: 15, maxHp: 80, isCurrentTurn: true },
    ],
    enemies: [
      { id: "e1", name: "Necromancer", emoji: "💀" },
      { id: "e2", name: "Skeleton", emoji: "☠️" },
      { id: "e3", name: "Skeleton", emoji: "☠️" },
    ],
  },
};

export const SoloFight: Story = {
  args: {
    round: 1,
    currentTurn: "Lone Wolf",
    party: [
      { id: "1", name: "Lone Wolf", hp: 100, maxHp: 100, isCurrentTurn: true },
    ],
    enemies: [
      { id: "e1", name: "Dire Wolf", emoji: "🐺" },
    ],
  },
};

export const WithScanlines: Story = {
  args: {
    round: 3,
    currentTurn: "Unit-7",
    party: [
      { id: "1", name: "Unit-7", hp: 80, maxHp: 100, isCurrentTurn: true },
      { id: "2", name: "DR-X2", hp: 50, maxHp: 75 },
    ],
    enemies: [
      { id: "e1", name: "Security Bot", emoji: "🤖" },
      { id: "e2", name: "Drone", emoji: "🛸" },
    ],
  },
  decorators: [
    (Story) => (
      <ScreenFrame effect="scanlines" className="h-screen">
        <Story />
      </ScreenFrame>
    ),
  ],
};
