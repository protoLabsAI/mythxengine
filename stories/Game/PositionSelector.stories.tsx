import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  PositionSelector,
  EffectSelector,
  PositionEffectSelector,
} from "../../apps/web/src/components/game/PositionSelector";
import type { Position, EffectLevel } from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * PositionSelector allows GM to set position (risk level) before a roll.
 * FitD-style controlled/risky/desperate selection.
 */
const meta: Meta<typeof PositionSelector> = {
  title: "Game/PositionSelector",
  component: PositionSelector,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    value: {
      control: "select",
      options: ["controlled", "risky", "desperate"],
    },
    variant: {
      control: "select",
      options: ["default", "compact", "buttons"],
    },
    showDescriptions: {
      control: "boolean",
    },
    disabled: {
      control: "boolean",
    },
  },
};

export default meta;

// Component-specific story types
type PositionStory = StoryObj<typeof PositionSelector>;
type EffectStory = StoryObj<typeof EffectSelector>;
type CombinedStory = StoryObj<typeof PositionEffectSelector>;

// Keep Story alias for backwards compatibility with PositionSelector stories
type Story = PositionStory;

/**
 * Default position selector
 */
export const Default: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");

    return (
      <div className="w-72">
        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />
      </div>
    );
  },
};

/**
 * Position selector variants
 */
export const Variants: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");

    return (
      <div className="space-y-8">
        <div>
          <div className="text-xs text-gray-400 mb-2">Default (Cards)</div>
          <div className="w-72">
            <PositionSelector
              value={position}
              onChange={setPosition}
              variant="default"
              showDescriptions
            />
          </div>
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Compact (Inline)</div>
          <PositionSelector
            value={position}
            onChange={setPosition}
            variant="compact"
          />
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Buttons</div>
          <PositionSelector
            value={position}
            onChange={setPosition}
            variant="buttons"
          />
        </div>
      </div>
    );
  },
};

/**
 * Controlled position (safe approach)
 */
export const ControlledPosition: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("controlled");

    return (
      <div className="w-72">
        <div className="text-xs text-gray-400 mb-2">Controlled - Safe Approach</div>
        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />
      </div>
    );
  },
};

/**
 * Risky position (standard)
 */
export const RiskyPosition: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");

    return (
      <div className="w-72">
        <div className="text-xs text-gray-400 mb-2">Risky - Standard Stakes</div>
        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />
      </div>
    );
  },
};

/**
 * Desperate position (high stakes)
 */
export const DesperatePosition: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("desperate");

    return (
      <div className="w-72">
        <div className="text-xs text-gray-400 mb-2">Desperate - High Stakes</div>
        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />
      </div>
    );
  },
};

/**
 * Disabled state
 */
export const Disabled: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="w-72">
        <PositionSelector
          value="risky"
          onChange={() => {}}
          disabled
          showDescriptions
        />
      </div>
      <div className="text-xs text-gray-500">
        Disabled during roll resolution
      </div>
    </div>
  ),
};

// ============ Effect Selector Stories ============

/**
 * Effect selector (impact level)
 */
export const EffectSelectorStory: EffectStory = {
  render: () => {
    const [effect, setEffect] = useState<EffectLevel>("standard");

    return (
      <div className="space-y-8">
        <div>
          <div className="text-xs text-gray-400 mb-2">Default (Cards)</div>
          <div className="w-72">
            <EffectSelector
              value={effect}
              onChange={setEffect}
              showDescriptions
            />
          </div>
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <EffectSelector
            value={effect}
            onChange={setEffect}
            variant="compact"
          />
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Buttons</div>
          <EffectSelector
            value={effect}
            onChange={setEffect}
            variant="buttons"
          />
        </div>
      </div>
    );
  },
};

// ============ Combined Position/Effect Stories ============

/**
 * Combined position and effect selector
 */
export const CombinedSelector: CombinedStory = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");
    const [effect, setEffect] = useState<EffectLevel>("standard");

    return (
      <div className="w-72">
        <PositionEffectSelector
          position={position}
          effect={effect}
          onPositionChange={setPosition}
          onEffectChange={setEffect}
        />
      </div>
    );
  },
};

