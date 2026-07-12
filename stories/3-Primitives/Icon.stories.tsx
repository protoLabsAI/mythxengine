import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Icon, type IconSize } from "@mythxengine/glyphkit";
import {
  getAllIconIds,
  getIconIdsByCategory,
  type IconCategory,
} from "@mythxengine/glyphkit/icons";

const meta: Meta<typeof Icon> = {
  title: "3 Primitives/Icon",
  component: Icon,
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof Icon>;

const CATEGORIES: IconCategory[] = ["ui", "condition", "item", "genre"];
const SIZES: IconSize[] = ["xs", "sm", "md", "lg", "xl"];

function GallerySection({ category }: { category: IconCategory }) {
  const ids = getIconIdsByCategory(category);
  if (ids.length === 0) return null;
  return (
    <section style={{ marginBottom: 24 }}>
      <h3
        className="font-pixel"
        style={{ fontSize: "var(--typo-label, 11px)", marginBottom: 12, opacity: 0.7 }}
      >
        {category} ({ids.length})
      </h3>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))",
          gap: 8,
        }}
      >
        {ids.map((id) => (
          <div
            key={id}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              padding: 8,
              border: "1px solid color-mix(in srgb, var(--foreground-muted) 25%, transparent)",
            }}
          >
            <Icon name={id} size="md" aria-label={id} />
            <code style={{ fontSize: 9, opacity: 0.6, wordBreak: "break-all" }}>{id}</code>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Registry-driven gallery — renders every registered icon across all
 * categories. New icons show up here automatically.
 */
export const Gallery: Story = {
  render: () => (
    <div data-testid="icon-gallery" style={{ maxWidth: 900 }}>
      {CATEGORIES.map((category) => (
        <GallerySection key={category} category={category} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gallery = canvas.getByTestId("icon-gallery");
    const total = getAllIconIds().length;
    await expect(total).toBeGreaterThan(50);
    // Every registered icon renders (lazy default registration worked).
    await expect(gallery.querySelectorAll(".pixel-icon")).toHaveLength(total);
    // UI icons resolve to real SVGs, not the "?" fallback.
    await expect(canvas.getByLabelText("ui-close").querySelector("svg")).not.toBeNull();
  },
};

export const Sizes: Story = {
  render: () => (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 16 }} data-testid="icon-sizes">
      {SIZES.map((size) => (
        <div key={size} style={{ textAlign: "center" }}>
          <Icon name="ui-heart" size={size} aria-label={`heart-${size}`} />
          <div style={{ fontSize: 9, opacity: 0.6 }}>{size}</div>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("heart-xs")).toHaveStyle({ width: "16px" });
    await expect(canvas.getByLabelText("heart-xl")).toHaveStyle({ width: "64px" });
  },
};

export const EmojiFallback: Story = {
  args: { name: "condition-poisoned", size: "lg" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Condition icons have no SVG yet — the emoji fallback renders.
    await expect(canvas.getByRole("img", { hidden: true }).textContent).toContain("💀");
  },
};

export const UnknownIcon: Story = {
  args: { name: "does-not-exist" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { hidden: true }).textContent).toBe("?");
  },
};

export const Animated: Story = {
  render: () => (
    <div style={{ display: "flex", gap: 24 }}>
      <Icon name="ui-heart" size="lg" animation="pulse" aria-label="pulse" />
      <Icon name="ui-refresh" size="lg" animation="spin" aria-label="spin" />
      <Icon name="ui-warning" size="lg" animation="attention" aria-label="attention" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("pulse")).toBeVisible();
    await expect(canvas.getByLabelText("spin")).toBeVisible();
    await expect(canvas.getByLabelText("attention")).toBeVisible();
  },
};
