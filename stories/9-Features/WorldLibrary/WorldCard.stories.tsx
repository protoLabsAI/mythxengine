import type { Meta, StoryObj } from "@storybook/react";
import { WorldCard, WorldCardSkeleton } from "@/components/world-library/WorldCard";

/**
 * WorldCard displays a preview of a world pack with genre, tier,
 * session count, and other metadata. Used in the world library browser.
 */
const meta: Meta<typeof WorldCard> = {
  title: "9 Features/WorldLibrary/WorldCard",
  component: WorldCard,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    genre: {
      control: "select",
      options: ["fantasy", "scifi", "horror", "paranoia", "dungeon"],
    },
    tier: {
      control: "select",
      options: ["starter", "community", "premium", "custom"],
    },
  },
  decorators: [
    (Story) => (
      <div style={{ width: "320px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof WorldCard>;

/**
 * Default world card with fantasy genre
 */
export const Default: Story = {
  args: {
    id: "world-1",
    name: "Darkwood Chronicles",
    description: "A dark fantasy setting where ancient forests hide terrible secrets and forgotten gods stir in their slumber.",
    genre: "fantasy",
    tier: "starter",
    sessionsCount: 42,
    author: "GlyphKit Team",
    tags: ["dark fantasy", "exploration", "mystery"],
  },
};

/**
 * Sci-fi world with premium tier
 */
export const SciFi: Story = {
  args: {
    id: "world-2",
    name: "Neon Sprawl",
    description: "Cyberpunk megacity where corporations wage shadow wars and hackers fight for freedom.",
    genre: "scifi",
    tier: "premium",
    sessionsCount: 128,
    author: "CyberPunk Studios",
    tags: ["cyberpunk", "noir", "hacking"],
  },
};

/**
 * Horror world with community tier
 */
export const Horror: Story = {
  args: {
    id: "world-3",
    name: "The Haunting",
    description: "Victorian-era cosmic horror where reality fractures and eldritch truths await.",
    genre: "horror",
    tier: "community",
    sessionsCount: 23,
    author: "DarkMind",
    tags: ["cosmic horror", "investigation", "survival"],
  },
};

/**
 * Custom world (user-created)
 */
export const Custom: Story = {
  args: {
    id: "world-4",
    name: "My Campaign World",
    description: "A custom homebrew setting for my gaming group.",
    genre: "fantasy",
    tier: "custom",
    sessionsCount: 5,
    isOwned: true,
    tags: ["homebrew"],
  },
};

/**
 * Owned world shows a checkmark indicator
 */
export const Owned: Story = {
  args: {
    id: "world-5",
    name: "Starter Fantasy",
    description: "The classic fantasy adventure pack - included with your subscription.",
    genre: "fantasy",
    tier: "starter",
    sessionsCount: 1024,
    author: "GlyphKit Team",
    isOwned: true,
    tags: ["classic", "beginner-friendly"],
  },
};

/**
 * Minimal card without optional fields
 */
export const Minimal: Story = {
  args: {
    id: "world-6",
    name: "Untitled World",
    genre: "dungeon",
  },
};

/**
 * Card with many tags (shows truncation)
 */
export const ManyTags: Story = {
  args: {
    id: "world-7",
    name: "Tag Heavy World",
    description: "A world with many tags to demonstrate tag truncation.",
    genre: "fantasy",
    tier: "community",
    sessionsCount: 15,
    tags: ["fantasy", "magic", "dragons", "elves", "dwarves", "orcs", "quests"],
  },
};

/**
 * Long description (shows line clamping)
 */
export const LongDescription: Story = {
  args: {
    id: "world-8",
    name: "Verbose World",
    description: "This is a very long description that should be truncated after two lines. It contains a lot of text that describes the world in great detail, including its history, geography, cultures, and major conflicts. All of this information would overflow without proper text handling.",
    genre: "fantasy",
    tier: "starter",
    sessionsCount: 7,
  },
};

/**
 * Loading skeleton state
 */
export const Skeleton: Story = {
  render: () => <WorldCardSkeleton />,
};

/**
 * Grid of cards (as they appear in the library)
 */
export const Grid: Story = {
  render: () => (
    <div style={{ width: "680px" }}>
      <div className="grid grid-cols-2 gap-4">
        <WorldCard
          id="w1"
          name="Darkwood Chronicles"
          description="Dark fantasy exploration"
          genre="fantasy"
          tier="starter"
          sessionsCount={42}
        />
        <WorldCard
          id="w2"
          name="Neon Sprawl"
          description="Cyberpunk megacity"
          genre="scifi"
          tier="premium"
          sessionsCount={128}
        />
        <WorldCard
          id="w3"
          name="The Haunting"
          description="Victorian cosmic horror"
          genre="horror"
          tier="community"
          sessionsCount={23}
        />
        <WorldCard
          id="w4"
          name="My Campaign"
          description="Custom homebrew"
          genre="fantasy"
          tier="custom"
          sessionsCount={5}
          isOwned
        />
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};

/**
 * Loading grid with skeletons
 */
export const LoadingGrid: Story = {
  render: () => (
    <div style={{ width: "680px" }}>
      <div className="grid grid-cols-2 gap-4">
        <WorldCardSkeleton />
        <WorldCardSkeleton />
        <WorldCardSkeleton />
        <WorldCardSkeleton />
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};
