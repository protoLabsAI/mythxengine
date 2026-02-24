import type { Meta, StoryObj } from "@storybook/react";
import { DialogueBox } from "./DialogueBox";

const meta: Meta<typeof DialogueBox> = {
  title: "Fantasy/DialogueBox",
  component: DialogueBox,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 480 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof DialogueBox>;

export const WithPortrait: Story = {
  args: {
    speaker: "Elder Sage",
    portrait: "\uD83E\uDDD9",
    text: "Welcome, brave adventurer. The kingdom needs your help. Dark forces gather in the north, and only you can stop them.",
  },
};

export const InstantText: Story = {
  args: {
    speaker: "Guard Captain",
    portrait: "\u2694\uFE0F",
    text: "Halt! Who goes there? State your name and business in this city.",
    instant: true,
  },
};

export const NoPortrait: Story = {
  args: {
    speaker: "Mysterious Voice",
    text: "You feel a cold wind at your back. Something watches from the shadows...",
  },
};

export const NoSpeaker: Story = {
  args: {
    text: "The ancient tome reads: 'Only those pure of heart may pass through the Gate of Stars.'",
    instant: true,
  },
};

export const SlowTyping: Story = {
  args: {
    speaker: "Ghost",
    portrait: "\uD83D\uDC7B",
    text: "I... have... been... waiting...",
    typingSpeed: 80,
  },
};

export const FastTyping: Story = {
  args: {
    speaker: "Excited Merchant",
    portrait: "\uD83D\uDCB0",
    text: "You won't believe the deals I have for you today! Swords, potions, armor - everything a hero could need!",
    typingSpeed: 15,
  },
};

export const NoContinue: Story = {
  args: {
    speaker: "Narrator",
    text: "And so the journey begins...",
    showContinue: false,
    instant: true,
  },
};
