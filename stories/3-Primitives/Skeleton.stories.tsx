import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Skeleton, SkeletonText, Card, CardHeader, CardContent } from "@mythxengine/glyphkit";

const meta: Meta<typeof Skeleton> = {
  title: "3 Primitives/Skeleton",
  component: Skeleton,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Skeleton>;

export const Bar: Story = {
  render: () => <Skeleton className="h-6 w-48" data-testid="skeleton" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const skeleton = canvas.getByTestId("skeleton");
    // Placeholder chrome: hidden from assistive tech, pulsing via the
    // glyphkit keyframes from the utility stylesheet.
    await expect(skeleton).toHaveAttribute("aria-hidden", "true");
    await expect(skeleton.className).toContain("glyphkit-skeleton-pulse");
  },
};

export const Circle: Story = {
  render: () => <Skeleton circle className="h-12 w-12" data-testid="skeleton" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("skeleton").className).toContain("rounded-full");
  },
};

export const Text: Story = {
  render: () => (
    <div style={{ width: 320 }} data-testid="skeleton-text">
      <SkeletonText lines={4} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const wrapper = canvas.getByTestId("skeleton-text");
    await expect(wrapper.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
  },
};

export const CardSkeleton: Story = {
  render: () => (
    <Card style={{ width: 320 }} data-testid="card-skeleton">
      <CardHeader>
        <Skeleton className="h-6 w-32 mb-2" />
        <Skeleton className="h-4 w-48" />
      </CardHeader>
      <CardContent>
        <SkeletonText lines={3} />
      </CardContent>
    </Card>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByTestId("card-skeleton");
    // 2 header bars + 3 text lines
    await expect(card.querySelectorAll('[aria-hidden="true"]')).toHaveLength(5);
  },
};
