/**
 * Stories for TypewriterText / useTypewriter — the character-reveal
 * primitive ported from the frame surface (apps/web useTypewriter).
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { TypewriterText } from "@mythxengine/glyphkit";

const NARRATION =
  "The lantern gutters. Something below decks answers the bell — twice, then not at all.";

const meta: Meta<typeof TypewriterText> = {
  title: "4 Domain/TypewriterText",
  component: TypewriterText,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof TypewriterText>;

export const Default: Story = {
  render: () => (
    <div style={{ width: 420 }} className="font-terminal text-[16px] text-[var(--foreground)]">
      <TypewriterText text={NARRATION} data-testid="tw" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("tw");
    // The animated slice is the first aria-hidden span; the SR copy always
    // carries the full text.
    const visibleSlice = el.querySelector("span[aria-hidden]");
    await expect(el.textContent).toContain(NARRATION); // sr-only copy
    // Click-to-skip reveals the full text in the visible slice.
    await userEvent.click(el);
    await waitFor(() => expect(visibleSlice?.textContent).toBe(NARRATION));
  },
};

function ClickToSkipHarness() {
  const [done, setDone] = React.useState(false);
  return (
    <div style={{ width: 420 }} className="font-terminal text-[16px] text-[var(--foreground)]">
      <TypewriterText
        text={NARRATION}
        charsPerTick={1}
        data-testid="tw-slow"
        onDone={() => setDone(true)}
      />
      {done && (
        <span data-testid="tw-done" className="font-pixel text-[8px] text-[var(--success)]">
          DONE
        </span>
      )}
    </div>
  );
}

export const ClickToSkip: Story = {
  render: () => <ClickToSkipHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("tw-slow");
    await userEvent.click(el);
    const visibleSlice = el.querySelector("span[aria-hidden]");
    await waitFor(() => expect(visibleSlice?.textContent).toBe(NARRATION));
    // onDone fired after the skip completed the reveal.
    await waitFor(() => expect(canvas.getByTestId("tw-done")).toBeTruthy());
  },
};

export const Instant: Story = {
  render: () => (
    <div style={{ width: 420 }} className="font-terminal text-[16px] text-[var(--foreground)]">
      <TypewriterText text={NARRATION} enabled={false} data-testid="tw-instant" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("tw-instant");
    const visibleSlice = el.querySelector("span[aria-hidden]");
    await expect(visibleSlice?.textContent).toBe(NARRATION);
  },
};

export const PersistentCursor: Story = {
  render: () => (
    <div style={{ width: 420 }} className="font-terminal text-[16px] text-[var(--primary)]">
      <TypewriterText text="> READY." enabled={false} persistCursor data-testid="tw-cursor" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("tw-cursor");
    await expect(el.querySelector(".animate-pixel-blink")).not.toBeNull();
  },
};

export const DialogueParagraph: Story = {
  render: () => (
    <div
      style={{ width: 480 }}
      className="border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-4"
    >
      <span className="font-pixel text-[10px] uppercase text-[var(--accent)]">Harbormaster</span>
      <TypewriterText
        as="p"
        text={
          "You'll want to turn that boat around, stranger. The Blazing Sun took the last crew fool enough to chase the bell."
        }
        className="mt-2 block font-terminal text-[15px] leading-relaxed text-[var(--foreground)]"
      />
    </div>
  ),
};
