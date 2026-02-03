import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { DialogueStage } from "@/components/stage/DialogueStage";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";

const meta: Meta<typeof DialogueStage> = {
  title: "7 Screens/DialogueScreen",
  component: DialogueStage,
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
type Story = StoryObj<typeof DialogueStage>;

export const Default: Story = {
  args: {
    content: {
      npcId: "elder_sage",
      npcName: "Elder Sage",
      portrait: "🧙",
      text: "Welcome, brave adventurer. The kingdom has long awaited one such as yourself. Dark times are upon us, and only the worthy may stand against the coming shadow.",
    },
  },
};

export const WithResponses: Story = {
  args: {
    content: {
      npcId: "blacksmith",
      npcName: "Master Blacksmith",
      portrait: "🔨",
      text: "Aye, I can forge you a blade worthy of a hero. But first, I'll need some rare materials. What say you?",
      responses: [
        "I'll gather what you need.",
        "What materials do you require?",
        "Perhaps another time.",
      ],
    },
    onSelectResponse: (response: string) => {
      console.log("Selected:", response);
    },
  },
};

export const Merchant: Story = {
  args: {
    content: {
      npcId: "merchant",
      npcName: "Traveling Merchant",
      portrait: "🎭",
      text: "Greetings, friend! I have wares from the far corners of the realm. Potions, scrolls, and curiosities beyond imagination. Care to browse my selection?",
      responses: [
        "Show me your potions.",
        "Do you have any rare items?",
        "I'm just looking.",
        "Farewell.",
      ],
    },
  },
};

export const Villain: Story = {
  args: {
    content: {
      npcId: "dark_lord",
      npcName: "Lord Malachar",
      portrait: "💀",
      text: "So, the hero finally arrives. How... disappointing. I expected someone taller. No matter. Your interference ends here.",
      responses: [
        "I will stop you!",
        "Why are you doing this?",
        "[Attack]",
      ],
    },
  },
};

export const NoPortrait: Story = {
  args: {
    content: {
      npcId: "mysterious_voice",
      npcName: "Mysterious Voice",
      text: "You hear a whisper from the shadows, though you cannot see its source. 'The path ahead is treacherous. Trust no one... not even yourself.'",
    },
  },
};

export const ImagePortrait: Story = {
  args: {
    content: {
      npcId: "queen",
      npcName: "Queen Elara",
      portrait: "https://api.dicebear.com/7.x/pixel-art/svg?seed=queen&backgroundColor=9686ab",
      text: "Rise, champion. The realm recognizes your valor. You have proven yourself worthy of the highest honor we can bestow.",
      responses: [
        "I am honored, Your Majesty.",
        "What would you ask of me?",
      ],
    },
  },
};
