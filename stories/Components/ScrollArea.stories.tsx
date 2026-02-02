import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ScrollArea } from "../../apps/web/src/components/ui/scroll-area";

/**
 * ScrollArea is a simple scrollable container component.
 * Provides consistent scrolling behavior with minimal styling.
 */
const meta: Meta<typeof ScrollArea> = {
  title: "Components/ScrollArea",
  component: ScrollArea,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    className: {
      control: "text",
      description: "Additional CSS classes for styling",
    },
    children: {
      control: false,
      description: "Content to render inside the scroll area",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ScrollArea>;

/**
 * Default scroll area with text content
 */
export const Default: Story = {
  render: () => (
    <ScrollArea className="h-[200px] w-[350px] rounded-lg border border-gray-700 p-4 bg-gray-800">
      <div className="space-y-4">
        <h4 className="text-sm font-medium text-gray-200">Scroll Content</h4>
        <p className="text-sm text-gray-400">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do
          eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad
          minim veniam, quis nostrud exercitation ullamco laboris.
        </p>
        <p className="text-sm text-gray-400">
          Duis aute irure dolor in reprehenderit in voluptate velit esse cillum
          dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non
          proident.
        </p>
        <p className="text-sm text-gray-400">
          Sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut
          perspiciatis unde omnis iste natus error sit voluptatem accusantium.
        </p>
        <p className="text-sm text-gray-400">
          Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut
          fugit, sed quia consequuntur magni dolores eos qui ratione.
        </p>
      </div>
    </ScrollArea>
  ),
};

/**
 * Scroll area with list items
 */
export const ListContent: Story = {
  render: () => {
    const items = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      name: `Item ${i + 1}`,
    }));

    return (
      <ScrollArea className="h-[300px] w-[250px] rounded-lg border border-gray-700 bg-gray-800">
        <div className="p-4">
          <h4 className="text-sm font-medium text-gray-200 mb-3">Item List</h4>
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-2 rounded bg-gray-700/50 text-sm text-gray-300 hover:bg-gray-700 cursor-pointer"
              >
                {item.name}
              </div>
            ))}
          </div>
        </div>
      </ScrollArea>
    );
  },
};

/**
 * Scroll area with character list
 */
