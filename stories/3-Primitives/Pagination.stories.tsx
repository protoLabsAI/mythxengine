import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, within } from "storybook/test";
import { Pagination } from "@mythxengine/glyphkit";

const meta: Meta<typeof Pagination> = {
  title: "3 Primitives/Pagination",
  component: Pagination,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Pagination>;

function Demo({ compact, count = 12 }: { compact?: boolean; count?: number }) {
  const [page, setPage] = React.useState(4);
  return <Pagination page={page} count={count} onPageChange={setPage} compact={compact} />;
}

export const Default: Story = {
  render: () => <Demo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("navigation", { name: "Pagination" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Go to page 4" })).toHaveAttribute(
      "aria-current",
      "page"
    );

    // Page selection moves aria-current; next/prev step from the current page.
    await userEvent.click(canvas.getByRole("button", { name: "Go to page 5" }));
    await expect(canvas.getByRole("button", { name: "Go to page 5" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(canvas.getByRole("button", { name: "Go to page 6" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    await userEvent.click(canvas.getByRole("button", { name: "Previous page" }));
    await expect(canvas.getByRole("button", { name: "Go to page 5" })).toHaveAttribute(
      "aria-current",
      "page"
    );
  },
};

export const ShortRange: Story = {
  render: () => <Demo count={5} />,
};

export const Compact: Story = {
  render: () => <Demo compact />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Page 4\/12/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(canvas.getByText(/Page 5\/12/)).toBeVisible();
  },
};

export const Disabled: Story = {
  render: () => <Pagination page={4} count={12} disabled />,
};
