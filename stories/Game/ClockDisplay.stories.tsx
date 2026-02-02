import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  ClockDisplay,
  ClockList,
} from "../../apps/web/src/components/game/ClockDisplay";
import type { Clock } from "../../apps/web/src/contexts/GameStateContext";

/**
 * ClockDisplay shows segment-based progress/countdown clocks (FitD-style).
 * Supports countdown (danger) and progress (success) modes with multiple variants.
 */
const meta: Meta<typeof ClockDisplay> = {
  title: "Game/ClockDisplay",
  component: ClockDisplay,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact", "pie"],
    },
    showLabel: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ClockDisplay>;

// Helper to create clock objects
const createClock = (
  id: string,
  name: string,
  segments: number,
  filled: number,
  type: "countdown" | "progress"
): Clock => ({
  id,
  name,
  segments,
  filled,
  type,
});

/**
 * Default clock display
 */
export const Default: Story = {
  args: {
    clock: createClock("1", "Ritual Completion", 6, 4, "progress"),
    variant: "default",
    showLabel: true,
  },
};

/**
 * 4-segment clock (common for simple tasks)
 */
export const FourSegment: Story = {
  render: () => (
    <div className="space-y-4">
      <ClockDisplay
        clock={createClock("1", "Alert Level", 4, 1, "countdown")}
      />
      <ClockDisplay
        clock={createClock("2", "Research", 4, 3, "progress")}
      />
    </div>
  ),
};

/**
 * 6-segment clock (standard)
 */
export const SixSegment: Story = {
  render: () => (
    <div className="space-y-4">
      <ClockDisplay
        clock={createClock("1", "Escape the Guards", 6, 2, "countdown")}
      />
      <ClockDisplay
        clock={createClock("2", "Gather Evidence", 6, 4, "progress")}
      />
    </div>
  ),
};

/**
 * 8-segment clock (complex tasks)
 */
export const EightSegment: Story = {
  render: () => (
    <div className="space-y-4">
      <ClockDisplay
        clock={createClock("1", "Summon the Dark Lord", 8, 5, "countdown")}
      />
      <ClockDisplay
        clock={createClock("2", "Build the Machine", 8, 6, "progress")}
      />
    </div>
  ),
};

/**
 * Clock variants (default, compact, pie)
 */
export const Variants: Story = {
  render: () => (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <ClockDisplay
          clock={createClock("1", "Ritual", 6, 4, "countdown")}
          variant="default"
        />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <ClockDisplay
          clock={createClock("2", "Ritual", 6, 4, "countdown")}
          variant="compact"
        />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Pie</div>
        <ClockDisplay
          clock={createClock("3", "Ritual", 6, 4, "countdown")}
          variant="pie"
        />
      </div>
    </div>
  ),
};

/**
 * Countdown clock (danger/threat)
 */
export const CountdownClock: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400">Countdown Clocks (Threats)</h3>
      <div className="flex gap-4">
        <ClockDisplay
          clock={createClock("1", "Guards Arrive", 6, 2, "countdown")}
        />
        <ClockDisplay
          clock={createClock("2", "Bomb Timer", 4, 3, "countdown")}
        />
        <ClockDisplay
          clock={createClock("3", "Demon Summoning", 8, 6, "countdown")}
        />
      </div>
    </div>
  ),
};

/**
 * Progress clock (goals/tasks)
 */
export const ProgressClock: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400">Progress Clocks (Goals)</h3>
      <div className="flex gap-4">
        <ClockDisplay
          clock={createClock("1", "Gather Intel", 6, 4, "progress")}
        />
        <ClockDisplay
          clock={createClock("2", "Repair Ship", 8, 5, "progress")}
        />
        <ClockDisplay
          clock={createClock("3", "Convince NPC", 4, 2, "progress")}
        />
      </div>
    </div>
  ),
};

/**
 * Clock at doom (complete)
 */
export const AtDoom: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-red-400">⚠️ Clock Complete!</h3>
      <ClockDisplay
        clock={createClock("1", "Guards Arrive", 6, 6, "countdown")}
      />
      <div className="text-xs text-gray-500">
        Completed countdown clocks pulse to indicate urgency
      </div>
    </div>
  ),
};

/**
 * Progress complete
 */
export const ProgressComplete: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-green-400">✓ Task Complete!</h3>
      <ClockDisplay
        clock={createClock("1", "Research Complete", 6, 6, "progress")}
      />
    </div>
  ),
};

/**
 * Interactive clock (click to tick)
 */
