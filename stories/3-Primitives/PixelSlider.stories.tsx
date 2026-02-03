import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PixelSlider } from "@/components/ui/pixel-slider";

/**
 * PixelSlider is a pixel-perfect range slider with retro game styling.
 * Features stepped animation for a chunky feel.
 */
const meta: Meta<typeof PixelSlider> = {
  title: "3 Primitives/PixelSlider",
  component: PixelSlider,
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
    value: { control: { type: "range", min: 0, max: 100, step: 1 } },
    min: { control: "number" },
    max: { control: "number" },
    step: { control: "number" },
    showValue: { control: "boolean" },
    pixelFont: { control: "boolean" },
    disabled: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof PixelSlider>;

/**
 * Default slider with basic range
 */
export const Default: Story = {
  render: () => {
    const [value, setValue] = useState(50);
    return <PixelSlider value={value} onChange={setValue} />;
  },
};

/**
 * Slider with label text
 */
export const WithLabel: Story = {
  render: () => {
    const [value, setValue] = useState(75);
    return <PixelSlider value={value} onChange={setValue} label="Brightness" />;
  },
};

/**
 * Slider with value display
 */
export const WithValue: Story = {
  render: () => {
    const [value, setValue] = useState(60);
    return <PixelSlider value={value} onChange={setValue} showValue />;
  },
};

/**
 * Slider with label, value display, and pixel font
 */
export const FullFeatured: Story = {
  render: () => {
    const [value, setValue] = useState(80);
    return (
      <PixelSlider
        value={value}
        onChange={setValue}
        label="VOLUME"
        showValue
        pixelFont
      />
    );
  },
};

/**
 * Disabled slider
 */
export const Disabled: Story = {
  render: () => {
    return <PixelSlider value={30} disabled showValue label="Locked" />;
  },
};

/**
 * Slider with custom range and step
 */
export const CustomRange: Story = {
  render: () => {
    const [value, setValue] = useState(0.7);
    return (
      <PixelSlider
        value={value}
        min={0}
        max={2}
        step={0.1}
        onChange={setValue}
        label="Temperature"
        showValue
        formatValue={(v) => v.toFixed(1)}
      />
    );
  },
};

/**
 * Volume control use case
 */
export const VolumeControl: Story = {
  decorators: [
    (Story) => (
      <div className="w-[300px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [master, setMaster] = useState(80);
    const [sfx, setSfx] = useState(100);
    const [music, setMusic] = useState(50);

    return (
      <div className="space-y-4">
        <div className="font-pixel text-xs text-[var(--foreground)] mb-3">
          AUDIO SETTINGS
        </div>
        <PixelSlider
          value={master}
          onChange={setMaster}
          label="Master"
          showValue
          formatValue={(v) => `${v}%`}
        />
        <PixelSlider
          value={sfx}
          onChange={setSfx}
          label="Sound FX"
          showValue
          formatValue={(v) => `${v}%`}
        />
        <PixelSlider
          value={music}
          onChange={setMusic}
          label="Music"
          showValue
          formatValue={(v) => `${v}%`}
        />
      </div>
    );
  },
};

/**
 * Difficulty selector
 */
export const DifficultySelector: Story = {
  render: () => {
    const [level, setLevel] = useState(2);
    const labels = ["Easy", "Normal", "Hard", "Nightmare"];

    return (
      <div className="space-y-2">
        <PixelSlider
          value={level}
          min={0}
          max={3}
          step={1}
          onChange={setLevel}
          label="Difficulty"
          showValue
          formatValue={(v) => labels[v] || "?"}
          pixelFont
        />
        <p className="text-xs text-[var(--foreground-muted)]">
          {level === 0 && "Enemies deal 50% damage"}
          {level === 1 && "Standard gameplay experience"}
          {level === 2 && "Enemies deal 150% damage"}
          {level === 3 && "One hit means death"}
        </p>
      </div>
    );
  },
};

/**
 * Multiple sliders in a form
 */
export const SettingsForm: Story = {
  decorators: [
    (Story) => (
      <div className="w-[350px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [brightness, setBrightness] = useState(100);
    const [contrast, setContrast] = useState(100);
    const [gamma, setGamma] = useState(1.0);

    return (
      <div className="space-y-5">
        <div className="font-pixel text-xs text-[var(--foreground)] mb-3">
          DISPLAY CALIBRATION
        </div>
        <PixelSlider
          value={brightness}
          min={50}
          max={150}
          onChange={setBrightness}
          label="Brightness"
          showValue
          formatValue={(v) => `${v}%`}
        />
        <PixelSlider
          value={contrast}
          min={50}
          max={150}
          onChange={setContrast}
          label="Contrast"
          showValue
          formatValue={(v) => `${v}%`}
        />
        <PixelSlider
          value={gamma}
          min={0.5}
          max={2.0}
          step={0.1}
          onChange={setGamma}
          label="Gamma"
          showValue
          formatValue={(v) => v.toFixed(1)}
        />
      </div>
    );
  },
};
