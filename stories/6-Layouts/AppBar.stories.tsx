import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { AppBar } from "@/components/layouts/AppBar";
import { AppShell } from "@/components/layouts/AppShell";
import { Icon } from "@mythxengine/mythx-theme";
import { PixelButton } from "@mythxengine/mythx-theme/motion";

/**
 * AppBar — shared breadcrumb + actions header.
 *
 * Renders left-to-right: chevron-separated breadcrumb chain on the
 * left, optional action slot on the right. The bar is `flex-shrink-0`
 * so it lives as the FIRST child of `AppShell`'s content slot, with
 * the page's main view filling the remaining viewport.
 *
 * The last breadcrumb segment is always plain text with
 * `aria-current="page"` (current location, not a link). Earlier
 * segments with an `href` become clickable. Pass `[]` to omit the
 * breadcrumb entirely.
 */
const meta: Meta<typeof AppBar> = {
  title: "6 Layouts/AppBar",
  component: AppBar,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof AppBar>;

/** Wrap each story in AppShell so the bar's spacing reads correctly. */
function ShellWrap({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {children}
      <main className="flex-1 min-h-0 p-6 bg-(--background)">
        <p className="font-pixel text-[length:var(--typo-body)] text-(--foreground-muted)">
          Page workspace.
        </p>
      </main>
    </AppShell>
  );
}

/**
 * Single segment — current page only, no link. Rare in practice
 * (most routes carry at least Home → X) but valid.
 */
export const SingleSegment: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [{ label: "Home" }],
  },
};

/**
 * Two segments — Home → current. Typical for a top-level route
 * (e.g. /worlds, /play, /dashboard).
 */
export const TwoSegments: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Worlds" }],
  },
};

/**
 * Three segments — Home → category → current. Used by /world/[id],
 * /generate (Home → Worlds → Generate), /solo/new, etc.
 */
export const ThreeSegments: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Worlds", href: "/worlds" },
      { label: "Aetheris" },
    ],
  },
};

/**
 * With single action — primary CTA on the right side.
 * Pattern from /world/[id] (Start Session) and /generate (no actions).
 */
export const SingleAction: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Worlds", href: "/worlds" },
      { label: "Aetheris" },
    ],
    actions: (
      <PixelButton
        variant="pixel"
        className="px-3 py-1.5 font-pixel text-[length:var(--typo-body)]"
      >
        <Icon name="ui-play" size="xs" className="mr-1.5" />
        Start Session
      </PixelButton>
    ),
  },
};

/**
 * With multiple actions — buttons gap-spaced on the right.
 * Pattern from /worlds (New Empty + Generate).
 */
export const MultipleActions: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [{ label: "Home", href: "/" }, { label: "Worlds" }],
    actions: (
      <>
        <button
          type="button"
          className="px-3 py-1.5 font-pixel text-[length:var(--typo-body)] bg-(--surface) text-(--foreground) border-2 border-(--foreground-muted)/40 hover:border-(--primary)/60 inline-flex items-center gap-1.5"
        >
          <Icon name="ui-plus" size="xs" aria-hidden />
          New Empty
        </button>
        <button
          type="button"
          className="px-3 py-1.5 font-pixel text-[length:var(--typo-body)] bg-[var(--primary)] text-[var(--primary-foreground)] border-2 border-[var(--primary)] inline-flex items-center gap-1.5"
        >
          <Icon name="ui-star" size="xs" aria-hidden />
          Generate
        </button>
      </>
    ),
  },
};

/**
 * Long breadcrumb labels — verifies the truncation behavior.
 * Each segment uses `truncate` so a long world or session name
 * doesn't blow out the bar height.
 */
export const LongLabels: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [
      { label: "Home", href: "/" },
      { label: "Worlds", href: "/worlds" },
      { label: "Aetheris: The Floating Archipelago of Forgotten Memories and Sundered Skies" },
    ],
  },
};

/**
 * Empty breadcrumbs — bar collapses to just the actions slot.
 * Used by the home/title screen pattern (no AppBar at all is more
 * common, but `breadcrumbs={[]}` is also valid).
 */
export const NoBreadcrumb: Story = {
  render: (args) => (
    <ShellWrap>
      <AppBar {...args} />
    </ShellWrap>
  ),
  args: {
    breadcrumbs: [],
    actions: (
      <button
        type="button"
        className="px-3 py-1.5 font-pixel text-[length:var(--typo-body)] bg-(--surface) text-(--foreground) border-2 border-(--foreground-muted)/40 inline-flex items-center gap-1.5"
      >
        <Icon name="ui-settings" size="xs" aria-hidden />
        Settings
      </button>
    ),
  },
};
