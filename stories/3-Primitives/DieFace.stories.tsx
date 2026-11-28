import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, waitFor, within } from "storybook/test";
import { DieFace } from "@mythxengine/glyphkit";

/**
 * DieFace (#998) — the pixel d20 face the OutcomeCard shows in place of the
 * roll text. The tumble is deterministic and always settles on `value`;
 * with reduced motion (or `tumble={false}`) the final face shows at once.
 */
const meta: Meta<typeof DieFace> = {
  title: "3 Primitives/DieFace",
  component: DieFace,
  parameters: { layout: "centered" },
  args: { value: 14, tumble: false },
};
export default meta;
type Story = StoryObj<typeof DieFace>;

export const Neutral: Story = {
  args: { value: 14, tumble: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const face = canvas.getByRole("img", { name: "d20 rolled 14" });
    await expect(face.textContent).toBe("14");
    await expect(face.dataset.tone).toBe("neutral");
  },
};

export const CriticalSuccess: Story = {
  args: { value: 20, tone: "critical-success", tumble: false },
  play: async ({ canvasElement }) => {
    const face = within(canvasElement).getByRole("img", { name: "d20 rolled 20" });
    await expect(face.className).toContain("--outcome-critical-success");
  },
};

export const CriticalFailure: Story = {
  args: { value: 1, tone: "critical-failure", tumble: false },
  play: async ({ canvasElement }) => {
    const face = within(canvasElement).getByRole("img", { name: "d20 rolled 1" });
    await expect(face.className).toContain("--outcome-critical-failure");
  },
};

/** Both sizes: `sm` fits the 16px OutcomeCard banner, `default` is 32px. */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-4 text-[var(--foreground)]">
      <div
        className="flex h-4 items-center gap-2 font-pixel text-[length:var(--typo-label)] uppercase"
      >
        <DieFace value={17} size="sm" tumble={false} />
        <span>Success</span>
      </div>
      <DieFace value={17} tumble={false}/>
      <DieFace value={20} size="sm" tone="critical-success" tumble={false} />
      <DieFace value={1} tone="critical-failure" tumble={false} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const faces = within(canvasElement).getAllByRole("img");
    await expect(faces).toHaveLength(4);
    await expect(Math.round(faces[0]!.getBoundingClientRect().height)).toBe(16);
    await expect(Math.round(faces[1]!.getBoundingClientRect().height)).toBe(32);
  },
};

/** The live-beat tumble: steps through deterministic faces, settles on 17. */
export const Tumble: Story = {
  args: { value: 17, tumble: true },
  render: (args) => {
    const [key, setKey] = React.useState(0);
    return (
      <div className="flex items-center gap-4">
        <DieFace key={key} {...args} />
        <button
          type="button"
          className="border-2 border-[var(--border)] px-2 font-pixel text-[length:var(--typo-label)] text-[var(--foreground)]"
          onClick={() => setKey((k) => k + 1)}
        >
          Reroll
        </button>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const face = within(canvasElement).getByRole("img", { name: "d20 rolled 17" });
    await waitFor(() => expect(face.dataset.tumbling).toBe("false"), { timeout: 2000 });
    await expect(face.textContent).toBe("17");
  },
};

/**
 * Reduced motion: the story forces `prefers-reduced-motion: reduce` via a
 * `matchMedia` stub; the final face renders at once even with `tumble`.
 */
export const ReducedMotion: Story = {
  args: { value: 17, tumble: true },
  beforeEach: () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => {
      const mql = original.call(window, query);
      if (!query.includes("prefers-reduced-motion")) return mql;
      return {
        matches: true,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      } as MediaQueryList;
    }) as typeof window.matchMedia;
    return () => {
      window.matchMedia = original;
    };
  },
  play: async ({ canvasElement }) => {
    const face = within(canvasElement).getByRole("img", { name: "d20 rolled 17" });
    await expect(face.dataset.tumbling).toBe("false");
    await expect(face.textContent).toBe("17");
  },
};
