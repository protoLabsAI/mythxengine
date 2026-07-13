/**
 * #617 regression guards: modal surfaces must never be POSITIONED via
 * transform/translate, because the motion presets animate `transform`
 * (x/y/scale) under GlyphMotionProvider and would clobber it mid-animation
 * (the Dialog used to jump off-center on enter/exit with the `scale` and
 * `alert` presets).
 *
 * The invariants:
 * - Dialog centers with `inset-0` + auto margins (+ `h-fit`), leaving
 *   `transform` entirely free for motion.
 * - Drawer anchors with edge utilities (top/left/right/bottom-0), never
 *   translate.
 * - PixelAlert centers with inset + `margin-inline:auto`, not
 *   `translateX(-50%)`.
 * - No dialog motion preset carries positional percentages (the old
 *   `alert` preset baked `x: "-50%"` into its poses), and every preset's
 *   resting `visible` pose is transform-neutral, so the at-rest surface is
 *   positioned purely by CSS.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Dialog } from "../components/Dialog.js";
import { Drawer } from "../components/Drawer.js";
import { PixelAlert } from "../motion/components/PixelDialog.js";
import { dialogVariantPresets, alertVariants } from "../motion/variants/dialog.js";

/** Object poses of a variants map (hidden/visible/exit), untyped so the
 * test doesn't depend on framer-motion's Variant unions. */
function posesOf(preset: object): Array<Record<string, unknown>> {
  return Object.values(preset).filter(
    (pose): pose is Record<string, unknown> => typeof pose === "object" && pose !== null
  );
}

describe("dialog motion presets keep transform free for motion", () => {
  it("no preset pose uses percentage (string) x/y offsets", () => {
    for (const [name, preset] of Object.entries(dialogVariantPresets)) {
      for (const pose of posesOf(preset)) {
        for (const axis of ["x", "y"] as const) {
          const value = pose[axis];
          expect(
            value === undefined || typeof value === "number",
            `${name} pose sets ${axis} to non-numeric ${JSON.stringify(value)} — ` +
              `percentage transforms conflict with CSS positioning`
          ).toBe(true);
        }
      }
    }
  });

  it("every preset's resting (visible) pose is transform-neutral", () => {
    for (const [name, preset] of Object.entries(dialogVariantPresets)) {
      const visible = (preset as Record<string, Record<string, unknown>>).visible;
      expect(visible, `${name} preset has no visible pose`).toBeDefined();
      expect(visible.x ?? 0, `${name} rests off-center on x`).toBe(0);
      expect(visible.y ?? 0, `${name} rests off-center on y`).toBe(0);
      expect(visible.scale ?? 1, `${name} rests scaled`).toBe(1);
      expect(visible.scaleY ?? 1, `${name} rests scaled on y`).toBe(1);
    }
  });

  it("the alert preset no longer bakes x centering into any pose", () => {
    for (const pose of posesOf(alertVariants)) {
      expect(pose).not.toHaveProperty("x");
    }
  });
});

describe("Dialog surface centering (SSR markup)", () => {
  it("centers with inset + auto margins, never translate", () => {
    const html = renderToStaticMarkup(
      <Dialog open aria-label="centering-probe">
        body
      </Dialog>
    );
    expect(html).toContain("inset-0");
    expect(html).toContain("m-auto");
    expect(html).toContain("h-fit");
    expect(html).not.toContain("translate");
    expect(html).not.toContain("left-1/2");
    expect(html).not.toContain("top-1/2");
  });
});

describe("Drawer surface anchoring (SSR markup)", () => {
  const anchors = {
    top: ["top-0", "left-0", "right-0"],
    bottom: ["bottom-0", "left-0", "right-0"],
    left: ["top-0", "left-0", "bottom-0"],
    right: ["top-0", "right-0", "bottom-0"],
  } as const;

  for (const [side, classes] of Object.entries(anchors)) {
    it(`anchors side="${side}" with edge utilities, never translate`, () => {
      const html = renderToStaticMarkup(
        <Drawer open side={side as keyof typeof anchors} aria-label="anchor-probe">
          body
        </Drawer>
      );
      for (const cls of classes) {
        expect(html).toContain(cls);
      }
      expect(html).not.toContain("translate");
    });
  }
});

describe("PixelAlert centering (SSR markup)", () => {
  it("centers with inset + margin-inline auto, not translateX(-50%)", () => {
    const html = renderToStaticMarkup(
      <PixelAlert open position="top" data-testid="alert-probe">
        alert body
      </PixelAlert>
    );
    expect(html).toContain("margin-inline:auto");
    expect(html).toContain("width:fit-content");
    // The motion pose may legitimately render translateY (slide-in), but
    // horizontal centering must never come from transform.
    expect(html).not.toContain("-50%");
  });
});
