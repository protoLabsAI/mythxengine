/**
 * PixelDialog modal semantics. With its overlay the dialog blocks the
 * page, so it must announce itself as a modal dialog — assistive tech
 * relies on that, and so do app-level shortcuts that stand down while a
 * modal is open (MythxEngine's "Escape opens Settings", #694). Overlay-less
 * surfaces such as PixelAlert stay plain animated panels.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PixelAlert, PixelDialog } from "../motion/components/PixelDialog.js";

describe("PixelDialog modal semantics (SSR markup)", () => {
  it("announces an overlaid dialog as modal", () => {
    const html = renderToStaticMarkup(
      <PixelDialog open aria-label="Settings">
        body
      </PixelDialog>
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
  });

  it("lets the consumer override the role", () => {
    const html = renderToStaticMarkup(
      <PixelDialog open role="alertdialog" aria-label="Exit game?">
        body
      </PixelDialog>
    );
    expect(html).toContain('role="alertdialog"');
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
  });

  it("leaves an overlay-less surface unannounced", () => {
    const panel = renderToStaticMarkup(
      <PixelDialog open showOverlay={false}>
        panel
      </PixelDialog>
    );
    const alert = renderToStaticMarkup(<PixelAlert open>saved</PixelAlert>);
    for (const html of [panel, alert]) {
      expect(html).not.toContain('role="dialog"');
      expect(html).not.toContain("aria-modal");
    }
  });
});
