import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { TraumaBadge } from "@/components/game/TraumaBadge";

const trauma = (name: string, description = "") => ({
  id: name.toLowerCase().replace(/\s+/g, "-"),
  name,
  description,
  acquiredAt: new Date(2026, 0, 1).toISOString(),
});

const meta: Meta<typeof TraumaBadge> = {
  title: "4 Game/Display/TraumaBadge",
  component: TraumaBadge,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div className="p-8 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof TraumaBadge>;

// ── Compact (HUD) ─────────────────────────────────────────────────────────────

export const CompactSingle: Story = {
  name: "Compact — 1 trauma",
  args: {
    compact: true,
    trauma: [trauma("Pushed Too Far", "Gained pushing past her limit.")],
  },
};

export const CompactMultiple: Story = {
  name: "Compact — 3 trauma",
  args: {
    compact: true,
    trauma: [
      trauma("Pushed Too Far", "Gained pushing past her limit."),
      trauma("Breaking Point", "Resisted a severe consequence."),
      trauma("Haunted", "Witnessed something she can't unsee."),
    ],
  },
};

export const CompactEmpty: Story = {
  name: "Compact — empty (renders nothing)",
  args: {
    compact: true,
    trauma: [],
  },
};

// ── Inline (CharacterDetailPanel) ─────────────────────────────────────────────

export const InlineSingle: Story = {
  name: "Inline — 1 trauma",
  args: {
    trauma: [trauma("Pushed Too Far", "Gained pushing past her limit.")],
  },
};

export const InlineMultiple: Story = {
  name: "Inline — 3 trauma",
  args: {
    trauma: [
      trauma("Pushed Too Far", "Gained pushing past her limit."),
      trauma("Breaking Point", "Resisted a severe consequence."),
      trauma("Haunted", "Witnessed something she can't unsee."),
    ],
  },
};
