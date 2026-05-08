import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { DialogueBox } from "@/components/fantasy/DialogueBox";

/**
 * DialogueBox displays NPC dialogue with an optional typewriter effect.
 * Classic RPG dialogue box with character portrait and speaker name.
 *
 * The typewriter is `instant: true` by default in production — the chat
 * surface already streams from the LLM, and double-streaming renders wonky.
 * Stories below pass `instant: false` to opt into the demo typewriter.
 */
const meta: Meta<typeof DialogueBox> = {
  title: "4 Game/Windows/DialogueBox",
  component: DialogueBox,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    typingSpeed: {
      control: { type: "range", min: 10, max: 100, step: 10 },
    },
    instant: { control: "boolean" },
    showContinue: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof DialogueBox>;

/**
 * Default dialogue box with typewriter effect
 */
export const Default: Story = {
  args: {
    speaker: "Elder Sage",
    portrait: "https://placehold.co/64x64/4a3c8c/ffffff?text=Sage",
    text: "Welcome, brave adventurer. The kingdom needs your help. Dark forces gather in the east, and only you can stop them.",
    typingSpeed: 30,
    showContinue: true,
    instant: false,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Instant display (no typewriter effect)
 */
export const Instant: Story = {
  args: {
    speaker: "Merchant",
    portrait: "https://placehold.co/64x64/8c5a3c/ffffff?text=Mer",
    text: "Welcome to my shop! I have the finest wares in all the land. Take a look around!",
    instant: true,
    showContinue: true,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Without portrait
 */
export const NoPortrait: Story = {
  args: {
    speaker: "Mysterious Voice",
    text: "You sense a presence watching you from the shadows...",
    typingSpeed: 40,
    instant: false,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Without speaker name
 */
export const NoSpeaker: Story = {
  args: {
    portrait: "https://placehold.co/64x64/333333/ffffff?text=%3F",
    text: "A strange symbol glows on the ancient door. It seems to respond to your touch.",
    typingSpeed: 30,
    instant: false,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Fast typing speed
 */
export const FastTyping: Story = {
  args: {
    speaker: "Excited Child",
    portrait: "https://placehold.co/64x64/c97acb/ffffff?text=Kid",
    text: "Oh wow! Are you a real adventurer? Can I see your sword? Do you fight dragons? Have you been to the capital?",
    typingSpeed: 15,
    instant: false,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Slow typing speed
 */
export const SlowTyping: Story = {
  args: {
    speaker: "Ancient Dragon",
    portrait: "https://placehold.co/64x64/8a1a1a/ffffff?text=Drgn",
    text: "Mortal... you dare enter my domain? Very well... let us see if you are worthy...",
    typingSpeed: 80,
    instant: false,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Long dialogue text
 */
export const LongText: Story = {
  args: {
    speaker: "Lorekeeper",
    portrait: "https://placehold.co/64x64/3a5c8c/ffffff?text=Lore",
    text: "Long ago, when the world was young and the gods still walked among mortals, there existed a great kingdom of unparalleled beauty and power. Its towers reached the clouds, and its gardens bloomed with flowers that sang with the voices of angels. But pride and ambition corrupted its rulers, and in their hubris, they sought to challenge the heavens themselves. The gods, in their wrath, struck down the kingdom, and now only ruins remain where once stood the greatest civilization the world has ever known.",
    typingSpeed: 25,
    instant: false,
  },
  render: (args) => (
    <div className="w-[600px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Different character portraits
 */
export const CharacterPortraits: Story = {
  render: () => (
    <div className="w-[500px] space-y-4">
      <DialogueBox
        speaker="Knight"
        portrait="https://placehold.co/64x64/4a4a4a/ffffff?text=Knt"
        text="For honor and glory!"
        instant
      />
      <DialogueBox
        speaker="Witch"
        portrait="https://placehold.co/64x64/4a2c5a/ffffff?text=Wch"
        text="Eye of newt and wing of bat..."
        instant
      />
      <DialogueBox
        speaker="King"
        portrait="https://placehold.co/64x64/8c6a1a/ffffff?text=Kng"
        text="You have served the realm well."
        instant
      />
      <DialogueBox
        speaker="Goblin"
        portrait="https://placehold.co/64x64/3a5c2c/ffffff?text=Gob"
        text="Gib me your shinies!"
        instant
      />
      <DialogueBox
        speaker="Ghost"
        portrait="https://placehold.co/64x64/cccccc/333333?text=Gho"
        text="I have been waiting for someone like you..."
        instant
      />
    </div>
  ),
};

/**
 * Without continue indicator
 */
export const NoContinueIndicator: Story = {
  args: {
    speaker: "Tutorial",
    portrait: "https://placehold.co/64x64/c98c1a/ffffff?text=Tip",
    text: "Press SPACE to continue dialogue.",
    showContinue: false,
    instant: true,
  },
  render: (args) => (
    <div className="w-[500px]">
      <DialogueBox {...args} />
    </div>
  ),
};

/**
 * Interactive dialogue sequence
 */
export const DialogueSequence: Story = {
  render: () => {
    const dialogues = [
      {
        speaker: "Old Man",
        portrait: "https://placehold.co/64x64/6a4c2c/ffffff?text=Old",
        text: "Ah, a traveler! Please, come closer.",
      },
      {
        speaker: "Old Man",
        portrait: "https://placehold.co/64x64/6a4c2c/ffffff?text=Old",
        text: "I have a task that requires someone of your... particular skills.",
      },
      {
        speaker: "Old Man",
        portrait: "https://placehold.co/64x64/6a4c2c/ffffff?text=Old",
        text: "There is a cave to the north. Inside lies a treasure beyond imagination.",
      },
      {
        speaker: "Old Man",
        portrait: "https://placehold.co/64x64/6a4c2c/ffffff?text=Old",
        text: "But beware! The cave is guarded by a fearsome beast.",
      },
      {
        speaker: "Old Man",
        portrait: "https://placehold.co/64x64/6a4c2c/ffffff?text=Old",
        text: "Will you accept this quest?",
      },
    ];

    const [currentIndex, setCurrentIndex] = useState(0);
    const [isTyping, setIsTyping] = useState(true);

    const handleComplete = () => {
      setIsTyping(false);
    };

    const handleClick = () => {
      if (!isTyping && currentIndex < dialogues.length - 1) {
        setCurrentIndex(currentIndex + 1);
        setIsTyping(true);
      }
    };

    return (
      <div className="w-[500px]">
        <div className="text-xs text-gray-500 mb-2">
          Dialogue {currentIndex + 1} of {dialogues.length}
          {!isTyping &&
            currentIndex < dialogues.length - 1 &&
            " - Click or press Enter to continue"}
        </div>
        <button type="button" onClick={handleClick} className="cursor-pointer w-full text-left">
          <DialogueBox
            key={currentIndex}
            {...dialogues[currentIndex]}
            onComplete={handleComplete}
            typingSpeed={25}
            instant={false}
          />
        </button>
      </div>
    );
  },
};
