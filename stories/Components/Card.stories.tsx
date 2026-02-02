import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "../../apps/web/src/components/ui/card";
import { Badge } from "../../apps/web/src/components/ui/badge";
import { Input } from "../../apps/web/src/components/ui/input";
import { Label } from "../../apps/web/src/components/ui/label";

/**
 * Card is a container component with GlyphKit pixel-perfect theming.
 * Includes Header, Title, Description, Content, and Footer subcomponents.
 */
const meta: Meta<typeof Card> = {
  title: "Components/Card",
  component: Card,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[350px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "elevated", "outlined"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof Card>;

/**
 * Default card with header and content
 */
export const Default: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Character Sheet</CardTitle>
        <CardDescription>View and edit character details</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--foreground-muted)]">
          This is the main content area of the card. It can contain any content.
        </p>
      </CardContent>
    </Card>
  ),
};

/**
 * Elevated card with shadow effect
 */
export const Elevated: Story = {
  render: () => (
    <Card variant="elevated">
      <CardHeader>
        <CardTitle>Important Notice</CardTitle>
        <CardDescription>This card stands out from the background</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--foreground-muted)]">
          Elevated cards use a subtle shadow and elevated background color.
        </p>
      </CardContent>
    </Card>
  ),
};

/**
 * Outlined card with transparent background
 */
export const Outlined: Story = {
  render: () => (
    <Card variant="outlined">
      <CardHeader>
        <CardTitle>Minimal Style</CardTitle>
        <CardDescription>Border only, no background fill</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--foreground-muted)]">
          Outlined cards are more subtle and blend with the background.
        </p>
      </CardContent>
    </Card>
  ),
};

/**
 * Card with all sections
 */
export const FullCard: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Complete Card</CardTitle>
        <CardDescription>All card sections demonstrated</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--foreground-muted)]">
          This card includes header, content, and footer sections.
        </p>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <button className="px-3 py-1.5 text-sm font-pixel text-[var(--foreground-muted)] border-2 border-[var(--foreground-muted)]/30 rounded-none hover:border-[var(--foreground-muted)]/50 transition-colors">
          Cancel
        </button>
        <button className="px-3 py-1.5 text-sm font-pixel text-white bg-[var(--primary)] border-2 border-[var(--primary)] rounded-none hover:brightness-110 transition-all">
          Save
        </button>
      </CardFooter>
    </Card>
  ),
};

/**
 * Character card example
 */
export const CharacterCard: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Elara the Swift</CardTitle>
          <Badge variant="info" size="sm">Player</Badge>
        </div>
        <CardDescription>Level 5 Rogue</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex justify-between text-sm">
          <span className="text-[var(--foreground-muted)]">HP</span>
          <span className="font-mono text-green-400">32 / 45</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-[var(--foreground-muted)]">AC</span>
          <span className="font-mono text-[var(--foreground)]">16</span>
        </div>
        <div className="flex gap-2">
          <Badge variant="warning" size="sm">Poisoned</Badge>
          <Badge variant="secondary" size="sm">Hidden</Badge>
        </div>
      </CardContent>
      <CardFooter className="justify-between">
        <span className="text-xs text-[var(--foreground-muted)]">Initiative: +4</span>
        <button className="px-2 py-1 text-xs font-pixel text-[var(--accent)] border border-[var(--accent)]/50 rounded-none hover:bg-[var(--accent)]/10 transition-colors">
          View Sheet
        </button>
      </CardFooter>
    </Card>
  ),
};

/**
 * Item card example
 */
export const ItemCard: Story = {
  render: () => (
    <Card variant="elevated">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle pixelFont>Vorpal Blade</CardTitle>
          <Badge variant="default" size="sm">Legendary</Badge>
        </div>
        <CardDescription>Weapon (longsword), legendary</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm text-[var(--foreground-muted)]">
          +3 to attack and damage rolls. On a natural 20, the target must make a DC 15
          Constitution save or be decapitated.
        </div>
        <div className="flex gap-4 text-xs">
          <span className="text-[var(--foreground-muted)]">
            Damage: <span className="font-mono text-[var(--foreground)]">1d8+3</span>
          </span>
          <span className="text-[var(--foreground-muted)]">
            Type: <span className="text-[var(--foreground)]">Slashing</span>
          </span>
        </div>
      </CardContent>
    </Card>
  ),
};

/**
 * Form inside a card
 */
export const FormCard: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Create Character</CardTitle>
        <CardDescription>Enter your character details</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="char-name" variant="pixel">Name</Label>
          <Input id="char-name" variant="pixel" placeholder="Enter name..." />
        </div>
        <div className="space-y-2">
          <Label htmlFor="char-class" variant="pixel">Class</Label>
          <Input id="char-class" variant="pixel" placeholder="Choose class..." />
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <button className="px-3 py-1.5 text-sm font-pixel text-[var(--foreground-muted)] border-2 border-[var(--foreground-muted)]/30 rounded-none hover:border-[var(--foreground-muted)]/50 transition-colors">
          Cancel
        </button>
        <button className="px-3 py-1.5 text-sm font-pixel text-white bg-[var(--primary)] border-2 border-[var(--primary)] rounded-none hover:brightness-110 transition-all">
          Create
        </button>
      </CardFooter>
    </Card>
  ),
};

/**
 * Stat block card
 */
export const StatBlock: Story = {
  render: () => (
    <Card className="w-full">
      <CardHeader className="pb-2">
        <CardTitle>Goblin</CardTitle>
        <CardDescription>Small humanoid, neutral evil</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { stat: "STR", value: 8, mod: -1 },
            { stat: "DEX", value: 14, mod: 2 },
            { stat: "CON", value: 10, mod: 0 },
            { stat: "INT", value: 10, mod: 0 },
            { stat: "WIS", value: 8, mod: -1 },
            { stat: "CHA", value: 8, mod: -1 },
          ].map((s) => (
            <div key={s.stat} className="p-2 bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/20 rounded-none">
              <div className="text-[10px] font-pixel text-[var(--foreground-muted)]">{s.stat}</div>
              <div className="text-sm font-pixel text-[var(--foreground)]">{s.value}</div>
              <div className="text-xs font-mono text-[var(--foreground-muted)]">
                {s.mod >= 0 ? `+${s.mod}` : s.mod}
              </div>
            </div>
          ))}
        </div>
        <div className="pt-2 border-t-2 border-[var(--foreground-muted)]/20 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--foreground-muted)]">HP</span>
            <span className="font-mono text-[var(--foreground)]">7 (2d6)</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--foreground-muted)]">AC</span>
            <span className="font-mono text-[var(--foreground)]">15</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--foreground-muted)]">Speed</span>
            <span className="text-[var(--foreground)]">30 ft.</span>
          </div>
        </div>
      </CardContent>
    </Card>
  ),
};

/**
 * Multiple cards grid
 */
export const CardGrid: Story = {
  decorators: [
    (Story) => (
      <div className="w-[600px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Party</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-[var(--foreground-muted)]">4 members</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Encounters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-[var(--foreground-muted)]">12 planned</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Locations</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-[var(--foreground-muted)]">8 discovered</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>NPCs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-[var(--foreground-muted)]">23 met</div>
        </CardContent>
      </Card>
    </div>
  ),
};
