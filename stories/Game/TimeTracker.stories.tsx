import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useEffect } from "react";
import {
  TimeTracker,
  TimeTrackerInline,
} from "../../apps/web/src/components/game/TimeTracker";
import type { TimeSnapshot } from "@rpg-mcp/types";

/**
 * TimeTracker displays game time with day/night indication.
 * Shows period-of-day icons and animates on time changes.
 */
const meta: Meta<typeof TimeTracker> = {
  title: "Game/TimeTracker",
  component: TimeTracker,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact", "detailed"],
    },
    animate: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof TimeTracker>;

// Helper to create time snapshots
const createTime = (day: number, hour: number, minute: number): TimeSnapshot => ({
  day,
  hour,
  minute,
});

/**
 * Default time tracker
 */
export const Default: Story = {
  args: {
    time: createTime(1, 14, 30),
    variant: "default",
    animate: true,
  },
};

/**
 * Time periods throughout the day
 */
export const AllPeriods: Story = {
  render: () => {
    const periods = [
      { label: "Dawn (5-7)", time: createTime(1, 6, 0) },
      { label: "Morning (7-12)", time: createTime(1, 9, 30) },
      { label: "Midday (12-14)", time: createTime(1, 12, 45) },
      { label: "Afternoon (14-18)", time: createTime(1, 15, 15) },
      { label: "Dusk (18-20)", time: createTime(1, 19, 0) },
      { label: "Evening (20-23)", time: createTime(1, 21, 30) },
      { label: "Night (23-5)", time: createTime(2, 2, 0) },
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Time Periods</h3>
        {periods.map(({ label, time }) => (
          <div key={label} className="flex items-center gap-4">
            <span className="text-xs text-gray-500 w-28">{label}</span>
            <TimeTracker time={time} variant="compact" animate={false} />
          </div>
        ))}
      </div>
    );
  },
};

/**
 * Time tracker variants
 */
export const Variants: Story = {
  render: () => {
    const time = createTime(3, 14, 30);

    return (
      <div className="space-y-6">
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <TimeTracker time={time} variant="compact" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <TimeTracker time={time} variant="default" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Detailed</div>
          <TimeTracker time={time} variant="detailed" />
        </div>
      </div>
    );
  },
};

/**
 * Morning time
 */
export const Morning: Story = {
  args: {
    time: createTime(5, 8, 45),
    variant: "default",
  },
};

/**
 * Midday time
 */
export const Midday: Story = {
  args: {
    time: createTime(7, 12, 30),
    variant: "default",
  },
};

/**
 * Evening time
 */
export const Evening: Story = {
  args: {
    time: createTime(12, 21, 15),
    variant: "default",
  },
};

/**
 * Night time
 */
export const Night: Story = {
  args: {
    time: createTime(15, 2, 0),
    variant: "default",
  },
};

/**
 * Dawn time
 */
export const Dawn: Story = {
  args: {
    time: createTime(8, 5, 30),
    variant: "detailed",
  },
};

/**
 * Dusk time
 */
export const Dusk: Story = {
  args: {
    time: createTime(10, 19, 0),
    variant: "detailed",
  },
};

/**
 * Interactive time advancement
 */
export const InteractiveTime: Story = {
  render: () => {
    const [time, setTime] = useState({ day: 1, hour: 8, minute: 0 });

    const advanceTime = (minutes: number) => {
      setTime((prev) => {
        let newMinute = prev.minute + minutes;
        let newHour = prev.hour;
        let newDay = prev.day;

        while (newMinute >= 60) {
          newMinute -= 60;
          newHour++;
        }

        while (newHour >= 24) {
          newHour -= 24;
          newDay++;
        }

        return { day: newDay, hour: newHour, minute: newMinute };
      });
    };

    return (
      <div className="space-y-4">
        <TimeTracker time={time} variant="detailed" />

        <div className="flex gap-2">
          <button type="button"
            onClick={() => advanceTime(30)}
            className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            +30 min
          </button>
          <button type="button"
            onClick={() => advanceTime(60)}
            className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            +1 hour
          </button>
          <button type="button"
            onClick={() => advanceTime(360)}
            className="px-3 py-1 text-xs bg-purple-600 text-white rounded hover:bg-purple-700"
          >
            +6 hours
          </button>
          <button type="button"
            onClick={() => setTime({ day: 1, hour: 8, minute: 0 })}
            className="px-3 py-1 text-xs bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Reset
          </button>
        </div>

        <div className="text-xs text-gray-500">
          Click buttons to advance time and see animation
        </div>
      </div>
    );
  },
};

