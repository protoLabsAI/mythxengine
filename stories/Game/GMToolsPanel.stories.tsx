import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  GMToolsPanel,
  type GMQuickAction,
} from "../../apps/web/src/components/game/GMToolsPanel";
import type { TestOutcome } from "../../apps/web/src/components/game/OutcomeDisplay";
import type { Position, EffectLevel } from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * GMToolsPanel provides GM tools for roll framing and quick actions.
 * Includes Position/Effect selector, quick action buttons, and GM guidance.
 */
const meta: Meta<typeof GMToolsPanel> = {
  title: "Game/GMToolsPanel",
  component: GMToolsPanel,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof GMToolsPanel>;

// Helper to create test outcomes
const createOutcome = (
  outcome: TestOutcome["outcome"],
  roll: number,
  difficulty: number,
  position?: Position,
  effectLevel?: EffectLevel
): TestOutcome => ({
  outcome,
  roll: {
    expression: "d20+5",
    rolls: [roll - 5],
    total: roll,
    modifier: 5,
  },
  difficulty,
  margin: roll - difficulty,
  position,
  effectLevel,
  skill: "Test Skill",
  characterName: "Test Character",
});

/**
 * Default state - ready for next roll
 */
export const Default: Story = {
  render: () => (
    <div className="w-80 h-[500px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <GMToolsPanel
        onQuickAction={(action) => console.log("Quick action:", action)}
      />
    </div>
  ),
};

/**
 * With controlled Position/Effect
 */
export const Controlled: Story = {
  render: () => {
    const ControlledPanel = () => {
      const [position, setPosition] = useState<Position>("risky");
      const [effect, setEffect] = useState<EffectLevel>("standard");

      return (
        <div className="w-80 h-[500px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
          <GMToolsPanel
            position={position}
            effect={effect}
            onPositionChange={setPosition}
            onEffectChange={setEffect}
            onQuickAction={(action) => console.log("Quick action:", action)}
          />
          <div className="p-3 border-t border-gray-800 text-xs text-gray-400">
            Current: {position} / {effect}
          </div>
        </div>
      );
    };

    return <ControlledPanel />;
  },
};

/**
 * With partial outcome - shows GM guidance
 */
export const WithPartialOutcome: Story = {
  render: () => (
    <div className="w-80 h-[600px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <GMToolsPanel
        latestOutcome={createOutcome("partial", 12, 15, "risky", "standard")}
        onQuickAction={(action) => console.log("Quick action:", action)}
      />
    </div>
  ),
};

/**
 * With failure outcome - shows severe GM guidance
 */
export const WithFailureOutcome: Story = {
  render: () => (
    <div className="w-80 h-[600px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <GMToolsPanel
        latestOutcome={createOutcome("failure", 6, 15, "desperate", "standard")}
        onQuickAction={(action) => console.log("Quick action:", action)}
      />
    </div>
  ),
};

/**
 * With critical failure - maximum danger guidance
 */
export const WithCriticalFailure: Story = {
  render: () => (
    <div className="w-80 h-[600px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <GMToolsPanel
        latestOutcome={createOutcome("critical_failure", 1, 15, "desperate", "limited")}
        onQuickAction={(action) => console.log("Quick action:", action)}
      />
    </div>
  ),
};

/**
 * Success outcome - no guidance needed
 */
export const WithSuccessOutcome: Story = {
  render: () => (
    <div className="w-80 h-[500px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <GMToolsPanel
        latestOutcome={createOutcome("success", 18, 15, "risky", "standard")}
        onQuickAction={(action) => console.log("Quick action:", action)}
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "When the outcome is success/critical_success, GM guidance is hidden.",
      },
    },
  },
};

/**
 * Different position settings
 */
