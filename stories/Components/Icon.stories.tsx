import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  Icon,
  getAllIconIds,
  getIconsByCategory,
  type IconSize,
} from "../../packages/mythx-theme/src/index.js";

/**
 * Icon component from GlyphKit - renders icons from the icon registry
 * with support for multiple sizes, animations, and emoji fallbacks.
 */
const meta: Meta<typeof Icon> = {
  title: "Components/Icon",
  component: Icon,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    name: {
      control: "select",
      options: getAllIconIds(),
      description: "Icon name from the registry",
    },
    size: {
      control: "radio",
      options: ["xs", "sm", "md", "lg", "xl"],
      description: "Size preset (16px to 64px)",
    },
    animation: {
      control: "select",
      options: [undefined, "pulse", "bob", "blink", "spin", "wiggle", "attention"],
      description: "Animation variant",
    },
    fallback: {
      control: "radio",
      options: ["emoji", "none"],
      description: "Fallback behavior when icon not found",
    },
  },
};

export default meta;
type Story = StoryObj<typeof Icon>;

// Basic icon display
export const Default: Story = {
  args: {
    name: "ui-check",
    size: "md",
  },
};

// All UI icons
export const UIIcons: Story = {
  render: () => {
    const uiIcons = getIconsByCategory("ui");
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          UI Icons ({uiIcons.length})
        </h3>
        <div className="grid grid-cols-6 gap-4">
          {getAllIconIds()
            .filter((id) => id.startsWith("ui-"))
            .map((id) => (
              <div
                key={id}
                className="flex flex-col items-center gap-2 p-3"
                style={{
                  background: "var(--surface-elevated)",
                  border: "2px solid var(--foreground-muted)",
                }}
              >
                <Icon name={id} size="md" />
                <span
                  className="text-[8px] font-pixel text-center"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  {id.replace("ui-", "")}
                </span>
              </div>
            ))}
        </div>
      </div>
    );
  },
  parameters: {
    layout: "fullscreen",
  },
};

// All condition icons
export const ConditionIcons: Story = {
  render: () => {
    const conditionIcons = getIconsByCategory("condition");
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Condition Icons ({conditionIcons.length})
        </h3>
        <div className="grid grid-cols-8 gap-3">
          {getAllIconIds()
            .filter((id) => id.startsWith("condition-"))
            .map((id) => (
              <div
                key={id}
                className="flex flex-col items-center gap-1 p-2"
                style={{
                  background: "var(--surface-elevated)",
                  border: "2px solid var(--foreground-muted)",
                }}
              >
                <Icon name={id} size="sm" />
                <span
                  className="text-[6px] font-pixel text-center"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  {id.replace("condition-", "")}
                </span>
              </div>
            ))}
        </div>
      </div>
    );
  },
  parameters: {
    layout: "fullscreen",
  },
};

