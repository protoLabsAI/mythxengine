import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Skeleton, SkeletonText, Card, CardHeader, CardContent } from "@mythxengine/glyphkit";

const meta: Meta<typeof Skeleton> = {
  title: "3 Primitives/Skeleton",
  component: Skeleton,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Skeleton>;

export const Bar: Story = {
  args: { className: "h-6 w-48" },
};

export const Circle: Story = {
  args: { circle: true, className: "h-12 w-12" },
};

export const Text: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <SkeletonText lines={4} />
    </div>
  ),
};

export const CardSkeleton: Story = {
  render: () => (
    <Card style={{ width: 320 }}>
      <CardHeader>
        <Skeleton className="h-6 w-32 mb-2" />
        <Skeleton className="h-4 w-48" />
      </CardHeader>
      <CardContent>
        <SkeletonText lines={3} />
      </CardContent>
    </Card>
  ),
};
