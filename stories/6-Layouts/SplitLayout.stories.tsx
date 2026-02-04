import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SplitLayout } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";

/**
 * SplitLayout is the standard game layout composition for active game sessions.
 * It provides a flexible layout with status rail, main content, optional command bar,
 * and optional drawers on either side.
 *
 * Layout structure:
 * ```
 * ┌────────────────┬─────────────────────────────────┬──────────────┐
 * │  SECONDARY     │         MAIN CONTENT            │   DRAWER     │
 * │  DRAWER (opt)  │                                 │  (optional)  │
 * ├────────────────┤  ┌─────────────────────────┐   │              │
 * │  STATUS RAIL   │  │                         │   │              │
 * │                │  │       Main Stage        │   │              │
 * │                │  │                         │   │              │
 * │                │  └─────────────────────────┘   │              │
 * │                │                                 │              │
 * │                │  ┌─────────────────────────┐   │              │
 * │                │  │     Command Bar         │   │              │
 * │                │  └─────────────────────────┘   │              │
 * └────────────────┴─────────────────────────────────┴──────────────┘
 * ```
 *
 * Use this inside GameSessionLayout for active game sessions.
 */
const meta: Meta<typeof SplitLayout> = {
  title: "6 Layouts/SplitLayout",
  component: SplitLayout,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    drawerPosition: {
      control: "select",
      options: ["left", "right"],
    },
    statusRailWidth: {
      control: "select",
      options: ["w-48", "w-56", "w-64", "w-72"],
    },
  },
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SplitLayout>;

/** Demo status rail content */
function MockStatusRail() {
  return (
    <>
      <div className="px-3 py-2 border-b-4 border-[var(--primary)] flex items-center justify-between">
        <span className="font-pixel text-[10px] text-[var(--primary)]">SOLO</span>
        <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">Day 3</span>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-4 pt-2">
        <PixelWindow title="CHARACTER" variant="default">
          <div className="space-y-2">
            <div className="font-pixel text-xs text-[var(--foreground)]">Elara the Swift</div>
            <div className="flex items-center gap-2">
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">HP</span>
              <div className="flex-1 h-2 bg-[var(--foreground-muted)]/20">
                <div className="h-full w-3/4 bg-[var(--success)]" />
              </div>
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">65/80</span>
            </div>
          </div>
        </PixelWindow>
        <PixelWindow title="PARTY" variant="simple">
          <div className="space-y-2 font-pixel text-[10px] text-[var(--foreground-muted)]">
            <div>Theron the Bold</div>
            <div>Grimrok the Wise</div>
          </div>
        </PixelWindow>
        <PixelWindow title="SITUATION" variant="simple">
          <div className="font-pixel text-[10px] text-[var(--foreground-muted)]">
            Exploring the ancient ruins...
          </div>
        </PixelWindow>
      </div>
    </>
  );
}

/** Demo main stage content */
function MockMainContent() {
  return (
    <PixelWindow title="NARRATIVE" variant="default" className="h-full">
      <div className="h-full flex flex-col">
        <div className="flex-1 overflow-y-auto space-y-4 p-2">
          <p className="font-pixel text-xs text-[var(--foreground)]">
            You stand at the entrance of the ancient ruins. Torchlight flickers against weathered stone walls,
            casting dancing shadows across the floor.
          </p>
          <p className="font-pixel text-xs text-[var(--foreground-muted)]">
            The air is thick with the smell of dust and age. Somewhere in the darkness ahead,
            you hear the faint sound of dripping water.
          </p>
          <p className="font-pixel text-xs text-[var(--foreground)]">
            Three passages branch off from this chamber: one leading left, one straight ahead,
            and one to the right. Strange symbols are carved above each archway.
          </p>
        </div>
      </div>
    </PixelWindow>
  );
}

/** Demo command bar */
function MockCommandBar() {
  return (
    <div className="px-2 pb-2">
      <PixelWindow variant="simple">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="What do you do?"
            className="flex-1 px-3 py-2 bg-[var(--background)] border-2 border-[var(--foreground-muted)]/30 font-pixel text-xs text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
          />
          <button
            type="button"
            className="px-4 py-2 bg-[var(--primary)] text-[var(--primary-foreground)] font-pixel text-xs"
          >
            Act
          </button>
        </div>
      </PixelWindow>
    </div>
  );
}

