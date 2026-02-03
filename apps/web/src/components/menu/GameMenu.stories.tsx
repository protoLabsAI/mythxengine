import type { Meta, StoryObj } from "@storybook/react";
import { GameMenu, type MenuOption } from "./GameMenu";

const sampleOptions: MenuOption[] = [
  {
    id: "play",
    label: "PLAY",
    description: "Continue or start a new adventure",
    href: "/solo",
    transitionStyle: "scanline",
  },
  {
    id: "worlds",
    label: "WORLDS",
    description: "Browse and manage world packs",
    href: "/worlds",
    transitionStyle: "wipe",
  },
  {
    id: "generate",
    label: "GENERATE",
    description: "Create a new world",
    href: "/generate",
    transitionStyle: "fade",
  },
  {
    id: "settings",
    label: "SETTINGS",
    description: "Configure your experience",
    href: "/settings",
    transitionStyle: "fade",
  },
];

const optionsWithAdmin: MenuOption[] = [
  ...sampleOptions,
  {
    id: "admin",
    label: "ADMIN",
    description: "Manage content (opens in new tab)",
    href: "/admin",
    external: true,
  },
];

const meta: Meta<typeof GameMenu> = {
  title: "Menu/GameMenu",
  component: GameMenu,
  parameters: {
    layout: "centered",
    nextjs: {
      appDirectory: true,
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-[400px]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof GameMenu>;

export const Default: Story = {
  args: {
    options: sampleOptions,
  },
};

export const WithTitle: Story = {
  args: {
    options: sampleOptions,
    title: "MAIN MENU",
  },
};

export const FewOptions: Story = {
  args: {
    options: sampleOptions.slice(0, 2),
    title: "QUICK MENU",
  },
};

export const WithAdminLink: Story = {
  args: {
    options: optionsWithAdmin,
  },
};
