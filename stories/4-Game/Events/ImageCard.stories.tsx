import type { Meta, StoryObj } from "@storybook/react";
import { ImageCard } from "@/components/game-events/ImageCard";

const meta: Meta<typeof ImageCard> = {
  title: "4 Game/Events/ImageCard",
  component: ImageCard,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 400 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ImageCard>;

const PLACEHOLDER_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='512' height='512'%3E%3Crect fill='%231a1a2e' width='512' height='512'/%3E%3Ctext x='256' y='256' text-anchor='middle' fill='%23a78bfa' font-size='24'%3EScene Image%3C/text%3E%3C/svg%3E";

const PORTRAIT_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='512' height='512'%3E%3Crect fill='%231a1a2e' width='512' height='512'/%3E%3Ccircle cx='256' cy='200' r='80' fill='%23a78bfa' opacity='0.3'/%3E%3Ctext x='256' y='350' text-anchor='middle' fill='%23a78bfa' font-size='20'%3EPortrait%3C/text%3E%3C/svg%3E";

const ITEM_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='512' height='512'%3E%3Crect fill='%231a1a2e' width='512' height='512'/%3E%3Ctext x='256' y='256' text-anchor='middle' fill='%23facc15' font-size='48'%3E⚔%3C/text%3E%3C/svg%3E";

export const SceneImage: Story = {
  args: {
    imageUrl: PLACEHOLDER_IMAGE,
    imageType: "scene",
    entityName: "The Sunken Cathedral",
    caption: "A crumbling cathedral half-submerged in dark water",
  },
};

export const Portrait: Story = {
  args: {
    imageUrl: PORTRAIT_PLACEHOLDER,
    imageType: "portrait",
    entityName: "Thorne Ashwood",
    caption: "A weathered half-elf ranger with a scar across one eye",
  },
};

export const ItemArt: Story = {
  args: {
    imageUrl: ITEM_PLACEHOLDER,
    imageType: "item",
    entityName: "Frostbrand Sword",
    caption: "A blade that hums with cold energy",
  },
};

export const SceneNoCaption: Story = {
  args: {
    imageUrl: PLACEHOLDER_IMAGE,
    imageType: "scene",
    entityName: "Darkwood Forest",
  },
};

export const LoadingScene: Story = {
  args: {
    imageUrl: "",
    imageType: "scene",
    status: "executing",
  },
};

export const LoadingPortrait: Story = {
  args: {
    imageUrl: "",
    imageType: "portrait",
    status: "inProgress",
  },
};
