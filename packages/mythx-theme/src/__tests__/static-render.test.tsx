/**
 * API-compat tests for the motion-free core:
 *
 * - without a motion runtime, components render static DOM and silently
 *   strip motion passthrough props (nothing leaks onto the DOM element)
 * - with GlyphMotionProvider (framer-motion, from the /motion subpath)
 *   the same JSX renders through the animated path
 *
 * Uses react-dom/server so the tests run in a plain node environment.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "../components/Button.js";
import { Card } from "../components/Card.js";
import { Dialog, DialogTitle } from "../components/Dialog.js";
import { Drawer } from "../components/Drawer.js";
import { PixelToast } from "../components/PixelToast.js";
import { Icon } from "../components/Icon.js";
import { GlyphMotionProvider } from "../motion/GlyphMotionProvider.js";

describe("static rendering without a motion runtime", () => {
  it("Button renders a plain <button> and strips motion props", () => {
    const html = renderToStaticMarkup(
      <Button variant="pixel" motion="pixel" whileHover={{ y: -2 }} transition={{ duration: 0.2 }}>
        START
      </Button>
    );
    expect(html).toContain("<button");
    expect(html).toContain("START");
    expect(html).not.toContain("whileHover");
    expect(html).not.toContain("transition=");
  });

  it("Card renders a plain <div> and strips motion props", () => {
    const html = renderToStaticMarkup(
      <Card variant="elevated" motion="selectable" selected animate="selected" data-x="kept">
        Loot
      </Card>
    );
    expect(html).toContain("<div");
    expect(html).toContain("Loot");
    expect(html).toContain('data-x="kept"');
    expect(html).not.toContain("animate=");
  });

  it("Dialog renders nothing when closed, static surface when open", () => {
    expect(renderToStaticMarkup(<Dialog open={false}>hidden</Dialog>)).toBe("");
    const html = renderToStaticMarkup(
      <Dialog open aria-label="confirm">
        <DialogTitle>Confirm</DialogTitle>
      </Dialog>
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Confirm");
  });

  it("Drawer renders nothing when closed, static surface when open", () => {
    expect(renderToStaticMarkup(<Drawer open={false}>hidden</Drawer>)).toBe("");
    const html = renderToStaticMarkup(
      <Drawer open side="left" aria-label="inventory">
        Inventory
      </Drawer>
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Inventory");
  });

  it("PixelToast renders statically with buttons when open", () => {
    expect(
      renderToStaticMarkup(<PixelToast open={false} title="Update" onDismiss={() => {}} />)
    ).toBe("");
    const html = renderToStaticMarkup(
      <PixelToast
        open
        title="Update Available"
        message="A new version is ready."
        actionLabel="UPDATE"
        onAction={() => {}}
        dismissLabel="DISMISS"
        onDismiss={() => {}}
      />
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Update Available");
    expect(html).toContain("UPDATE");
    expect(html).toContain("DISMISS");
  });

  it("Icon renders registry SVGs (and stays static even with animation set)", () => {
    const html = renderToStaticMarkup(<Icon name="ui-close" animation="spin" />);
    expect(html).toContain("<svg");
    expect(html).toContain("pixel-icon");
  });
});

describe("animated rendering with GlyphMotionProvider", () => {
  it("Button renders through framer-motion without prop changes", () => {
    const html = renderToStaticMarkup(
      <GlyphMotionProvider>
        <Button variant="pixel">START</Button>
      </GlyphMotionProvider>
    );
    expect(html).toContain("<button");
    expect(html).toContain("START");
  });

  it("Dialog renders through AnimatePresence when open", () => {
    const html = renderToStaticMarkup(
      <GlyphMotionProvider>
        <Dialog open aria-label="confirm">
          <DialogTitle>Confirm</DialogTitle>
        </Dialog>
      </GlyphMotionProvider>
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Confirm");
  });
});