// Genre icons
export const GenreIcons: Story = {
  render: () => {
    const genres = ["fantasy", "scifi", "paranoia", "horror", "dungeon"];
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Genre Icons
        </h3>
        <div className="flex gap-6">
          {genres.map((genre) => (
            <div
              key={genre}
              className="flex flex-col items-center gap-2 p-4"
              style={{
                background: "var(--surface-elevated)",
                border: "2px solid var(--foreground-muted)",
              }}
            >
              <Icon name={`genre-${genre}`} size="lg" />
              <span
                className="text-[10px] font-pixel capitalize"
                style={{ color: "var(--foreground-muted)" }}
              >
                {genre}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  },
};

// Size comparison
export const Sizes: Story = {
  render: () => {
    const sizes: IconSize[] = ["xs", "sm", "md", "lg", "xl"];
    const sizeLabels: Record<IconSize, string> = {
      xs: "16px",
      sm: "24px",
      md: "32px",
      lg: "48px",
      xl: "64px",
    };

    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Icon Sizes
        </h3>
        <div className="flex items-end gap-6">
          {sizes.map((size) => (
            <div
              key={size}
              className="flex flex-col items-center gap-2 p-4"
              style={{
                background: "var(--surface-elevated)",
                border: "2px solid var(--foreground-muted)",
              }}
            >
              <Icon name="ui-star" size={size} />
              <span
                className="text-[10px] font-pixel"
                style={{ color: "var(--foreground-muted)" }}
              >
                {size} ({sizeLabels[size]})
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  },
};

// With animations
export const Animations: Story = {
  render: () => {
    const animations = ["pulse", "bob", "blink", "spin", "wiggle", "attention"] as const;

    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Animation Variants
        </h3>
        <div className="flex gap-6">
          {animations.map((anim) => (
            <div
              key={anim}
              className="flex flex-col items-center gap-2 p-4"
              style={{
                background: "var(--surface-elevated)",
                border: "2px solid var(--foreground-muted)",
              }}
            >
              <Icon name="ui-star" size="lg" animation={anim} />
              <span
                className="text-[10px] font-pixel"
                style={{ color: "var(--foreground-muted)" }}
              >
                {anim}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  },
};

// SVG vs Emoji comparison
export const SVGvsEmoji: Story = {
  render: () => {
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          SVG Icons vs Emoji Fallbacks
        </h3>
        <p
          className="text-xs mb-4"
          style={{ color: "var(--foreground-muted)" }}
        >
          UI icons use pixel-perfect SVG. Condition/genre icons currently use emoji fallbacks.
        </p>
        <div className="flex gap-8">
          <div className="p-4" style={{ border: "2px solid var(--success)" }}>
            <h4
              className="font-pixel text-xs mb-3"
              style={{ color: "var(--success)" }}
            >
              SVG (Pixelarticons)
            </h4>
            <div className="flex gap-3">
              <Icon name="ui-check" size="lg" />
              <Icon name="ui-close" size="lg" />
              <Icon name="ui-arrow-right" size="lg" />
              <Icon name="ui-star" size="lg" />
            </div>
          </div>
          <div className="p-4" style={{ border: "2px solid var(--warning)" }}>
            <h4
              className="font-pixel text-xs mb-3"
              style={{ color: "var(--warning)" }}
            >
              Emoji Fallback
            </h4>
            <div className="flex gap-3">
              <Icon name="condition-poisoned" size="lg" />
              <Icon name="condition-stunned" size="lg" />
              <Icon name="genre-fantasy" size="lg" />
              <Icon name="genre-horror" size="lg" />
            </div>
          </div>
        </div>
      </div>
    );
  },
};

// Colored icons (inherits from parent)
export const Colors: Story = {
  render: () => {
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Icons Inherit Color
        </h3>
        <p
          className="text-xs mb-4"
          style={{ color: "var(--foreground-muted)" }}
        >
          SVG icons use <code>currentColor</code> - they inherit text color from parent.
        </p>
        <div className="flex gap-6">
          <div
            className="p-4 flex items-center gap-2"
            style={{ color: "var(--success)" }}
          >
            <Icon name="ui-check" size="md" />
            <span className="font-pixel text-xs">Success</span>
          </div>
          <div
            className="p-4 flex items-center gap-2"
            style={{ color: "var(--error)" }}
          >
            <Icon name="ui-close" size="md" />
            <span className="font-pixel text-xs">Error</span>
          </div>
          <div
            className="p-4 flex items-center gap-2"
            style={{ color: "var(--warning)" }}
          >
            <Icon name="ui-warning" size="md" />
            <span className="font-pixel text-xs">Warning</span>
          </div>
          <div
            className="p-4 flex items-center gap-2"
            style={{ color: "var(--info)" }}
          >
            <Icon name="ui-info" size="md" />
            <span className="font-pixel text-xs">Info</span>
          </div>
        </div>
      </div>
    );
  },
};

// Unknown icon fallback
export const Fallback: Story = {
  render: () => {
    return (
      <div className="p-4" style={{ background: "var(--surface)" }}>
        <h3
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Fallback Behavior
        </h3>
        <div className="flex gap-8">
          <div className="p-4" style={{ border: "2px solid var(--foreground-muted)" }}>
            <h4
              className="font-pixel text-xs mb-3"
              style={{ color: "var(--foreground-muted)" }}
            >
              fallback="emoji" (default)
            </h4>
            <Icon name="unknown-icon" size="lg" fallback="emoji" />
            <p
              className="text-xs mt-2"
              style={{ color: "var(--foreground-muted)" }}
            >
              Shows "?" for unknown icons
            </p>
          </div>
          <div className="p-4" style={{ border: "2px solid var(--foreground-muted)" }}>
            <h4
              className="font-pixel text-xs mb-3"
              style={{ color: "var(--foreground-muted)" }}
            >
              fallback="none"
            </h4>
            <div className="w-12 h-12 flex items-center justify-center border border-dashed">
              <Icon name="unknown-icon" size="lg" fallback="none" />
            </div>
            <p
              className="text-xs mt-2"
              style={{ color: "var(--foreground-muted)" }}
            >
              Renders nothing
            </p>
          </div>
        </div>
      </div>
    );
  },
};
