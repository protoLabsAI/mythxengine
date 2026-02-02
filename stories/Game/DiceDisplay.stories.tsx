import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useRef, useEffect } from "react";
import {
  DiceDisplay,
  DiceRollInline,
} from "../../apps/web/src/components/game/DiceDisplay";

/**
 * DiceDisplay shows roll results with animated dice.
 * Supports various dice types (d4, d6, d8, d10, d12, d20, d100) with color coding.
 */
const meta: Meta<typeof DiceDisplay> = {
  title: "Game/DiceDisplay",
  component: DiceDisplay,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    expression: {
      control: "text",
    },
    total: {
      control: { type: "number", min: 0, max: 100 },
    },
    variant: {
      control: "select",
      options: ["default", "compact", "large"],
    },
    success: {
      control: "boolean",
    },
    critical: {
      control: "select",
      options: [undefined, "success", "failure"],
    },
    animate: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof DiceDisplay>;

/**
 * Default dice display with controls
 */
export const Default: Story = {
  args: {
    expression: "2d6+3",
    rolls: [4, 5],
    total: 12,
    variant: "default",
    animate: false,
  },
};

/**
 * Single d20 roll
 */
export const SingleD20: Story = {
  args: {
    expression: "d20",
    rolls: [17],
    total: 17,
  },
};

/**
 * Multiple d6 (common attack roll)
 */
export const MultipleD6: Story = {
  args: {
    expression: "3d6",
    rolls: [4, 2, 6],
    total: 12,
  },
};

/**
 * Various dice types showing color coding
 */
export const DiceTypeColors: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400 mb-2">Dice Type Colors</h3>
      <div className="flex flex-wrap gap-4">
        <DiceDisplay expression="d4" rolls={[3]} total={3} />
        <DiceDisplay expression="d6" rolls={[5]} total={5} />
        <DiceDisplay expression="d8" rolls={[7]} total={7} />
        <DiceDisplay expression="d10" rolls={[8]} total={8} />
        <DiceDisplay expression="d12" rolls={[10]} total={10} />
        <DiceDisplay expression="d20" rolls={[15]} total={15} />
        <DiceDisplay expression="d100" rolls={[73]} total={73} />
      </div>
    </div>
  ),
};

/**
 * Size variants
 */
export const Variants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-2">Large</div>
        <DiceDisplay
          expression="d20+5"
          rolls={[18]}
          total={23}
          variant="large"
        />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <DiceDisplay
          expression="d20+5"
          rolls={[18]}
          total={23}
          variant="default"
        />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <DiceDisplay
          expression="d20+5"
          rolls={[18]}
          total={23}
          variant="compact"
        />
      </div>
    </div>
  ),
};

/**
 * Success indicator
 */
export const SuccessResult: Story = {
  args: {
    expression: "d20+5",
    rolls: [15],
    total: 20,
    success: true,
  },
};

/**
 * Failure indicator
 */
export const FailureResult: Story = {
  args: {
    expression: "d20+2",
    rolls: [5],
    total: 7,
    success: false,
  },
};

/**
 * Critical success (natural 20)
 */
export const CriticalSuccess: Story = {
  args: {
    expression: "d20+5",
    rolls: [20],
    total: 25,
    critical: "success",
  },
  parameters: {
    docs: {
      description: {
        story: "Critical success displays with golden glow and CRIT! badge.",
      },
    },
  },
};

/**
 * Critical failure (natural 1)
 */
export const CriticalFailure: Story = {
  args: {
    expression: "d20-1",
    rolls: [1],
    total: 0,
    critical: "failure",
  },
  parameters: {
    docs: {
      description: {
        story: "Critical failure displays with red styling and FUMBLE badge.",
      },
    },
  },
};

/**
 * Rolling animation
 */
export const WithAnimation: Story = {
  render: () => {
    const [key, setKey] = useState(0);

    return (
      <div className="space-y-4">
        <DiceDisplay
          key={key}
          expression="2d6+3"
          rolls={[4, 5]}
          total={12}
          animate
        />
        <button type="button"
          onClick={() => setKey((k) => k + 1)}
          className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Roll Again
        </button>
        <div className="text-xs text-gray-500">
          Click to replay the rolling animation
        </div>
      </div>
    );
  },
};

/**
 * Interactive dice roller
 */