export const PositionVariants: Story = {
  render: () => (
    <div className="flex gap-4">
      <div className="w-80 h-[400px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
        <div className="px-3 py-1 bg-blue-500/20 text-blue-400 text-xs">
          Controlled
        </div>
        <GMToolsPanel
          position="controlled"
          effect="standard"
          latestOutcome={createOutcome("partial", 12, 15, "controlled", "standard")}
        />
      </div>

      <div className="w-80 h-[400px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
        <div className="px-3 py-1 bg-amber-500/20 text-amber-400 text-xs">
          Risky
        </div>
        <GMToolsPanel
          position="risky"
          effect="standard"
          latestOutcome={createOutcome("partial", 12, 15, "risky", "standard")}
        />
      </div>

      <div className="w-80 h-[400px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
        <div className="px-3 py-1 bg-red-500/20 text-red-400 text-xs">
          Desperate
        </div>
        <GMToolsPanel
          position="desperate"
          effect="standard"
          latestOutcome={createOutcome("partial", 12, 15, "desperate", "standard")}
        />
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};

/**
 * Quick action callbacks
 */
export const QuickActions: Story = {
  render: () => {
    const QuickActionsPanel = () => {
      const [lastAction, setLastAction] = useState<GMQuickAction | null>(null);

      return (
        <div className="w-80 bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
          <GMToolsPanel onQuickAction={setLastAction} />
          {lastAction && (
            <div className="p-3 border-t border-gray-700 bg-gray-800">
              <div className="text-xs text-gray-400">Last action:</div>
              <div className="text-sm text-green-400 font-mono">{lastAction}</div>
            </div>
          )}
        </div>
      );
    };

    return <QuickActionsPanel />;
  },
  parameters: {
    docs: {
      description: {
        story: "Click quick action buttons to see callback values.",
      },
    },
  },
};

/**
 * In sidebar context (3-column layout)
 */
export const InSidebarContext: Story = {
  render: () => (
    <div className="flex h-[600px] bg-gray-950">
      {/* Simulated left sidebar */}
      <div className="w-72 bg-gray-900 border-r border-gray-800">
        <div className="p-3 border-b border-gray-800">
          <span className="text-xs text-gray-500 uppercase">Characters</span>
        </div>
      </div>

      {/* Main content area */}
      <div className="flex-1 flex items-center justify-center text-gray-600">
        Chat area
      </div>

      {/* Right sidebar with GMToolsPanel */}
      <div className="w-80 bg-gray-900 border-l border-gray-800 flex flex-col">
        {/* Outcome Panel (top half) */}
        <div className="h-1/2 border-b border-gray-700">
          <div className="px-3 py-2 border-b border-gray-800">
            <h3 className="text-xs text-gray-500 uppercase">Recent Outcomes</h3>
          </div>
          <div className="p-3 text-xs text-gray-500 text-center">
            Outcomes appear here...
          </div>
        </div>

        {/* GM Tools Panel (bottom half) */}
        <div className="flex-1 overflow-y-auto">
          <GMToolsPanel
            latestOutcome={createOutcome("partial", 12, 15, "risky", "standard")}
            onQuickAction={(action) => console.log("Quick action:", action)}
          />
        </div>
      </div>
    </div>
  ),
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        story: "Shows GMToolsPanel in context of the 3-column GM view layout.",
      },
    },
  },
};

/**
 * Combined with OutcomePanel
 */
export const CombinedRightSidebar: Story = {
  render: () => {
    const mockOutcomes: TestOutcome[] = [
      createOutcome("partial", 12, 15, "risky", "standard"),
      createOutcome("success", 18, 12, "controlled", "great"),
      createOutcome("failure", 6, 15, "desperate", "limited"),
    ];

    return (
      <div className="w-80 h-[700px] bg-gray-900 border border-gray-800 rounded-lg overflow-hidden flex flex-col">
        {/* Outcomes section */}
        <div className="h-2/5 border-b border-gray-700 flex flex-col">
          <div className="px-3 py-2 border-b border-gray-800">
            <h3 className="text-xs text-gray-500 uppercase">Recent Outcomes</h3>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
            {mockOutcomes.map((outcome, i) => (
              <div
                key={i}
                className={`p-2 rounded border text-xs ${
                  outcome.outcome === "success"
                    ? "border-green-500/30 bg-green-500/5"
                    : outcome.outcome === "partial"
                    ? "border-amber-500/30 bg-amber-500/5"
                    : "border-red-500/30 bg-red-500/5"
                }`}
              >
                <div className="flex justify-between">
                  <span className="text-gray-400">{outcome.characterName}</span>
                  <span className="capitalize">{outcome.outcome}</span>
                </div>
                <div className="font-mono text-gray-300">
                  {outcome.roll.total} vs {outcome.difficulty}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* GM Tools section */}
        <div className="flex-1 overflow-y-auto">
          <GMToolsPanel
            latestOutcome={mockOutcomes[0]}
            onQuickAction={(action) => console.log("Quick action:", action)}
          />
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Full right sidebar layout combining OutcomePanel and GMToolsPanel.",
      },
    },
  },
};
