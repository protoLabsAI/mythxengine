/**
 * Stories for the screen-effect ports: GrainVignette overlay, the
 * animate-pixel-* utilities, and the .transition-pixel-* screen
 * transitions now shipped by the GlyphKit stylesheet/generator.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { GrainVignette } from "@mythxengine/glyphkit";

const meta: Meta = {
  title: "4 Domain/Screen Effects",
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj;

export const GrainVignetteOverlay: Story = {
  render: () => (
    <div
      data-testid="stage"
      className="relative overflow-hidden border-pixel border-[var(--foreground-muted)] bg-[var(--background)] p-8"
      style={{ width: 480, height: 300 }}
    >
      <p className="font-pixel text-[12px] uppercase text-[var(--primary)]">Doomed Seas</p>
      <p className="mt-3 font-terminal text-[15px] leading-relaxed text-[var(--foreground)]">
        The film-grain + vignette wash sits above the frame as a pointer-events-none overlay. It
        tints with the active theme&apos;s background so every preset keeps its own cast.
      </p>
      <GrainVignette position="absolute" grain={0.12} vignette={0.7} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stage = canvas.getByTestId("stage");
    const overlay = stage.querySelector('[aria-hidden="true"]') as HTMLElement;
    await expect(overlay).not.toBeNull();
    await expect(overlay.style.pointerEvents).toBe("none");
    // Two layers: vignette gradient + grain texture.
    await expect(overlay.children).toHaveLength(2);
  },
};

export const PixelAnimations: Story = {
  render: () => (
    <div className="grid grid-cols-3 gap-6 text-center font-pixel text-[9px] uppercase text-[var(--foreground)]">
      {(["pulse", "bounce", "blink", "spin", "fade-in", "pop"] as const).map((name) => (
        <div key={name} className="flex flex-col items-center gap-2">
          <div
            data-testid={`anim-${name}`}
            className={`h-8 w-8 border-pixel border-[var(--accent)] bg-[var(--primary)] animate-pixel-${name}`}
          />
          <span>{name}</span>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("anim-pulse");
    // The utility class resolves to a real animation (keyframes shipped
    // by the stylesheet).
    const style = getComputedStyle(el);
    await expect(style.animationName).toBe("pixel-pulse");
  },
};

function TransitionHarness() {
  const [transition, setTransition] = React.useState("scanline-in");
  const [tick, setTick] = React.useState(0);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex flex-wrap justify-center gap-1.5">
        {["scanline-in", "flash-in", "wipe-in", "pixelate-in", "glitch-in"].map((name) => (
          <button
            key={name}
            type="button"
            data-testid={`btn-${name}`}
            onClick={() => {
              setTransition(name);
              setTick((t) => t + 1);
            }}
            className="border-pixel border-[var(--primary)] px-2 py-1 font-pixel text-[8px] uppercase text-[var(--primary)]"
          >
            {name}
          </button>
        ))}
      </div>
      <div
        key={`${transition}-${tick}`}
        data-testid="transition-screen"
        className={`flex items-center justify-center border-pixel border-[var(--accent)] bg-[var(--surface)] transition-pixel-${transition}`}
        style={{ width: 380, height: 200 }}
      >
        <span className="font-pixel text-[11px] uppercase text-[var(--foreground)]">
          {transition}
        </span>
      </div>
    </div>
  );
}

export const ScreenTransitions: Story = {
  render: () => <TransitionHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("btn-glitch-in"));
    await waitFor(async () => {
      const screen = canvas.getByTestId("transition-screen");
      await expect(screen.className).toContain("transition-pixel-glitch-in");
      await expect(getComputedStyle(screen).animationName).toBe("glitch-in");
    });
  },
};