export const InteractiveClock: Story = {
  render: () => {
    const [filled, setFilled] = useState(2);
    const segments = 6;

    const tick = () => {
      if (filled < segments) {
        setFilled(filled + 1);
      }
    };

    const reset = () => {
      setFilled(0);
    };

    return (
      <div className="space-y-4">
        <ClockDisplay
          clock={createClock("1", "Evil Ritual", segments, filled, "countdown")}
          onClick={tick}
        />
        <div className="flex gap-2">
          <button
            onClick={tick}
            disabled={filled >= segments}
            className="px-3 py-1 text-xs bg-amber-600 text-white rounded hover:bg-amber-700 disabled:opacity-50"
          >
            Tick Clock
          </button>
          <button
            onClick={reset}
            className="px-3 py-1 text-xs bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Reset
          </button>
        </div>
        <div className="text-xs text-gray-500">
          {filled >= segments
            ? "The ritual is complete! The dark lord rises!"
            : `${segments - filled} segments until doom...`}
        </div>
      </div>
    );
  },
};

/**
 * Pie chart variant showcase
 */
export const PieVariants: Story = {
  render: () => (
    <div className="flex gap-4">
      <ClockDisplay
        clock={createClock("1", "Threat", 6, 2, "countdown")}
        variant="pie"
      />
      <ClockDisplay
        clock={createClock("2", "Progress", 6, 4, "progress")}
        variant="pie"
      />
      <ClockDisplay
        clock={createClock("3", "Doom", 6, 6, "countdown")}
        variant="pie"
      />
    </div>
  ),
};

// ============ Clock List Stories ============

/**
 * Multiple clocks in a list
 */
export const ClockListDefault: Story = {
  render: () => {
    const clocks: Clock[] = [
      createClock("1", "Guards Alert", 6, 3, "countdown"),
      createClock("2", "Ritual", 8, 5, "countdown"),
      createClock("3", "Evidence", 4, 2, "progress"),
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400">Active Clocks</h3>
        <ClockList clocks={clocks} />
      </div>
    );
  },
};

/**
 * Clock list with different variants
 */
export const ClockListVariants: Story = {
  render: () => {
    const clocks: Clock[] = [
      createClock("1", "Clock A", 4, 2, "countdown"),
      createClock("2", "Clock B", 6, 4, "progress"),
      createClock("3", "Clock C", 4, 3, "countdown"),
    ];

    return (
      <div className="space-y-6">
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact (default for list)</div>
          <ClockList clocks={clocks} variant="compact" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <ClockList clocks={clocks} variant="default" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Pie</div>
          <ClockList clocks={clocks} variant="pie" />
        </div>
      </div>
    );
  },
};

/**
 * Interactive clock management
 */
export const InteractiveClockList: Story = {
  render: () => {
    const [clocks, setClocks] = useState<Clock[]>([
      createClock("1", "Ritual of Binding", 6, 2, "countdown"),
      createClock("2", "Gather Evidence", 4, 1, "progress"),
    ]);

    const tickClock = (clock: Clock) => {
      setClocks(clocks.map((c) =>
        c.id === clock.id
          ? { ...c, filled: Math.min(c.segments, c.filled + 1) }
          : c
      ));
    };

    const addClock = () => {
      const id = String(clocks.length + 1);
      const types = ["countdown", "progress"] as const;
      const type = types[Math.floor(Math.random() * types.length)];
      const segments = [4, 6, 8][Math.floor(Math.random() * 3)];
      setClocks([
        ...clocks,
        createClock(id, `New Clock ${id}`, segments, 0, type),
      ]);
    };

    return (
      <div className="p-4 bg-gray-800 rounded-lg max-w-md">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm text-gray-300">Active Clocks</h3>
          <button
            onClick={addClock}
            className="px-2 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            + Add Clock
          </button>
        </div>

        {clocks.length > 0 ? (
          <ClockList
            clocks={clocks}
            variant="default"
            onClockClick={tickClock}
          />
        ) : (
          <div className="text-xs text-gray-500">No active clocks</div>
        )}

        <div className="text-xs text-gray-500 mt-3">
          Click a clock to tick it forward
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Interactive demo showing clock management with click-to-tick.",
      },
    },
  },
};

/**
 * GM Clock Panel
 */
export const GMClockPanel: Story = {
  render: () => {
    const clocks: Clock[] = [
      createClock("1", "Patrol Returns", 4, 2, "countdown"),
      createClock("2", "Summoning Ritual", 8, 6, "countdown"),
      createClock("3", "Escape Route", 6, 3, "progress"),
      createClock("4", "Gather Allies", 6, 5, "progress"),
    ];

    const threats = clocks.filter((c) => c.type === "countdown");
    const goals = clocks.filter((c) => c.type === "progress");

    return (
      <div className="p-4 bg-gray-800 rounded-lg max-w-sm">
        <h3 className="text-sm font-medium text-gray-200 mb-4">
          Clock Tracker
        </h3>

        <div className="space-y-4">
          <div>
            <div className="text-xs text-red-400 uppercase mb-2">
              Threats
            </div>
            <ClockList clocks={threats} variant="compact" />
          </div>

          <div className="border-t border-gray-700 pt-4">
            <div className="text-xs text-green-400 uppercase mb-2">
              Goals
            </div>
            <ClockList clocks={goals} variant="compact" />
          </div>
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Example GM panel showing threats and goals organized separately.",
      },
    },
  },
};
