import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { NarrativeStage } from "@/components/stage/NarrativeStage";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";

const meta: Meta<typeof NarrativeStage> = {
  title: "7 Screens/NarrativeScreen",
  component: NarrativeStage,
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
type Story = StoryObj<typeof NarrativeStage>;

export const Default: Story = {
  args: {
    content: {
      location: "Forest Path",
      text: "The ancient trees tower above you, their branches forming a natural canopy that filters the sunlight into dancing patterns on the forest floor. A narrow path winds deeper into the woods, the air thick with the scent of pine and old earth.",
    },
  },
};

export const WithTitle: Story = {
  args: {
    content: {
      location: "Cave Entrance",
      title: "Into the Darkness",
      text: "The cave mouth yawns before you like the maw of some great beast. Cold air seeps from within, carrying whispers of forgotten depths. Your torch flickers uncertainly as you peer into the absolute darkness beyond.",
    },
  },
};

export const LongNarrative: Story = {
  args: {
    content: {
      location: "The King's Court",
      title: "An Audience with Royalty",
      text: `The great hall stretches before you, lined with marble columns that reach toward a vaulted ceiling painted with scenes of ancient battles. Courtiers in fine silks watch your approach with a mixture of curiosity and disdain.

At the far end, upon a throne of gilded oak, sits King Aldric the Wise. His crown gleams in the light of a hundred candles, and his eyes—sharp despite his advanced years—track your every movement.

"Approach, adventurer," his voice echoes through the hall. "We have much to discuss regarding the troubles in the northern provinces."`,
    },
  },
};

export const SciFiTheme: Story = {
  args: {
    content: {
      location: "Deck 7 - Cargo Bay",
      title: "Emergency Protocol",
      text: "Red emergency lights pulse through the corridor as klaxons wail their warning. The cargo bay doors have been breached. Through the cracked viewport, you can see the vast emptiness of space—and something moving in the darkness between the stars.",
    },
  },
  decorators: [
    (Story) => (
      <ScreenFrame effect="scanlines" className="h-screen">
        <Story />
      </ScreenFrame>
    ),
  ],
};

export const HorrorTheme: Story = {
  args: {
    content: {
      location: "Abandoned Asylum",
      title: "Wing B - Patient Records",
      text: "The filing cabinets stand in rows like silent sentinels. Dust motes drift through the single shaft of moonlight from the broken window. One drawer hangs open, papers scattered across the floor. Someone was here recently. The footprints in the dust lead deeper into the building... and they're not alone.",
    },
  },
  decorators: [
    (Story) => (
      <ScreenFrame effect="vignette" className="h-screen">
        <Story />
      </ScreenFrame>
    ),
  ],
};