/**
 * Auto-advancing time (simulation)
 */
export const AutoAdvancing: Story = {
  render: () => {
    const [time, setTime] = useState({ day: 1, hour: 6, minute: 0 });
    const [running, setRunning] = useState(false);

    useEffect(() => {
      if (!running) return;

      const interval = setInterval(() => {
        setTime((prev) => {
          let newMinute = prev.minute + 15;
          let newHour = prev.hour;
          let newDay = prev.day;

          if (newMinute >= 60) {
            newMinute = 0;
            newHour++;
          }
          if (newHour >= 24) {
            newHour = 0;
            newDay++;
          }

          return { day: newDay, hour: newHour, minute: newMinute };
        });
      }, 500);

      return () => clearInterval(interval);
    }, [running]);

    return (
      <div className="space-y-4">
        <TimeTracker time={time} variant="detailed" />

        <button type="button"
          onClick={() => setRunning(!running)}
          className={`px-4 py-2 text-sm rounded ${
            running
              ? "bg-red-600 hover:bg-red-700"
              : "bg-green-600 hover:bg-green-700"
          } text-white`}
        >
          {running ? "Stop" : "Start"} Time
        </button>

        <div className="text-xs text-gray-500">
          Watch time advance through different periods
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Time auto-advances every 500ms (+15 min per tick) to show transitions.",
      },
    },
  },
};

// ============ Inline Display Stories ============

/**
 * Inline time display
 */
export const Inline: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        The party sets out at <TimeTrackerInline time={createTime(3, 8, 0)} /> to
        begin their journey.
      </p>
      <p className="text-sm text-gray-300">
        They arrive at the tavern at <TimeTrackerInline time={createTime(3, 20, 30)} />,
        exhausted from the road.
      </p>
      <p className="text-sm text-gray-300">
        The ritual must be completed by <TimeTrackerInline time={createTime(5, 0, 0)} />.
      </p>
    </div>
  ),
};

/**
 * Session header with time
 */
export const SessionHeader: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg w-80">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-200">
          The Haunted Manor
        </h3>
        <TimeTracker time={createTime(1, 22, 45)} variant="compact" />
      </div>
      <p className="text-xs text-gray-400">
        Session 3 - Investigation continues...
      </p>
    </div>
  ),
};

/**
 * GM time panel with deadlines
 */
export const GMTimePanel: Story = {
  render: () => {
    const currentTime = createTime(5, 14, 30);

    const deadlines = [
      { name: "Ritual Complete", time: createTime(5, 18, 0) },
      { name: "Guard Patrol", time: createTime(5, 16, 0) },
      { name: "Ship Departs", time: createTime(6, 6, 0) },
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg w-72">
        <h3 className="text-sm font-medium text-gray-200 mb-3">
          Time Tracker
        </h3>

        <TimeTracker time={currentTime} variant="default" />

        <div className="mt-4 pt-4 border-t border-gray-700">
          <div className="text-xs text-gray-500 uppercase mb-2">Deadlines</div>
          <div className="space-y-2">
            {deadlines.map((deadline, i) => (
              <div
                key={i}
                className="flex items-center justify-between text-xs"
              >
                <span className="text-gray-400">{deadline.name}</span>
                <TimeTrackerInline time={deadline.time} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "GM panel showing current time and upcoming deadlines.",
      },
    },
  },
};

/**
 * Day/night cycle display
 */
export const DayNightCycle: Story = {
  render: () => {
    const times = [
      createTime(1, 6, 0),
      createTime(1, 9, 0),
      createTime(1, 12, 0),
      createTime(1, 15, 0),
      createTime(1, 18, 0),
      createTime(1, 21, 0),
      createTime(2, 0, 0),
      createTime(2, 3, 0),
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm font-medium text-gray-200 mb-4">
          24-Hour Cycle
        </h3>
        <div className="grid grid-cols-4 gap-3">
          {times.map((time, i) => (
            <TimeTracker
              key={i}
              time={time}
              variant="compact"
              animate={false}
            />
          ))}
        </div>
      </div>
    );
  },
};
