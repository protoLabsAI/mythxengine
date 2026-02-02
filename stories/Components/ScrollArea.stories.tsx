import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ScrollArea } from "../../apps/web/src/components/ui/scroll-area";

/**
 * ScrollArea is a scrollable container with GlyphKit pixel-perfect theming.
 * Provides consistent scrolling behavior with optional pixel-style scrollbars.
 */
const meta: Meta<typeof ScrollArea> = {
  title: "Components/ScrollArea",
  component: ScrollArea,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "pixel"],
    },
    pixelScrollbar: { control: "boolean" },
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
 * Default scroll area with GlyphKit theming
 */
export const Default: Story = {
  render: () => (
    <ScrollArea className="h-[200px] w-[350px] rounded-none border-2 border-[var(--foreground-muted)]/30 p-4 bg-[var(--surface)]">
      <div className="space-y-4">
        <h4 className="text-sm font-pixel text-[var(--foreground)]">Scroll Content</h4>
        <p className="text-sm text-[var(--foreground-muted)]">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do
          eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad
          minim veniam, quis nostrud exercitation ullamco laboris.
        </p>
        <p className="text-sm text-[var(--foreground-muted)]">
          Duis aute irure dolor in reprehenderit in voluptate velit esse cillum
          dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non
          proident.
        </p>
        <p className="text-sm text-[var(--foreground-muted)]">
          Sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut
          perspiciatis unde omnis iste natus error sit voluptatem accusantium.
        </p>
        <p className="text-sm text-[var(--foreground-muted)]">
          Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut
          fugit, sed quia consequuntur magni dolores eos qui ratione.
        </p>
      </div>
    </ScrollArea>
  ),
};

/**
 * Pixel variant with custom scrollbar styling
 */
export const PixelVariant: Story = {
  render: () => (
    <ScrollArea
      variant="pixel"
      pixelScrollbar
      className="h-[200px] w-[350px] border-2 border-[var(--foreground-muted)]/30 p-4 bg-[var(--surface)]"
    >
      <div className="space-y-4">
        <h4 className="text-sm font-pixel text-[var(--foreground)]">SCROLL CONTENT</h4>
        <p className="text-sm text-[var(--foreground-muted)] font-pixel">
          This scroll area uses the pixel variant with custom scrollbar styling
          that matches the retro 16-bit aesthetic.
        </p>
        <p className="text-sm text-[var(--foreground-muted)] font-pixel">
          The scrollbar has a chunky appearance with themed colors from CSS
          variables for full whitelabel support.
        </p>
        <p className="text-sm text-[var(--foreground-muted)] font-pixel">
          Scroll down to see more content and test the scrollbar behavior.
        </p>
        <p className="text-sm text-[var(--foreground-muted)] font-pixel">
          Works across all five genre themes: Fantasy, Sci-Fi, Horror, Modern,
          and Steampunk.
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
      <ScrollArea
        variant="pixel"
        pixelScrollbar
        className="h-[300px] w-[250px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)]"
      >
        <div className="p-4">
          <h4 className="text-sm font-pixel text-[var(--foreground)] mb-3">ITEM LIST</h4>
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-2 rounded-none border-2 border-[var(--foreground-muted)]/20 bg-[var(--surface-elevated)] text-sm text-[var(--foreground-secondary)] hover:border-[var(--accent)]/50 hover:text-[var(--foreground)] cursor-pointer transition-colors"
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
      <ScrollArea
        variant="pixel"
        pixelScrollbar
        className="h-[280px] w-[320px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)]"
      >
        <div className="p-3 space-y-2">
          {characters.map((char) => (
            <div
              key={char.name}
              className="p-3 rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]"
            >
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-sm font-pixel text-[var(--foreground)]">
                    {char.name}
                  </div>
                  <div className="text-xs text-[var(--foreground-muted)]">
                    Level {char.level} {char.class}
                  </div>
                </div>
                <div className="text-xs text-green-400 font-mono">{char.hp}</div>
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
      <ScrollArea
        variant="pixel"
        pixelScrollbar
        className="w-[400px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)] overflow-x-auto"
      >
        <div className="flex gap-3 p-4" style={{ width: "max-content" }}>
          {items.map((item) => (
            <div
              key={item}
              className="w-24 h-24 flex items-center justify-center rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)] text-[var(--foreground-secondary)] font-pixel flex-shrink-0"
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

    // Keep semantic colors for log types - these indicate game state
    const typeColors: Record<string, string> = {
      combat: "text-red-400",
      roll: "text-yellow-400",
      damage: "text-orange-400",
      status: "text-blue-400",
      spell: "text-purple-400",
    };

    return (
      <ScrollArea
        variant="pixel"
        pixelScrollbar
        className="h-[250px] w-[450px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--background)]"
      >
        <div className="p-2 space-y-1 font-mono text-xs">
          {logs.map((log, i) => (
            <div key={`${log.time}-${i}`} className="flex gap-2">
              <span className="text-[var(--foreground-muted)]/50">[{log.time}]</span>
              <span className={typeColors[log.type] || "text-[var(--foreground-muted)]"}>{log.message}</span>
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
    <ScrollArea
      variant="pixel"
      pixelScrollbar
      className="h-[300px] w-[400px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)] p-4"
    >
      <h3 className="text-sm font-pixel text-[var(--foreground)] mb-3">PARTY MEMBERS</h3>

      <div className="space-y-4">
        <div className="p-3 rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]">
          <div className="text-sm font-pixel text-[var(--foreground)] mb-2">Elara - Inventory</div>
          <ScrollArea pixelScrollbar className="h-[80px] bg-[var(--background)] rounded-none border border-[var(--foreground-muted)]/20 p-2">
            <div className="space-y-1 text-xs text-[var(--foreground-muted)]">
              <div>Shortsword +1</div>
              <div>Leather Armor</div>
              <div>Thieves Tools</div>
              <div>Rope (50ft)</div>
              <div>Healing Potion x2</div>
              <div>Gold: 45</div>
            </div>
          </ScrollArea>
        </div>

        <div className="p-3 rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]">
          <div className="text-sm font-pixel text-[var(--foreground)] mb-2">Theron - Inventory</div>
          <ScrollArea pixelScrollbar className="h-[80px] bg-[var(--background)] rounded-none border border-[var(--foreground-muted)]/20 p-2">
            <div className="space-y-1 text-xs text-[var(--foreground-muted)]">
              <div>Longsword</div>
              <div>Shield</div>
              <div>Chain Mail</div>
              <div>Javelin x3</div>
              <div>Healing Potion x1</div>
              <div>Gold: 32</div>
            </div>
          </ScrollArea>
        </div>

        <div className="p-3 rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]">
          <div className="text-sm font-pixel text-[var(--foreground)] mb-2">Grimrok - Inventory</div>
          <ScrollArea pixelScrollbar className="h-[80px] bg-[var(--background)] rounded-none border border-[var(--foreground-muted)]/20 p-2">
            <div className="space-y-1 text-xs text-[var(--foreground-muted)]">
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
    <ScrollArea
      variant="pixel"
      pixelScrollbar
      className="h-[100px] w-[200px] border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)] p-2"
    >
      <div className="space-y-1 text-xs text-[var(--foreground-muted)]">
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
