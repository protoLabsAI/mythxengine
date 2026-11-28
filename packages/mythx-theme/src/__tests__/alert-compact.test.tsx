// @vitest-environment jsdom
/**
 * Alert `density="compact"` (#863 prototypes B, C, D): the one-line inline
 * failure inside a panel. Tighter padding, a 16px icon, body text at
 * `--typo-label` in `--foreground-primary` (border and icon keep the variant
 * colour), no title. Without `density` the markup is unchanged.
 */

import { describe, it, expect, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, render, screen } from "@testing-library/react";
import { Alert, type AlertVariant } from "../components/index.js";

afterEach(cleanup);

const VARIANTS: AlertVariant[] = ["info", "success", "warning", "error"];

function iconBox(root: HTMLElement): HTMLElement {
  const icon = root.querySelector<HTMLElement>(".pixel-icon");
  expect(icon).not.toBeNull();
  return icon!;
}

describe("Alert compact density", () => {
  it("error compact renders role=alert, a 16px icon, and label-size primary body text", () => {
    render(
      <Alert variant="error" density="compact">
        x
      </Alert>
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("px-2");
    expect(alert.className).toContain("py-1");
    expect(alert.className).toContain("gap-2");
    expect(alert.className).not.toContain("p-3");
    expect(alert.className).not.toContain("gap-3");
    // Border and icon keep the variant colour.
    expect(alert.className).toContain("border-[color-mix(in_srgb,var(--error)_50%,transparent)]");
    expect(alert.className).toContain("text-[var(--error)]");

    const icon = iconBox(alert);
    expect(icon.style.width).toBe("16px");
    expect(icon.style.height).toBe("16px");

    const body = screen.getByText("x");
    expect(body.className).toContain("text-[length:var(--typo-label)]");
    expect(body.className).toContain("text-[var(--foreground-primary)]");
    expect(body.className).not.toContain("--foreground-secondary");
    expect(body.className).not.toContain("--typo-body");
  });

  it.each(VARIANTS)("%s compact keeps today's role", (variant) => {
    render(
      <Alert variant={variant} density="compact">
        x
      </Alert>
    );
    const role = variant === "error" || variant === "warning" ? "alert" : "status";
    expect(screen.getByRole(role)).toBeTruthy();
  });

  it("ignores title in compact", () => {
    const { container } = render(
      <Alert variant="error" density="compact" title="Ritual failed">
        That choice didn't reach the table.
      </Alert>
    );
    expect(screen.queryByText("Ritual failed")).toBeNull();
    expect(container.textContent).toBe("That choice didn't reach the table.");
    expect(screen.getByText("That choice didn't reach the table.").className).not.toContain("mt-1");
  });

  it("honours icon={null} in compact", () => {
    const { container } = render(
      <Alert variant="error" density="compact" icon={null}>
        x
      </Alert>
    );
    expect(container.querySelector(".pixel-icon")).toBeNull();
  });
});

describe("Alert default density", () => {
  it.each(VARIANTS)("%s without density renders the same markup as density=default", (variant) => {
    const implicit = renderToStaticMarkup(
      <Alert variant={variant} title="T" onDismiss={() => {}}>
        body
      </Alert>
    );
    const explicit = renderToStaticMarkup(
      <Alert variant={variant} title="T" density="default" onDismiss={() => {}}>
        body
      </Alert>
    );
    expect(implicit).toBe(explicit);
  });

  it("keeps today's padding, 24px icon, title and body classes", () => {
    render(
      <Alert variant="error" title="Ritual failed">
        The circle is broken.
      </Alert>
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toBe(
      "flex items-start gap-3 rounded-none border-pixel p-3 " +
        "border-[color-mix(in_srgb,var(--error)_50%,transparent)] " +
        "bg-[color-mix(in_srgb,var(--error)_10%,transparent)] text-[var(--error)]"
    );
    const icon = iconBox(alert);
    expect(icon.style.width).toBe("24px");
    expect(icon.parentElement!.className).toBe("mt-0.5 flex-shrink-0");
    expect(screen.getByText("Ritual failed").className).toBe(
      "font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider"
    );
    expect(screen.getByText("The circle is broken.").className).toBe(
      "text-[length:var(--typo-body,14px)] text-[var(--foreground-secondary)] mt-1"
    );
  });
});
