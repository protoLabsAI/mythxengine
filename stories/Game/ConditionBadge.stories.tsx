import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useRef, useEffect } from "react";
import {
  ConditionBadge,
  ConditionList,
} from "../../apps/web/src/components/game/ConditionBadge";

/**
 * ConditionBadge displays status effects with auto-styling based on condition name.
 * Supports 40+ pre-styled conditions with icons and animations.
 */
const meta: Meta<typeof ConditionBadge> = {
  title: "Game/ConditionBadge",
  component: ConditionBadge,
  subcomponents: { ConditionList },
  parameters: {
    layout: "centered",
  },
  argTypes: {
    name: {
      control: "text",
    },
    duration: {
      control: { type: "number", min: 0, max: 10 },
    },
    variant: {
      control: "select",
      options: ["default", "compact", "icon-only"],
    },
    entering: {
      control: "boolean",
    },
    removing: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ConditionBadge>;
type ConditionListStory = StoryObj<typeof ConditionList>;

/**
 * Default condition badge with controls
 */
export const Default: Story = {
  args: {
    name: "poisoned",
    duration: 3,
    variant: "default",
  },
};

/**
 * Common negative conditions
 */
export const NegativeConditions: Story = {
  render: () => {
    const conditions = [
      "poisoned",
      "stunned",
      "paralyzed",
      "frightened",
      "blinded",
      "deafened",
      "prone",
      "restrained",
      "grappled",
      "incapacitated",
      "unconscious",
      "exhausted",
      "burning",
      "frozen",
      "bleeding",
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Negative Conditions</h3>
        <div className="flex flex-wrap gap-2 max-w-md">
          {conditions.map((condition) => (
            <ConditionBadge key={condition} name={condition} />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Common positive conditions
 */
export const PositiveConditions: Story = {
  render: () => {
    const conditions = [
      "blessed",
      "hasted",
      "invisible",
      "protected",
      "empowered",
      "regenerating",
      "inspired",
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Positive Conditions</h3>
        <div className="flex flex-wrap gap-2">
          {conditions.map((condition) => (
            <ConditionBadge key={condition} name={condition} />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Neutral/tactical conditions
 */
export const NeutralConditions: Story = {
  render: () => {
    const conditions = ["concentrating", "hidden", "dodging"];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Neutral Conditions</h3>
        <div className="flex flex-wrap gap-2">
          {conditions.map((condition) => (
            <ConditionBadge key={condition} name={condition} />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Badge size variants
 */
export const Variants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <ConditionBadge name="poisoned" duration={3} variant="default" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <ConditionBadge name="poisoned" duration={3} variant="compact" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Icon Only</div>
        <ConditionBadge name="poisoned" duration={3} variant="icon-only" />
      </div>
    </div>
  ),
};

/**
 * Conditions with duration tracking
 */
export const WithDuration: Story = {
  render: () => (
    <div className="space-y-3">
      <h3 className="text-sm text-gray-400 mb-2">Duration Tracking</h3>
      <div className="flex gap-2">
        <ConditionBadge name="hasted" duration={5} />
        <ConditionBadge name="poisoned" duration={3} />
        <ConditionBadge name="stunned" duration={1} />
      </div>
      <div className="text-xs text-gray-500">
        Duration is shown in parentheses
      </div>
    </div>
  ),
};

/**
 * Entry animation
 */
export const EnteringAnimation: Story = {
  render: () => {
    const [show, setShow] = useState(false);

    return (
      <div className="space-y-4">
        <button type="button"
          onClick={() => setShow(!show)}
          className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          {show ? "Hide" : "Apply"} Condition
        </button>
        <div className="h-8">
          {show && <ConditionBadge name="blessed" entering />}
        </div>
        <div className="text-xs text-gray-500">
          Click to see the pop-in animation
        </div>
      </div>
    );
  },
};

/**
 * Removal animation
 */
export const RemovingAnimation: Story = {
  render: () => {
    const [removing, setRemoving] = useState(false);
    const timeoutRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (timeoutRef.current !== null) {
          clearTimeout(timeoutRef.current);
        }
      };
    }, []);

    return (
      <div className="space-y-4">
        <ConditionBadge name="poisoned" duration={1} removing={removing} />
        <button type="button"
          onClick={() => {
            setRemoving(true);
            timeoutRef.current = window.setTimeout(() => setRemoving(false), 500);
          }}
          disabled={removing}
          className="px-3 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
        >
          Remove Condition
        </button>
        <div className="text-xs text-gray-500">
          Click to see the pop-out animation
        </div>
      </div>
    );
  },
};

/**
 * Clickable conditions
 */
export const Clickable: Story = {
  render: () => {
    const [selected, setSelected] = useState<string | null>(null);

    const conditions = ["poisoned", "stunned", "blessed", "hasted"];

    return (
      <div className="space-y-4">
        <div className="flex gap-2">
          {conditions.map((condition) => (
            <ConditionBadge
              key={condition}
              name={condition}
              onClick={() => setSelected(condition)}
            />
          ))}
        </div>
        <div className="text-xs text-gray-400">
          Selected: {selected || "none"}
        </div>
      </div>
    );
  },
};

/**
 * Unknown/custom conditions get default styling
 */
export const CustomConditions: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400 mb-2">Custom Conditions</h3>
      <div className="flex flex-wrap gap-2">
        <ConditionBadge name="cursed" />
        <ConditionBadge name="marked" />
        <ConditionBadge name="hexed" />
        <ConditionBadge name="enraged" />
      </div>
      <div className="text-xs text-gray-500">
        Unknown conditions get default gray styling with ❓ icon
      </div>
    </div>
  ),
};

// ============ Condition List Stories ============

/**
 * ConditionList for multiple conditions
 */
export const ConditionListDefault: ConditionListStory = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400 mb-2">Condition List</h3>
      <ConditionList
        conditions={["poisoned", "frightened", "prone"]}
      />
    </div>
  ),
};

/**
 * ConditionList with duration objects
 */
export const ConditionListWithDuration: ConditionListStory = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400 mb-2">With Durations</h3>
      <ConditionList
        conditions={[
          { name: "hasted", duration: 5 },
          { name: "blessed", duration: 10 },
          { name: "poisoned", duration: 2 },
        ]}
      />
    </div>
  ),
};

/**
 * ConditionList variants
 */
export const ConditionListVariants: ConditionListStory = {
  render: () => {
    const conditions = ["poisoned", "stunned", "blessed"];

    return (
      <div className="space-y-4">
        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <ConditionList conditions={conditions} variant="default" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <ConditionList conditions={conditions} variant="compact" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Icon Only</div>
          <ConditionList conditions={conditions} variant="icon-only" />
        </div>
      </div>
    );
  },
};

/**
 * Interactive condition management
 */
export const InteractiveConditionList: ConditionListStory = {
  render: () => {
    const [conditions, setConditions] = useState([
      { name: "blessed", duration: 5 },
      { name: "hasted", duration: 3 },
    ]);

    const addCondition = () => {
      const options = ["poisoned", "stunned", "frightened", "burning", "frozen"];
      const random = options[Math.floor(Math.random() * options.length)];
      setConditions((prev) => [
        ...prev,
        { name: random, duration: Math.floor(Math.random() * 5) + 1 },
      ]);
    };

    const removeCondition = (name: string) => {
      setConditions((prev) => prev.filter((c) => c.name !== name));
    };

    return (
      <div className="space-y-4 p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center justify-between">
          <h3 className="text-sm text-gray-300">Active Conditions</h3>
          <button type="button"
            onClick={addCondition}
            className="px-2 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            + Add Random
          </button>
        </div>

        {conditions.length > 0 ? (
          <ConditionList
            conditions={conditions}
            onConditionClick={removeCondition}
          />
        ) : (
          <div className="text-xs text-gray-500">No active conditions</div>
        )}

        <div className="text-xs text-gray-500">
          Click a condition to remove it
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Interactive demo showing condition management with click-to-remove.",
      },
    },
  },
};

/**
 * Character status card with conditions
 */
export const CharacterConditionCard: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg w-72">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-200">Elara the Swift</h3>
        <span className="text-xs text-gray-500">Level 5 Rogue</span>
      </div>

      <div className="mb-3">
        <div className="text-xs text-gray-500 mb-1">Status</div>
        <ConditionList
          conditions={[
            { name: "invisible", duration: 4 },
            { name: "hasted", duration: 8 },
          ]}
          variant="compact"
        />
      </div>

      <div className="pt-3 border-t border-gray-700">
        <div className="text-xs text-gray-500 mb-1">Debuffs</div>
        <ConditionList
          conditions={[{ name: "exhausted" }]}
          variant="compact"
        />
      </div>
    </div>
  ),
};