export const CharacterList: Story = {
  render: () => {
    const characters = [
      { name: "Elara the Swift", class: "Rogue", level: 5, hp: "32/45" },
      { name: "Theron the Bold", class: "Fighter", level: 6, hp: "58/65" },
      { name: "Grimrok the Wise", class: "Wizard", level: 5, hp: "28/32" },
      { name: "Luna Shadowstep", class: "Ranger", level: 4, hp: "38/42" },
      { name: "Brother Marcus", class: "Cleric", level: 5, hp: "44/48" },
      { name: "Vex the Cunning", class: "Bard", level: 4, hp: "30/35" },
      { name: "Kira Ironforge", class: "Paladin", level: 6, hp: "62/70" },
      { name: "Shadow", class: "Warlock", level: 5, hp: "36/40" },
    ];

    return (
      <ScrollArea className="h-[280px] w-[320px] rounded-lg border border-gray-700 bg-gray-800">
        <div className="p-3 space-y-2">
          {characters.map((char) => (
            <div
              key={char.name}
              className="p-3 rounded bg-gray-700/50 border border-gray-600"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-sm font-medium text-gray-200">
                    {char.name}
                  </div>
                  <div className="text-xs text-gray-400">
                    Level {char.level} {char.class}
                  </div>
                </div>
                <div className="text-xs text-green-400">{char.hp}</div>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    );
  },
};

/**
 * Horizontal scroll area
 */
export const HorizontalScroll: Story = {
  render: () => {
    const items = Array.from({ length: 10 }, (_, i) => i + 1);

    return (
      <ScrollArea className="w-[400px] rounded-lg border border-gray-700 bg-gray-800 overflow-x-auto">
        <div className="flex gap-3 p-4" style={{ width: "max-content" }}>
          {items.map((item) => (
            <div
              key={item}
              className="w-24 h-24 flex items-center justify-center rounded-lg bg-gray-700 border border-gray-600 text-gray-300 flex-shrink-0"
            >
              Card {item}
            </div>
          ))}
        </div>
      </ScrollArea>
    );
  },
};

/**
 * Scroll area with log entries
 */
export const LogEntries: Story = {
  render: () => {
    const logs = [
      { time: "14:32:15", type: "combat", message: "Elara attacks Orc Warlord with shortsword" },
      { time: "14:32:18", type: "roll", message: "Attack roll: 18 + 5 = 23 (Hit!)" },
      { time: "14:32:20", type: "damage", message: "Damage: 8 piercing damage" },
      { time: "14:32:25", type: "combat", message: "Orc Warlord attacks Theron with greataxe" },
      { time: "14:32:28", type: "roll", message: "Attack roll: 12 + 7 = 19 (Hit!)" },
      { time: "14:32:30", type: "damage", message: "Damage: 14 slashing damage" },
      { time: "14:32:35", type: "status", message: "Theron is bloodied (HP: 28/65)" },
      { time: "14:33:00", type: "spell", message: "Grimrok casts Fireball!" },
      { time: "14:33:05", type: "roll", message: "Saving throws..." },
      { time: "14:33:10", type: "damage", message: "Orcs take 28 fire damage" },
      { time: "14:33:15", type: "status", message: "Orc Grunt is defeated!" },
    ];

    const typeColors: Record<string, string> = {
      combat: "text-red-400",
      roll: "text-yellow-400",
      damage: "text-orange-400",
      status: "text-blue-400",
      spell: "text-purple-400",
    };

    return (
      <ScrollArea className="h-[250px] w-[450px] rounded-lg border border-gray-700 bg-gray-900">
        <div className="p-2 space-y-1 font-mono text-xs">
          {logs.map((log, i) => (
            <div key={`${log.time}-${i}`} className="flex gap-2">
              <span className="text-gray-600">[{log.time}]</span>
              <span className={typeColors[log.type] || "text-gray-400"}>{log.message}</span>
            </div>
          ))}
        </div>
      </ScrollArea>
    );
  },
};

/**
 * Nested scroll areas
 */
export const NestedScroll: Story = {
  render: () => (
    <ScrollArea className="h-[300px] w-[400px] rounded-lg border border-gray-700 bg-gray-800 p-4">
      <h3 className="text-sm font-medium text-gray-200 mb-3">Party Members</h3>

      <div className="space-y-4">
        <div className="p-3 rounded bg-gray-700/50 border border-gray-600">
          <div className="text-sm font-medium text-gray-200 mb-2">Elara - Inventory</div>
          <ScrollArea className="h-[80px] bg-gray-800 rounded p-2">
            <div className="space-y-1 text-xs text-gray-400">
              <div>Shortsword +1</div>
              <div>Leather Armor</div>
              <div>Thieves Tools</div>
              <div>Rope (50ft)</div>
              <div>Healing Potion x2</div>
              <div>Gold: 45</div>
            </div>
          </ScrollArea>
        </div>

        <div className="p-3 rounded bg-gray-700/50 border border-gray-600">
          <div className="text-sm font-medium text-gray-200 mb-2">Theron - Inventory</div>
          <ScrollArea className="h-[80px] bg-gray-800 rounded p-2">
            <div className="space-y-1 text-xs text-gray-400">
              <div>Longsword</div>
              <div>Shield</div>
              <div>Chain Mail</div>
              <div>Javelin x3</div>
              <div>Healing Potion x1</div>
              <div>Gold: 32</div>
            </div>
          </ScrollArea>
        </div>

        <div className="p-3 rounded bg-gray-700/50 border border-gray-600">
          <div className="text-sm font-medium text-gray-200 mb-2">Grimrok - Inventory</div>
          <ScrollArea className="h-[80px] bg-gray-800 rounded p-2">
            <div className="space-y-1 text-xs text-gray-400">
              <div>Staff of Fire</div>
              <div>Robes of Protection</div>
              <div>Spellbook</div>
              <div>Component Pouch</div>
              <div>Scroll of Fireball</div>
              <div>Gold: 78</div>
            </div>
          </ScrollArea>
        </div>
      </div>
    </ScrollArea>
  ),
};

/**
 * Small fixed-height scroll
 */
export const SmallScroll: Story = {
  render: () => (
    <ScrollArea className="h-[100px] w-[200px] rounded border border-gray-700 bg-gray-800 p-2">
      <div className="space-y-1 text-xs text-gray-400">
        <div>Potion of Healing</div>
        <div>Potion of Strength</div>
        <div>Scroll of Fireball</div>
        <div>Wand of Magic Missiles</div>
        <div>Ring of Protection</div>
        <div>Cloak of Elvenkind</div>
        <div>Bag of Holding</div>
        <div>Rope of Climbing</div>
      </div>
    </ScrollArea>
  ),
};
