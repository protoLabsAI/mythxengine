import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useCallback } from "react";
import { GameChat, type ChatMessage } from "@/components/chat";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { TestOutcomeCard } from "@/components/game-events/TestOutcomeCard";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";

/**
 * GameChat is the custom 16-bit chat interface for MythxEngine.
 *
 * Replaces the default CopilotKit chat UI with a GlyphKit-themed
 * experience: pixel fonts, hard shadows, stepped animations, and
 * retro RPG aesthetics. Designed to render inline game event cards
 * (dice rolls, combat results, etc.) alongside narrative text.
 *
 * In production, `useCopilotChat()` provides message state and
 * agent communication. These stories use mock data for testing.
 */
const meta: Meta<typeof GameChat> = {
  title: "4 Game/GameChat",
  component: GameChat,
  parameters: {
    layout: "fullscreen",
    viewport: {
      defaultViewport: "retro4x3",
    },
  },
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)] p-4">
        <div className="h-full max-w-2xl mx-auto">
          <Story />
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof GameChat>;

// ─── Mock Data ──────────────────────────────────────────────────────────────

const explorationMessages: ChatMessage[] = [
  {
    id: "1",
    role: "assistant",
    content:
      "You stand at the entrance to the Darkwood Forest. Ancient trees loom overhead, their gnarled branches blocking most of the sunlight. A narrow path winds deeper into the shadows. To the east, you hear the faint sound of running water.",
  },
  {
    id: "2",
    role: "user",
    content: "I draw my sword and scout ahead, staying low in the undergrowth.",
  },
  {
    id: "3",
    role: "assistant",
    content:
      "You creep through the dense foliage. The forest floor is carpeted with fallen leaves that crunch softly underfoot. Let me check your Stealth...",
    inlineElement: (
      <TestOutcomeCard
        characterName="Elara the Swift"
        skill="Stealth"
        outcome="success"
        margin={3}
        position="risky"
        effect="standard"
        roll={18}
        expression="1d20+5"
        difficulty={15}
      />
    ),
  },
  {
    id: "4",
    role: "assistant",
    content:
      "You move like a shadow through the trees. Ahead, you spot a small clearing where three goblins huddle around a campfire, arguing over a torn map. They haven't noticed you. What do you do?",
  },
  {
    id: "5",
    role: "user",
    content: "I try to get a closer look at the map they're arguing about.",
  },
];

const combatMessages: ChatMessage[] = [
  {
    id: "1",
    role: "system",
    content: "Combat initiated! Roll for initiative.",
  },
  {
    id: "2",
    role: "assistant",
    content: "The goblin chieftain snarls and hurls a javelin at you! He attacks with fury...",
    inlineElement: (
      <AttackResultCard
        attackerName="Goblin Chieftain"
        defenderName="Elara the Swift"
        hit={true}
        damage={8}
        outcome="partial"
        defenderHp={57}
        defenderMaxHp={80}
        conditionsApplied={["bleeding"]}
      />
    ),
  },
  {
    id: "3",
    role: "assistant",
    content: "The javelin grazes your arm — you're bleeding but still standing. It's your turn!",
  },
  {
    id: "4",
    role: "user",
    content: "I slash at the chieftain with my enchanted blade!",
  },
  {
    id: "5",
    role: "assistant",
    content: "You lunge forward, blade gleaming with arcane energy!",
    inlineElement: (
      <AttackResultCard
        attackerName="Elara the Swift"
        defenderName="Goblin Chieftain"
        hit={true}
        damage={14}
        outcome="critical_success"
        defenderHp={21}
        defenderMaxHp={45}
      />
    ),
  },
  {
    id: "6",
    role: "assistant",
    content:
      "Critical hit! Your enchanted blade cleaves through the chieftain's crude armor. He staggers back, badly wounded but still dangerous. The other goblins hesitate — their leader is faltering.",
  },
];

