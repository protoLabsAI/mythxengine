import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  ControlModeSelector,
  ControlModeBadge,
  type ControlMode,
} from "../../apps/web/src/components/game/ControlModeSelector";

/**
 * ControlModeSelector allows switching between Manual, Assist, and Auto modes.
 * Used for human-AI collaboration in game sessions.
 */
const meta: Meta<typeof ControlModeSelector> = {
  title: "Game/ControlModeSelector",
  component: ControlModeSelector,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    currentMode: {
      control: "select",
      options: ["manual", "assist", "auto"],
    },
    variant: {
      control: "select",
      options: ["default", "compact"],
    },
    canChangeMode: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ControlModeSelector>;

/**
 * Interactive selector with state
 */
export const Interactive: Story = {
  render: () => {
    const InteractiveSelector = () => {
      const [mode, setMode] = useState<ControlMode>("manual");
      return (
        <div className="space-y-4">
          <ControlModeSelector
            currentMode={mode}
            onChange={setMode}
            canChangeMode={true}
          />
          <div className="text-xs text-gray-400">
            Current mode: <span className="text-white">{mode}</span>
          </div>
        </div>
      );
    };
    return <InteractiveSelector />;
  },
};

/**
 * Manual mode - Human control only
 */
export const ManualMode: Story = {
  args: {
    currentMode: "manual",
    onChange: () => {},
    canChangeMode: true,
  },
};

/**
 * Assist mode - AI suggests, human decides
 */
export const AssistMode: Story = {
  args: {
    currentMode: "assist",
    onChange: () => {},
    canChangeMode: true,
  },
};

/**
 * Auto mode - AI controls fully
 */
export const AutoMode: Story = {
  args: {
    currentMode: "auto",
    onChange: () => {},
    canChangeMode: true,
  },
};

/**
 * Compact variant for tight spaces
 */
export const Compact: Story = {
  render: () => {
    const CompactSelector = () => {
      const [mode, setMode] = useState<ControlMode>("assist");
      return (
        <div className="w-64 p-2 bg-gray-900 border border-gray-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-gray-500 uppercase">AI Mode</span>
            <ControlModeSelector
              currentMode={mode}
              onChange={setMode}
              canChangeMode={true}
              variant="compact"
            />
          </div>
        </div>
      );
    };
    return <CompactSelector />;
  },
};

/**
 * Disabled state (cannot change mode)
 */
export const Disabled: Story = {
  args: {
    currentMode: "assist",
    onChange: () => {},
    canChangeMode: false,
  },
};

/**
 * All variants comparison
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-xs text-gray-500 mb-2">Default Variant</h3>
        <ControlModeSelector
          currentMode="manual"
          onChange={() => {}}
          canChangeMode={true}
        />
      </div>
      <div>
        <h3 className="text-xs text-gray-500 mb-2">Compact Variant</h3>
        <ControlModeSelector
          currentMode="assist"
          onChange={() => {}}
          canChangeMode={true}
          variant="compact"
        />
      </div>
      <div>
        <h3 className="text-xs text-gray-500 mb-2">Badges</h3>
        <div className="flex gap-2">
          <ControlModeBadge mode="manual" />
          <ControlModeBadge mode="assist" />
          <ControlModeBadge mode="auto" />
        </div>
      </div>
    </div>
  ),
};

/**
 * In sidebar context
 */
export const InSidebarContext: Story = {
  render: () => {
    const SidebarExample = () => {
      const [mode, setMode] = useState<ControlMode>("manual");
      return (
        <div className="w-80 bg-gray-900 border border-gray-800 rounded-lg">
          {/* Header with control mode */}
          <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
            <span className="text-[10px] text-gray-500 uppercase">AI Mode</span>
            <ControlModeSelector
              currentMode={mode}
              onChange={setMode}
              canChangeMode={true}
              variant="compact"
            />
          </div>

          {/* Content placeholder */}
          <div className="p-4 text-sm text-gray-500">
            {mode === "manual" && "Human control - make your own decisions"}
            {mode === "assist" && "AI will suggest actions below"}
            {mode === "auto" && "AI is controlling this character"}
          </div>
        </div>
      );
    };
    return <SidebarExample />;
  },
};
