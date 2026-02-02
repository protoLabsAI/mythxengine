import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Button } from "../../apps/web/src/components/ui/button";

/**
 * Button component with multiple variants adapted for the theme system.
 * All buttons use CSS variables for colors and pixel-perfect shadows.
 */
const meta: Meta<typeof Button> = {
  title: "Components/Button",
  component: Button,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "destructive",
        "outline",
        "secondary",
        "ghost",
        "link",
        "pixel",
        "neon",
        "clearance",
      ],
    },
    size: {
      control: "select",
      options: ["default", "sm", "lg", "xl", "icon"],
    },
    pixelFont: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof Button>;

export const Default: Story = {
  args: {
    children: "Default Button",
    variant: "default",
  },
};

export const Destructive: Story = {
  args: {
    children: "Delete",
    variant: "destructive",
  },
};

export const Outline: Story = {
  args: {
    children: "Outline",
    variant: "outline",
  },
};

export const Secondary: Story = {
  args: {
    children: "Secondary",
    variant: "secondary",
  },
};

export const Ghost: Story = {
  args: {
    children: "Ghost",
    variant: "ghost",
  },
};

export const Link: Story = {
  args: {
    children: "Link Button",
    variant: "link",
  },
};

/**
 * Pixel variant - retro game style with hard shadow
 */
export const Pixel: Story = {
  args: {
    children: "START GAME",
    variant: "pixel",
    pixelFont: true,
  },
  parameters: {
    docs: {
      description: {
        story:
          "Retro pixel-art style button with hard drop shadow. Moves on hover/click.",
      },
    },
  },
};

/**
 * Neon variant - sci-fi glowing button
 */
export const Neon: Story = {
  args: {
    children: "INITIATE",
    variant: "neon",
    pixelFont: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Sci-fi neon button with glow effect. Best with neon-terminal theme.",
      },
    },
  },
};

/**
 * Clearance variant - for Paranoia theme
 */
export const Clearance: Story = {
  args: {
    children: "RED CLEARANCE REQUIRED",
    variant: "clearance",
    pixelFont: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Paranoia-themed button for clearance-gated actions.",
      },
    },
  },
};

/**
 * All sizes demonstration
 */
export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Button size="sm">Small</Button>
      <Button size="default">Default</Button>
      <Button size="lg">Large</Button>
      <Button size="xl">Extra Large</Button>
      <Button size="icon">
        <span>+</span>
      </Button>
    </div>
  ),
};

/**
 * All variants demonstration
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <Button variant="default">Default</Button>
        <Button variant="destructive">Destructive</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="link">Link</Button>
      </div>
      <div className="flex flex-wrap gap-4">
        <Button variant="pixel" pixelFont>
          PIXEL
        </Button>
        <Button variant="neon" pixelFont>
          NEON
        </Button>
        <Button variant="clearance" pixelFont>
          CLEARANCE
        </Button>
      </div>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "All button variants side by side. Switch themes to see how they adapt.",
      },
    },
  },
};

/**
 * Button states
 */
export const States: Story = {
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Button>Normal</Button>
      <Button disabled>Disabled</Button>
      <Button className="ring-2 ring-[var(--primary)]">Focused</Button>
    </div>
  ),
};

/**
 * Game-style button group
 */
export const GameMenu: Story = {
  render: () => (
    <div
      className="p-8 border-pixel-thick space-y-4 w-64"
      style={{
        background: "var(--surface)",
        borderColor: "var(--accent)",
      }}
    >
      <h2
        className="font-pixel text-sm text-center mb-6"
        style={{ color: "var(--accent)" }}
      >
        MAIN MENU
      </h2>
      <Button variant="pixel" pixelFont className="w-full">
        NEW GAME
      </Button>
      <Button variant="pixel" pixelFont className="w-full">
        CONTINUE
      </Button>
      <Button variant="pixel" pixelFont className="w-full">
        OPTIONS
      </Button>
      <Button variant="pixel" pixelFont className="w-full">
        EXIT
      </Button>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Classic game menu layout using pixel buttons.",
      },
    },
  },
};

/**
 * Sci-fi terminal buttons
 */
export const TerminalButtons: Story = {
  render: () => (
    <div
      className="p-6 effect-scanlines"
      style={{
        background: "var(--surface)",
        minWidth: "300px",
      }}
    >
      <p
        className="font-terminal text-lg mb-4 effect-crt"
        style={{ color: "var(--primary)" }}
      >
        SYSTEM CONTROLS
      </p>
      <div className="space-y-2">
        <Button variant="neon" pixelFont className="w-full">
          SCAN SECTOR
        </Button>
        <Button variant="neon" pixelFont className="w-full">
          ENGAGE FTL
        </Button>
        <Button variant="destructive" pixelFont className="w-full effect-glitch-hover">
          SELF DESTRUCT
        </Button>
      </div>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Sci-fi themed buttons with scanline overlay. Best viewed with neon-terminal theme.",
      },
    },
  },
};