/**
 * Combined selector - compact variant
 */
export const CombinedCompact: CombinedStory = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");
    const [effect, setEffect] = useState<EffectLevel>("standard");

    return (
      <PositionEffectSelector
        position={position}
        effect={effect}
        onPositionChange={setPosition}
        onEffectChange={setEffect}
        variant="compact"
      />
    );
  },
};

/**
 * Roll setup panel with position/effect
 */
export const RollSetupPanel: CombinedStory = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");
    const [effect, setEffect] = useState<EffectLevel>("standard");

    return (
      <div className="p-4 bg-gray-800 rounded-lg w-80">
        <h3 className="text-sm font-medium text-gray-200 mb-4">
          Roll Setup
        </h3>

        <div className="mb-4">
          <div className="text-xs text-gray-500 mb-1">Skill</div>
          <div className="text-sm text-gray-300">Stealth (+5)</div>
        </div>

        <div className="mb-4">
          <div className="text-xs text-gray-500 mb-1">Difficulty</div>
          <div className="text-sm text-gray-300">DC 15 (Moderate)</div>
        </div>

        <PositionEffectSelector
          position={position}
          effect={effect}
          onPositionChange={setPosition}
          onEffectChange={setEffect}
        />

        <button type="button" className="w-full mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
          Roll d20 + 5
        </button>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Position/effect selection as part of a roll setup panel.",
      },
    },
  },
};

/**
 * Quick position selection during play
 */
export const QuickSelection: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-300">Position:</span>
          <PositionSelector
            value={position}
            onChange={setPosition}
            variant="buttons"
          />
        </div>
      </div>
    );
  },
};

/**
 * Position with context explanation
 */
export const WithContext: Story = {
  render: () => {
    const [position, setPosition] = useState<Position>("risky");

    const contextExamples: Record<Position, string> = {
      controlled: "You have cover, the guard is distracted, no time pressure.",
      risky: "Standard approach - some risk but manageable.",
      desperate: "Guards are alert, you're wounded, time is running out.",
    };

    return (
      <div className="p-4 bg-gray-800 rounded-lg w-80">
        <h3 className="text-sm font-medium text-gray-200 mb-3">
          Sneaking Past Guards
        </h3>

        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />

        <div className="mt-4 p-3 bg-gray-900/50 rounded">
          <div className="text-xs text-gray-500 mb-1">Current Context</div>
          <p className="text-sm text-gray-300">
            {contextExamples[position]}
          </p>
        </div>
      </div>
    );
  },
};

/**
 * All position/effect combinations grid
 */
export const CombinationsGrid: Story = {
  render: () => {
    const positions: Position[] = ["controlled", "risky", "desperate"];
    const effects: EffectLevel[] = ["limited", "standard", "great"];

    const getDescription = (pos: Position, eff: EffectLevel) => {
      const descs: Record<string, string> = {
        "controlled-limited": "Very safe, minimal progress",
        "controlled-standard": "Safe with normal outcome",
        "controlled-great": "Safe with bonus effects",
        "risky-limited": "Some risk, partial progress",
        "risky-standard": "Standard risk and reward",
        "risky-great": "Some risk, exceptional outcome",
        "desperate-limited": "High risk, minimal gain",
        "desperate-standard": "High risk, normal outcome",
        "desperate-great": "High risk, high reward",
      };
      return descs[`${pos}-${eff}`];
    };

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm font-medium text-gray-200 mb-4">
          Position × Effect Matrix
        </h3>

        <div className="grid grid-cols-4 gap-2 text-xs">
          <div />
          {effects.map((eff) => (
            <div key={eff} className="text-center text-gray-400 capitalize">
              {eff}
            </div>
          ))}

          {positions.map((pos) => (
            <React.Fragment key={pos}>
              <div className="text-gray-400 capitalize">{pos}</div>
              {effects.map((eff) => (
                <div
                  key={`${pos}-${eff}`}
                  className="p-2 bg-gray-900/50 rounded text-gray-500 text-xs"
                  title={getDescription(pos, eff)}
                >
                  {getDescription(pos, eff)}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Reference grid showing all position/effect combinations.",
      },
    },
  },
};