export const InteractiveRoller: Story = {
  render: () => {
    const [result, setResult] = useState<{
      expression: string;
      rolls: number[];
      total: number;
      critical?: "success" | "failure";
    } | null>(null);
    const [rolling, setRolling] = useState(false);
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
        }
      };
    }, []);

    const rollDice = (sides: number, count: number = 1, modifier: number = 0) => {
      // Clear any existing timer
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      setRolling(true);

      // Simulate delay for animation
      timerRef.current = window.setTimeout(() => {
        const rolls = Array.from({ length: count }, () =>
          Math.floor(Math.random() * sides) + 1
        );
        const total = rolls.reduce((a, b) => a + b, 0) + modifier;

        const modStr = modifier > 0 ? `+${modifier}` : modifier < 0 ? `${modifier}` : "";
        const expression = count > 1 ? `${count}d${sides}${modStr}` : `d${sides}${modStr}`;

        let critical: "success" | "failure" | undefined;
        if (sides === 20 && count === 1) {
          if (rolls[0] === 20) critical = "success";
          if (rolls[0] === 1) critical = "failure";
        }

        setResult({ expression, rolls, total, critical });
        setRolling(false);
      }, 100);
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button type="button"
            onClick={() => rollDice(20, 1, 5)}
            className="px-3 py-2 text-xs bg-red-600 text-white rounded hover:bg-red-700"
          >
            d20+5
          </button>
          <button type="button"
            onClick={() => rollDice(6, 2, 3)}
            className="px-3 py-2 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            2d6+3
          </button>
          <button type="button"
            onClick={() => rollDice(8, 3, 0)}
            className="px-3 py-2 text-xs bg-purple-600 text-white rounded hover:bg-purple-700"
          >
            3d8
          </button>
          <button type="button"
            onClick={() => rollDice(12, 1, 2)}
            className="px-3 py-2 text-xs bg-pink-600 text-white rounded hover:bg-pink-700"
          >
            d12+2
          </button>
        </div>

        <div className="min-h-24">
          {result && !rolling && (
            <DiceDisplay
              expression={result.expression}
              rolls={result.rolls}
              total={result.total}
              critical={result.critical}
              animate
            />
          )}
          {rolling && (
            <div className="text-gray-400 text-sm">Rolling...</div>
          )}
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Interactive dice roller demonstrating various dice expressions.",
      },
    },
  },
};

/**
 * Advantage roll (roll 2d20, take highest)
 */
export const AdvantageRoll: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg">
      <div className="text-xs text-gray-400 mb-2">Advantage (take highest)</div>
      <div className="flex gap-4 items-center">
        <div className="opacity-50">
          <DiceDisplay
            expression="d20"
            rolls={[8]}
            total={8}
            variant="compact"
          />
        </div>
        <DiceDisplay
          expression="d20"
          rolls={[17]}
          total={17}
          variant="compact"
          success
        />
      </div>
      <div className="text-xs text-green-400 mt-2">Using: 17</div>
    </div>
  ),
};

/**
 * Damage roll with multiple dice
 */
export const DamageRoll: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg">
      <div className="text-xs text-gray-400 mb-2">Greatsword Damage</div>
      <DiceDisplay
        expression="2d6+4"
        rolls={[5, 3]}
        total={12}
        variant="large"
      />
      <div className="text-xs text-red-400 mt-2">12 slashing damage</div>
    </div>
  ),
};

// ============ Inline Display Stories ============

/**
 * Inline dice result
 */
export const InlineDisplay: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        Theron rolls a Stealth check:{" "}
        <DiceRollInline expression="d20+7" total={19} /> and succeeds!
      </p>
      <p className="text-sm text-gray-300">
        The fireball deals <DiceRollInline expression="8d6" total={28} /> fire damage.
      </p>
      <p className="text-sm text-gray-300">
        Initiative: <DiceRollInline expression="d20+3" total={14} />
      </p>
    </div>
  ),
};

/**
 * Roll history log
 */
export const RollHistory: Story = {
  render: () => {
    const history = [
      { expression: "d20+5", rolls: [18], total: 23, success: true },
      { expression: "2d6+3", rolls: [4, 6], total: 13 },
      { expression: "d20+2", rolls: [7], total: 9, success: false },
      { expression: "d20+5", rolls: [20], total: 25, critical: "success" as const },
      { expression: "3d8", rolls: [5, 8, 2], total: 15 },
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg max-w-sm">
        <h3 className="text-sm text-gray-300 mb-3">Roll History</h3>
        <div className="space-y-2">
          {history.map((roll, i) => (
            <DiceDisplay
              key={i}
              {...roll}
              variant="compact"
            />
          ))}
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Example of dice display used in a roll history log.",
      },
    },
  },
};
