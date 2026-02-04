import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PixelCheckbox } from "@/components/ui/pixel-checkbox";

/**
 * PixelCheckbox is a pixel-perfect checkbox with retro game styling.
 * Uses a filled square instead of a checkmark for the checked state.
 */
const meta: Meta<typeof PixelCheckbox> = {
  title: "3 Primitives/PixelCheckbox",
  component: PixelCheckbox,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[300px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    checked: { control: "boolean" },
    disabled: { control: "boolean" },
    pixelFont: { control: "boolean" },
    size: {
      control: "select",
      options: ["sm", "md", "lg"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelCheckbox>;

/**
 * Default unchecked checkbox
 */
export const Default: Story = {
  render: () => {
    const [checked, setChecked] = useState(false);
    return <PixelCheckbox checked={checked} onChange={setChecked} />;
  },
};

/**
 * Checked checkbox
 */
export const Checked: Story = {
  render: () => {
    const [checked, setChecked] = useState(true);
    return <PixelCheckbox checked={checked} onChange={setChecked} />;
  },
};

/**
 * Checkbox with label
 */
export const WithLabel: Story = {
  render: () => {
    const [checked, setChecked] = useState(false);
    return (
      <PixelCheckbox
        checked={checked}
        onChange={setChecked}
        label="Enable sound effects"
      />
    );
  },
};

/**
 * Checkbox with pixel font label
 */
export const PixelLabel: Story = {
  render: () => {
    const [checked, setChecked] = useState(true);
    return (
      <PixelCheckbox
        checked={checked}
        onChange={setChecked}
        label="FULLSCREEN MODE"
        pixelFont
      />
    );
  },
};

/**
 * Disabled checkbox
 */
export const Disabled: Story = {
  render: () => (
    <div className="space-y-2">
      <PixelCheckbox checked={false} disabled label="Disabled unchecked" />
      <PixelCheckbox checked={true} disabled label="Disabled checked" />
    </div>
  ),
};

/**
 * Size variants
 */
export const Sizes: Story = {
  render: () => {
    const [sm, setSm] = useState(true);
    const [md, setMd] = useState(true);
    const [lg, setLg] = useState(true);

    return (
      <div className="space-y-3">
        <PixelCheckbox
          checked={sm}
          onChange={setSm}
          size="sm"
          label="Small"
        />
        <PixelCheckbox
          checked={md}
          onChange={setMd}
          size="md"
          label="Medium (default)"
        />
        <PixelCheckbox
          checked={lg}
          onChange={setLg}
          size="lg"
          label="Large"
        />
      </div>
    );
  },
};

/**
 * Group of checkboxes
 */
export const Group: Story = {
  decorators: [
    (Story) => (
      <div className="w-[300px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [options, setOptions] = useState({
      sound: true,
      music: true,
      tutorials: false,
      autosave: true,
    });

    const toggle = (key: keyof typeof options) => {
      setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    return (
      <div className="space-y-3">
        <div className="font-pixel text-xs text-[var(--foreground)] mb-2">
          GAME OPTIONS
        </div>
        <PixelCheckbox
          checked={options.sound}
          onChange={() => toggle("sound")}
          label="Sound Effects"
          size="sm"
        />
        <PixelCheckbox
          checked={options.music}
          onChange={() => toggle("music")}
          label="Background Music"
          size="sm"
        />
        <PixelCheckbox
          checked={options.tutorials}
          onChange={() => toggle("tutorials")}
          label="Show Tutorials"
          size="sm"
        />
        <PixelCheckbox
          checked={options.autosave}
          onChange={() => toggle("autosave")}
          label="Autosave"
          size="sm"
        />
      </div>
    );
  },
};

/**
 * Permission toggles
 */
export const PermissionToggles: Story = {
  decorators: [
    (Story) => (
      <div className="w-[320px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [perms, setPerms] = useState({
      analytics: true,
      notifications: false,
      sharing: false,
    });

    const toggle = (key: keyof typeof perms) => {
      setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    return (
      <div className="space-y-4">
        <div className="font-pixel text-xs text-[var(--foreground)] mb-2">
          PRIVACY SETTINGS
        </div>

        <div className="space-y-1">
          <PixelCheckbox
            checked={perms.analytics}
            onChange={() => toggle("analytics")}
            label="Usage Analytics"
          />
          <p className="text-xs text-[var(--foreground-muted)] ml-7">
            Help improve the game with anonymous usage data
          </p>
        </div>

        <div className="space-y-1">
          <PixelCheckbox
            checked={perms.notifications}
            onChange={() => toggle("notifications")}
            label="Notifications"
          />
          <p className="text-xs text-[var(--foreground-muted)] ml-7">
            Get notified about game events and updates
          </p>
        </div>

        <div className="space-y-1">
          <PixelCheckbox
            checked={perms.sharing}
            onChange={() => toggle("sharing")}
            label="Social Sharing"
          />
          <p className="text-xs text-[var(--foreground-muted)] ml-7">
            Share achievements and progress with friends
          </p>
        </div>
      </div>
    );
  },
};

/**
 * Interactive controlled state
 */
export const Interactive: Story = {
  render: () => {
    const [checked, setChecked] = useState(false);

    return (
      <div className="space-y-4">
        <PixelCheckbox
          checked={checked}
          onChange={setChecked}
          label="Toggle me"
          pixelFont
        />
        <div className="text-sm text-[var(--foreground-muted)]">
          State: <span className="text-[var(--foreground)]">{checked ? "ON" : "OFF"}</span>
        </div>
      </div>
    );
  },
};
