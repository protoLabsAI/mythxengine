/**
 * SSR render tests for the G2 components (overlays, disclosure, feedback).
 * Everything here must render meaningful, accessible markup with
 * react-dom/server in a plain node environment — no motion runtime, no
 * client-only requirements for first paint.
 *
 * Interaction behavior (focus trap, queues, keyboard nav) lives in
 * g2-behavior.test.tsx (jsdom).
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AlertDialog } from "../components/AlertDialog.js";
import { PixelToast } from "../components/PixelToast.js";
import { ToastProvider, Toaster } from "../components/Toast.js";
import { Collapsible, CollapsibleContent } from "../components/Collapsible.js";
import { Accordion } from "../components/Accordion.js";
import { ContextMenu } from "../components/ContextMenu.js";
import { Menubar } from "../components/Menubar.js";
import { Breadcrumb } from "../components/Breadcrumb.js";
import { Pagination, paginationRange } from "../components/Pagination.js";
import { SegmentClock } from "../components/SegmentClock.js";

describe("AlertDialog (SSR)", () => {
  it("renders alertdialog semantics with title/description wiring", () => {
    const html = renderToStaticMarkup(
      <AlertDialog
        open
        title="Abandon quest?"
        description="Progress will be lost."
        confirmLabel="Abandon"
      />
    );
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Abandon quest?");
    expect(html).toContain("Progress will be lost.");
    expect(html).toContain("Abandon");
    expect(html).toContain("Cancel");
    // labelled/described by the actual title/description ids
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    const describedBy = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`id="${labelledBy}"`);
    expect(html).toContain(`id="${describedBy}"`);
  });

  it("renders nothing while closed", () => {
    expect(renderToStaticMarkup(<AlertDialog open={false} title="x" />)).toBe("");
  });

  it("danger variant paints the destructive dialog border", () => {
    const html = renderToStaticMarkup(<AlertDialog open title="Delete?" danger />);
    expect(html).toContain("border-[var(--error)]");
  });

  it("cancelLabel={null} renders confirm-only", () => {
    const html = renderToStaticMarkup(<AlertDialog open title="Heads up" cancelLabel={null} />);
    expect(html).toContain("Confirm");
    expect(html).not.toContain("Cancel");
  });
});

describe("PixelToast (SSR)", () => {
  it("injects zero raw CSS — no <style> block anywhere in the tree", () => {
    const html = renderToStaticMarkup(
      <PixelToast
        open
        title="UPDATE"
        message="ready"
        loading
        actionLabel="GO"
        onAction={() => {}}
      />
    );
    expect(html).not.toContain("<style");
    // The loading blink rides the generator-shipped pixel-blink keyframe.
    expect(html).toContain("pixel-blink");
  });

  it("variant colors the border and error escalates to role=alert/assertive", () => {
    const success = renderToStaticMarkup(<PixelToast open title="SAVED" variant="success" />);
    expect(success).toContain("var(--success");
    expect(success).toContain('role="status"');
    expect(success).toContain('aria-live="polite"');

    const error = renderToStaticMarkup(<PixelToast open title="FAILED" variant="error" />);
    expect(error).toContain('role="alert"');
    expect(error).toContain('aria-live="assertive"');
    expect(error).toContain("var(--destructive");
  });

  it("inline renders in-flow; standalone stays fixed to the corner", () => {
    const standalone = renderToStaticMarkup(<PixelToast open title="T" />);
    expect(standalone).toContain("position:fixed");
    const inline = renderToStaticMarkup(<PixelToast open title="T" inline />);
    expect(inline).toContain("position:relative");
    expect(inline).not.toContain("position:fixed");
  });
});

describe("Toaster (SSR)", () => {
  it("renders nothing with an empty queue", () => {
    const html = renderToStaticMarkup(
      <ToastProvider>
        <Toaster />
      </ToastProvider>
    );
    expect(html).toBe("");
  });
});

describe("Collapsible (SSR)", () => {
  it("closed: aria-expanded=false, 0fr rows, hidden visibility, wired ids", () => {
    const html = renderToStaticMarkup(<Collapsible trigger="Quest log">3 quests</Collapsible>);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("grid-template-rows:0fr");
    expect(html).toContain("visibility:hidden");
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toContain(`id="${controls}"`);
    expect(html).toContain('role="region"');
  });

  it("defaultOpen: aria-expanded=true and 1fr rows", () => {
    const html = renderToStaticMarkup(
      <Collapsible trigger="Quest log" defaultOpen>
        3 quests
      </Collapsible>
    );
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("grid-template-rows:1fr");
    expect(html).toContain("visibility:visible");
  });

  it("CollapsibleContent is composable standalone", () => {
    const html = renderToStaticMarkup(<CollapsibleContent open={false}>x</CollapsibleContent>);
    expect(html).toContain("grid-template-rows:0fr");
  });
});

describe("Accordion (SSR)", () => {
  const items = [
    { value: "gear", trigger: "Gear", content: "swords" },
    { value: "spells", trigger: "Spells", content: "fireball" },
  ];

  it("renders headings wrapping expanded-state buttons and labelled regions", () => {
    const html = renderToStaticMarkup(<Accordion items={items} defaultValue={["gear"]} />);
    expect(html.match(/<h3/g)).toHaveLength(2);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html.match(/role="region"/g)).toHaveLength(2);
    const headerId = html.match(/id="([^"]+-header-0)"/)?.[1];
    expect(headerId).toBeTruthy();
    expect(html).toContain(`aria-labelledby="${headerId}"`);
  });

  it("honors headingLevel", () => {
    const html = renderToStaticMarkup(<Accordion items={items} headingLevel={4} />);
    expect(html.match(/<h4/g)).toHaveLength(2);
    expect(html).not.toContain("<h3");
  });
});

describe("ContextMenu (SSR)", () => {
  it("renders only the target surface while closed", () => {
    const html = renderToStaticMarkup(
      <ContextMenu items={[{ label: "Inspect", onSelect: () => {} }]}>
        <div>map tile</div>
      </ContextMenu>
    );
    expect(html).toContain("map tile");
    expect(html).not.toContain('role="menu"');
  });
});

describe("Menubar (SSR)", () => {
  it("renders menubar semantics with a single roving tab stop", () => {
    const html = renderToStaticMarkup(
      <Menubar
        menus={[
          { label: "File", items: [{ label: "Save", onSelect: () => {} }] },
          { label: "Party", items: [{ label: "Rest", onSelect: () => {} }] },
        ]}
      />
    );
    expect(html).toContain('role="menubar"');
    expect(html).toContain('aria-label="Menubar"');
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(2);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(1);
    // menus render closed
    expect(html).not.toContain('role="menu"');
  });
});

describe("Breadcrumb (SSR)", () => {
  const items = [
    { label: "Worlds", href: "/worlds" },
    { label: "Doomed Seas", href: "/worlds/doomed-seas" },
    { label: "Act II", href: "/acts/2" },
    { label: "The Blazing Sun" },
  ];

  it("renders a nav landmark with aria-current on the last item", () => {
    const html = renderToStaticMarkup(<Breadcrumb items={items} />);
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain("<ol");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain("The Blazing Sun");
    expect(html.match(/<a /g)).toHaveLength(3);
    // separators between the 4 items
    expect(html.match(/▸/g)).toHaveLength(3);
  });

  it("collapses the middle into an … expander when maxItems is exceeded", () => {
    const html = renderToStaticMarkup(<Breadcrumb items={items} maxItems={3} />);
    expect(html).toContain('aria-label="Show all breadcrumbs"');
    expect(html).toContain("Worlds");
    expect(html).toContain("The Blazing Sun");
    expect(html).not.toContain("Doomed Seas");
  });
});

describe("Pagination (SSR)", () => {
  it("marks the current page and disables prev at the lower bound", () => {
    const html = renderToStaticMarkup(<Pagination page={1} count={5} />);
    expect(html).toContain('aria-label="Pagination"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Previous page"');
    expect(html).toContain('aria-label="Next page"');
    expect(html).toMatch(/aria-label="Previous page"[^>]*disabled/);
  });

  it("elides long ranges with ellipses", () => {
    const html = renderToStaticMarkup(<Pagination page={6} count={12} />);
    expect(html.match(/…/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Go to page 12"');
  });

  it("compact renders PAGE X/Y between prev/next", () => {
    const html = renderToStaticMarkup(<Pagination page={4} count={12} compact />);
    expect(html).toContain("Page 4/12");
    expect(html).not.toContain('aria-label="Go to page 4"');
  });
});

describe("paginationRange (pure)", () => {
  it("returns the full range when it fits", () => {
    expect(paginationRange(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("elides both sides around a middle page", () => {
    expect(paginationRange(6, 12)).toEqual([1, "ellipsis", 5, 6, 7, "ellipsis", 12]);
  });

  it("only elides the far side near a boundary", () => {
    expect(paginationRange(2, 12)).toEqual([1, 2, 3, 4, 5, "ellipsis", 12]);
    expect(paginationRange(11, 12)).toEqual([1, "ellipsis", 8, 9, 10, 11, 12]);
  });

  it("handles empty and single-page counts", () => {
    expect(paginationRange(1, 0)).toEqual([]);
    expect(paginationRange(1, 1)).toEqual([1]);
  });
});

describe("SegmentClock a11y follow-up (SSR)", () => {
  it("every variant carries an aria-label conveying filled/total", () => {
    for (const variant of ["default", "compact", "pie"] as const) {
      const html = renderToStaticMarkup(
        <SegmentClock label="Ritual" filled={4} total={6} variant={variant} />
      );
      expect(html).toContain('aria-label="Ritual: 4 of 6 segments filled"');
      expect(html).toContain('role="img"');
    }
  });

  it("redacted and paused states are conveyed in the label", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="secret" filled={2} total={4} redacted paused variant="compact" />
    );
    expect(html).toContain('aria-label="Hidden clock: progress unknown, paused"');
  });

  it("onClick renders an accessible button control", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Ritual" filled={1} total={6} onClick={() => {}} variant="compact" />
    );
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
  });

  it("pie track color derives from theme vars, not hardcoded black", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Ritual" filled={2} total={6} variant="pie" />
    );
    expect(html).toContain(
      "color-mix(in srgb, var(--error) 30%, var(--surface, var(--background)))"
    );
    expect(html).not.toContain("30%, black");
  });
});
