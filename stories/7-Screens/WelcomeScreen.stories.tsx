import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { WelcomeStage } from "@/components/stage/WelcomeStage";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";

const meta: Meta<typeof WelcomeStage> = {
  title: "7 Screens/WelcomeScreen",
  component: WelcomeStage,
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
type Story = StoryObj<typeof WelcomeStage>;

export const Default: Story = {
  args: {},
};

export const CustomTitle: Story = {
  args: {
    content: {
      title: "THE CRYSTAL CAVES",
      subtitle: "Press any key to begin your journey...",
    },
  },
};

export const WithScanlines: Story = {
  args: {
    content: {
      title: "NEON TERMINAL",
      subtitle: "Initialize connection...",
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
      title: "SHADOW REALM",
      subtitle: "Enter if you dare...",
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
