import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  HPBar,
  HPBarSimple,
} from "../../apps/web/src/components/game/HPBar";
import {
  StressBar,
  StressBarCompact,
  StressControl,
} from "../../apps/web/src/components/game/StressBar";

/**
 * Game status bars for tracking HP and Stress.
 * HPBar uses color progression (green → amber → red) based on percentage.
 * StressBar uses FitD-style segmented display with trauma zone highlighting.
 */
const meta: Meta<typeof HPBar> = {
  title: "Game/StatusBars",
  component: HPBar,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof HPBar>;

// ============ HP Bar Stories ============

/**
 * Default HP bar with various health levels
 */
export const HPDefault: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-gray-400 mb-1">Full Health</div>
        <HPBar current={100} max={100} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">High Health (80%)</div>
        <HPBar current={80} max={100} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Mid Health (50%)</div>
        <HPBar current={50} max={100} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Low Health (20%)</div>
        <HPBar current={20} max={100} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Critical (5%)</div>
        <HPBar current={5} max={100} />
      </div>
    </div>
  ),
};

/**
 * HP bar variants (default, compact, mini)
 */
export const HPVariants: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-gray-400 mb-1">Default</div>
        <HPBar current={65} max={100} variant="default" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Compact</div>
        <HPBar current={65} max={100} variant="compact" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Mini</div>
        <HPBar current={65} max={100} variant="mini" />
      </div>
    </div>
  ),
};

/**
 * HP bar with temporary HP overlay
 */
export const HPWithTempHP: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-gray-400 mb-1">With Temp HP (+20)</div>
        <HPBar current={60} max={100} temp={20} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Low HP with Temp (+30)</div>
        <HPBar current={25} max={100} temp={30} />
      </div>
    </div>
  ),
};

/**
 * Interactive HP bar with damage/heal controls
 */
export const HPInteractive: Story = {
  render: () => {
    const [hp, setHp] = useState(100);
    const [damaged, setDamaged] = useState(false);
    const [criticalDamage, setCriticalDamage] = useState(false);

    const takeDamage = (amount: number, critical = false) => {
      setHp((prev) => Math.max(0, prev - amount));
      setDamaged(true);
      setCriticalDamage(critical);
      setTimeout(() => {
        setDamaged(false);
        setCriticalDamage(false);
      }, 300);
    };

    const heal = (amount: number) => {
      setHp((prev) => Math.min(100, prev + amount));
    };

    return (
      <div className="w-64">
        <HPBar
          current={hp}
          max={100}
          damaged={damaged}
          criticalDamage={criticalDamage}
        />
        <div className="flex gap-2 mt-4">
          <button type="button"
            onClick={() => takeDamage(10)}
            className="px-3 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700"
          >
            -10 DMG
          </button>
          <button type="button"
            onClick={() => takeDamage(25, true)}
            className="px-3 py-1 text-xs bg-red-800 text-white rounded hover:bg-red-900"
          >
            -25 CRIT!
          </button>
          <button type="button"
            onClick={() => heal(20)}
            className="px-3 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700"
          >
            +20 HEAL
          </button>
        </div>
        <div className="text-xs text-gray-500 mt-2">
          Click buttons to see damage/heal animations
        </div>
      </div>
    );
  },
};

/**
 * Simplified HP bar without value display
 */
export const HPBarSimpleVariant: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-gray-400 mb-1">Simple HP Bar</div>
        <HPBarSimple current={45} max={100} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Simple - Low</div>
        <HPBarSimple current={15} max={100} />
      </div>
    </div>
  ),
};

// ============ Stress Bar Stories ============

/**
 * Default stress bar (FitD-style 9 segments)
 */
export const StressDefault: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-1">No Stress</div>
        <StressBar current={0} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Low Stress (3/9)</div>
        <StressBar current={3} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Medium Stress (6/9)</div>
        <StressBar current={6} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">High Stress (8/9) - Trauma Zone</div>
        <StressBar current={8} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Max Stress (9/9) - Trauma!</div>
        <StressBar current={9} traumaTriggered />
      </div>
    </div>
  ),
};

/**
 * Stress bar variants
 */
export const StressVariants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-1">Default</div>
        <StressBar current={5} variant="default" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Compact</div>
        <StressBar current={5} variant="compact" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Mini</div>
        <StressBar current={5} variant="mini" />
      </div>
    </div>
  ),
};

/**
 * Compact stress bar variant
 */
export const StressBarCompactVariant: Story = {
  render: () => (
    <div className="space-y-4">
      <StressBarCompact current={2} />
      <StressBarCompact current={5} />
      <StressBarCompact current={8} />
    </div>
  ),
};

/**
 * Interactive stress control (GM tool)
 */
export const StressInteractive: Story = {
  render: () => {
    const [stress, setStress] = useState(4);

    return (
      <div>
        <div className="text-xs text-gray-400 mb-2">
          Click segments to add/remove stress
        </div>
        <StressControl current={stress} onChange={setStress} />
        <div className="text-xs text-gray-500 mt-2">
          Current: {stress}/9
        </div>
      </div>
    );
  },
};

/**
 * Stress with trauma animation
 */
export const StressTrauma: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-1">Trauma Triggered!</div>
        <StressBar current={9} traumaTriggered />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">Stress Just Added</div>
        <StressBar current={6} stressed />
      </div>
    </div>
  ),
};

/**
 * Custom max stress values
 */
export const StressCustomMax: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-1">6 Segment (3/6)</div>
        <StressBar current={3} max={6} />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-1">12 Segment (8/12)</div>
        <StressBar current={8} max={12} />
      </div>
    </div>
  ),
};

// ============ Combined Stories ============

/**
 * Character status panel with HP and Stress
 */
export const CharacterStatusPanel: Story = {
  render: () => {
    const [hp, setHp] = useState(75);
    const [stress, setStress] = useState(4);
    const [damaged, setDamaged] = useState(false);
    const [stressed, setStressed] = useState(false);

    const takeDamage = () => {
      setHp((prev) => Math.max(0, prev - 15));
      setDamaged(true);
      setTimeout(() => setDamaged(false), 300);
    };

    const addStress = () => {
      if (stress < 9) {
        setStress((prev) => prev + 1);
        setStressed(true);
        setTimeout(() => setStressed(false), 300);
      }
    };

    return (
      <div className="p-4 bg-gray-800 rounded-lg w-72">
        <h3 className="text-sm font-medium text-gray-200 mb-3">Theron the Bold</h3>

        <div className="space-y-3">
          <div>
            <div className="text-xs text-gray-500 mb-1">HP</div>
            <HPBar current={hp} max={100} damaged={damaged} />
          </div>

          <div>
            <div className="text-xs text-gray-500 mb-1">Stress</div>
            <StressBar
              current={stress}
              stressed={stressed}
              traumaTriggered={stress >= 9}
            />
          </div>
        </div>

        <div className="flex gap-2 mt-4">
          <button type="button"
            onClick={takeDamage}
            className="flex-1 px-2 py-1 text-xs bg-red-600/50 text-red-200 rounded hover:bg-red-600"
          >
            Take Damage
          </button>
          <button type="button"
            onClick={addStress}
            disabled={stress >= 9}
            className="flex-1 px-2 py-1 text-xs bg-purple-600/50 text-purple-200 rounded hover:bg-purple-600 disabled:opacity-50"
          >
            Add Stress
          </button>
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Combined HP and Stress display as it might appear on a character card.",
      },
    },
  },
};