/** Demo drawer content */
function MockDrawer() {
  return (
    <div className="w-64 h-full bg-[var(--surface)] border-l-2 border-[var(--foreground-muted)]/30 p-2">
      <div className="font-pixel text-[10px] text-[var(--foreground-muted)] uppercase mb-2">Game Log</div>
      <div className="space-y-2 font-pixel text-[10px] text-[var(--foreground-muted)]">
        <div>You entered the ruins.</div>
        <div>Rolled Perception: 14</div>
        <div>Found a hidden passage.</div>
        <div>Encountered a trap.</div>
        <div>Disarmed successfully.</div>
      </div>
    </div>
  );
}

/** Demo secondary drawer content */
function MockSecondaryDrawer() {
  return (
    <div className="w-56 h-full bg-[var(--surface)] border-r-2 border-[var(--foreground-muted)]/30 p-2">
      <div className="font-pixel text-[10px] text-[var(--foreground-muted)] uppercase mb-2">Quick Actions</div>
      <div className="space-y-2">
        <button
          type="button"
          className="w-full px-2 py-1 bg-[var(--primary)]/20 hover:bg-[var(--primary)]/30 font-pixel text-[10px] text-[var(--foreground)] text-left"
        >
          Investigate
        </button>
        <button
          type="button"
          className="w-full px-2 py-1 bg-[var(--primary)]/20 hover:bg-[var(--primary)]/30 font-pixel text-[10px] text-[var(--foreground)] text-left"
        >
          Attack
        </button>
        <button
          type="button"
          className="w-full px-2 py-1 bg-[var(--primary)]/20 hover:bg-[var(--primary)]/30 font-pixel text-[10px] text-[var(--foreground)] text-left"
        >
          Defend
        </button>
        <button
          type="button"
          className="w-full px-2 py-1 bg-[var(--primary)]/20 hover:bg-[var(--primary)]/30 font-pixel text-[10px] text-[var(--foreground)] text-left"
        >
          Use Item
        </button>
      </div>
    </div>
  );
}

/**
 * Basic layout with just status rail and main content.
 * The minimum required props for SplitLayout.
 */
export const Basic: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
  },
};

/**
 * With command bar at the bottom.
 * Common setup for action input.
 */
export const WithCommandBar: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
  },
};

/**
 * With right drawer for game log or inventory.
 */
export const WithDrawer: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
  },
};

/**
 * Drawer on the left side instead of right.
 */
export const DrawerOnLeft: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
    drawerPosition: "left",
  },
};

/**
 * With secondary drawer for additional panels.
 * The secondary drawer appears on the opposite side of the primary drawer.
 */
export const WithSecondaryDrawer: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
    secondaryDrawer: <MockSecondaryDrawer />,
  },
};

/**
 * Secondary drawer with left primary drawer.
 * Secondary appears on right when primary is on left.
 */
export const SecondaryWithLeftPrimary: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
    drawerPosition: "left",
    secondaryDrawer: <MockSecondaryDrawer />,
  },
};

/**
 * Narrow status rail for compact layouts.
 */
export const NarrowStatusRail: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    statusRailWidth: "w-48",
  },
};

/**
 * Wide status rail for more detailed panels.
 */
export const WideStatusRail: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
    statusRailWidth: "w-72",
  },
};

/**
 * Full setup with all slots filled.
 * Maximum information density layout.
 */
export const FullSetup: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
    commandBar: <MockCommandBar />,
    drawer: <MockDrawer />,
    secondaryDrawer: <MockSecondaryDrawer />,
    statusRailWidth: "w-56",
  },
};

/**
 * Minimal layout - no command bar or drawers.
 * Just status and main content for simple displays.
 */
export const Minimal: Story = {
  args: {
    statusRail: <MockStatusRail />,
    mainContent: <MockMainContent />,
  },
};