const diceMessages: ChatMessage[] = [
  {
    id: "1",
    role: "assistant",
    content:
      "You approach the ancient door. Strange runes glow faintly along its frame. Roll Arcana to decipher them.",
  },
  {
    id: "2",
    role: "user",
    content: "I study the runes carefully, drawing on my training.",
  },
  {
    id: "3",
    role: "assistant",
    content: "You trace the glowing symbols with your finger...",
    inlineElement: <DiceRollCard expression="1d20+7" rolls={[14]} total={21} />,
  },
  {
    id: "4",
    role: "assistant",
    content:
      "The runes read: 'Only the worthy may pass. Speak the name of the first king.' This is an ancient Elvish ward — you recognize it from your studies at the academy.",
    inlineElement: (
      <TestOutcomeCard
        characterName="Grimrok the Wise"
        skill="Arcana"
        outcome="success"
        margin={6}
        position="controlled"
        effect="great"
        roll={21}
        expression="1d20+7"
        difficulty={15}
      />
    ),
  },
  {
    id: "5",
    role: "user",
    content: '"Aelindor" — I speak the name of the first Elvish king.',
  },
  {
    id: "6",
    role: "assistant",
    content:
      "The runes blaze with golden light. The door shudders and slowly swings open, revealing a vast chamber beyond. Dust motes dance in shafts of ancient light.",
  },
];

// ─── Interactive Story Wrapper ──────────────────────────────────────────────

function InteractiveChat({
  initialMessages = [],
  ...props
}: {
  initialMessages?: ChatMessage[];
} & Partial<React.ComponentProps<typeof GameChat>>) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [isLoading, setIsLoading] = useState(false);

  const handleSend = useCallback((content: string) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    // Simulate GM response after a delay
    setTimeout(() => {
      const gmMsg: ChatMessage = {
        id: `gm-${Date.now()}`,
        role: "assistant",
        content: `The Game Master considers your action: "${content}". The dice of fate are cast...`,
      };
      setMessages((prev) => [...prev, gmMsg]);
      setIsLoading(false);
    }, 2000);
  }, []);

  return <GameChat messages={messages} onSend={handleSend} isLoading={isLoading} {...props} />;
}

// ─── Stories ────────────────────────────────────────────────────────────────

/** Empty state with initial greeting */
export const Empty: Story = {
  render: () => (
    <GameChat
      messages={[]}
      onSend={() => {}}
      initialMessage="Your adventure begins here. What do you do?"
    />
  ),
};

/** Exploration scene with stealth check */
export const Exploration: Story = {
  render: () => (
    <GameChat messages={explorationMessages} onSend={() => {}} placeholder="What do you do?" />
  ),
};

/** Combat with attack results inline */
export const Combat: Story = {
  render: () => (
    <GameChat
      messages={combatMessages}
      onSend={() => {}}
      placeholder="It's your turn! What do you do?"
      title="Combat"
    />
  ),
};

/** Dice rolls and skill checks inline */
export const DiceRolls: Story = {
  render: () => <GameChat messages={diceMessages} onSend={() => {}} />,
};

/** Loading / typing indicator */
export const Loading: Story = {
  render: () => <GameChat messages={explorationMessages.slice(0, 2)} onSend={() => {}} isLoading />,
};

/** With status text (e.g., GM thinking) */
export const WithStatus: Story = {
  render: () => (
    <GameChat
      messages={explorationMessages.slice(0, 3)}
      onSend={() => {}}
      statusText="The GM contemplates your fate..."
      isLoading
    />
  ),
};

/** Input disabled (awaiting interactive response) */
export const InputDisabled: Story = {
  render: () => (
    <GameChat
      messages={combatMessages.slice(0, 3)}
      onSend={() => {}}
      inputDisabled
      statusText="Awaiting your decision..."
    />
  ),
};

/** Fully interactive — type messages and get mock GM responses */
export const Interactive: Story = {
  render: () => (
    <InteractiveChat
      initialMessages={[
        {
          id: "intro",
          role: "assistant",
          content:
            "Welcome, adventurer. You find yourself in a dimly lit tavern. A hooded figure beckons from a corner booth. The barkeep eyes you warily. What do you do?",
        },
      ]}
      placeholder="What do you do?"
    />
  ),
};

/** Full width — no max-width constraint */
export const FullWidth: Story = {
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <InteractiveChat initialMessages={explorationMessages} placeholder="What do you do?" />
  ),
};
