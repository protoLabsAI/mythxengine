// @vitest-environment jsdom
/**
 * Interaction/behavior tests for the G1 static-parity components —
 * clicks, keyboard operation, controlled vs. uncontrolled state. Runs in
 * jsdom (the rest of the suite is node/SSR; the docblock above switches
 * just this file).
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { Chip } from "../components/Chip.js";
import { Avatar } from "../components/Avatar.js";
import { Switch } from "../components/Switch.js";
import { Alert } from "../components/Alert.js";
import { RadioGroup } from "../components/RadioGroup.js";
import { Toggle } from "../components/Toggle.js";
import { ToggleGroup } from "../components/ToggleGroup.js";

afterEach(cleanup);

describe("Chip behavior", () => {
  it("dismisses on click", async () => {
    const onDismiss = vi.fn();
    render(<Chip onDismiss={onDismiss}>ranger</Chip>);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("dismisses via keyboard: Enter and Delete on the dismiss button", async () => {
    const onDismiss = vi.fn();
    render(<Chip onDismiss={onDismiss}>ranger</Chip>);
    const button = screen.getByRole("button", { name: "Remove" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Delete}");
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("does not dismiss when disabled", async () => {
    const onDismiss = vi.fn();
    render(
      <Chip onDismiss={onDismiss} disabled>
        ranger
      </Chip>
    );
    const button = screen.getByRole("button", { name: "Remove" });
    expect(button).toHaveProperty("disabled", true);
    await userEvent.click(button).catch(() => undefined);
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("Avatar behavior", () => {
  it("falls back to initials when the image fails to load", () => {
    render(<Avatar name="Kestrel Vane" src="/broken.png" />);
    const img = screen.getByRole("img", { name: "Kestrel Vane" }).querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(screen.getByRole("img", { name: "Kestrel Vane" }).textContent).toBe("KV");
  });
});

describe("Switch behavior", () => {
  it("toggles uncontrolled state on click and keyboard", async () => {
    render(<Switch label="Scanlines" />);
    const control = screen.getByRole("switch");
    expect(control.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(control);
    expect(control.getAttribute("aria-checked")).toBe("true");
    control.focus();
    await userEvent.keyboard(" ");
    expect(control.getAttribute("aria-checked")).toBe("false");
  });

  it("stays controlled: emits the next value but renders the prop", async () => {
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole("switch");
    await userEvent.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    // still false — parent didn't re-render with a new prop
    expect(control.getAttribute("aria-checked")).toBe("false");
  });

  it("does nothing when disabled", async () => {
    const onCheckedChange = vi.fn();
    render(<Switch disabled onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByRole("switch")).catch(() => undefined);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});

describe("Alert behavior", () => {
  it("fires onDismiss from the dismiss button", async () => {
    const onDismiss = vi.fn();
    render(
      <Alert variant="error" onDismiss={onDismiss}>
        The ritual failed.
      </Alert>
    );
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

const RADIO_OPTIONS = [
  { value: "controlled", label: "Controlled" },
  { value: "risky", label: "Risky" },
  { value: "desperate", label: "Desperate" },
];

describe("RadioGroup behavior", () => {
  it("selects on click (uncontrolled)", async () => {
    render(<RadioGroup aria-label="Position" options={RADIO_OPTIONS} />);
    await userEvent.click(screen.getByRole("radio", { name: "Risky" }));
    expect(screen.getByRole("radio", { name: "Risky" }).getAttribute("aria-checked")).toBe("true");
  });

  it("arrow keys move focus AND selection, wrapping at the edges", async () => {
    const onValueChange = vi.fn();
    render(
      <RadioGroup
        aria-label="Position"
        options={RADIO_OPTIONS}
        defaultValue="risky"
        onValueChange={onValueChange}
      />
    );
    const risky = screen.getByRole("radio", { name: "Risky" });
    risky.focus();
    await userEvent.keyboard("{ArrowDown}");
    const desperate = screen.getByRole("radio", { name: "Desperate" });
    expect(desperate.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(desperate);
    expect(onValueChange).toHaveBeenLastCalledWith("desperate");
    // wraps from last to first
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Controlled" }).getAttribute("aria-checked")).toBe(
      "true"
    );
  });

  it("skips disabled options when roving", async () => {
    render(
      <RadioGroup
        aria-label="Position"
        options={[
          { value: "a", label: "A" },
          { value: "b", label: "B", disabled: true },
          { value: "c", label: "C" },
        ]}
        defaultValue="a"
      />
    );
    screen.getByRole("radio", { name: "A" }).focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "C" }).getAttribute("aria-checked")).toBe("true");
  });

  it("respects controlled value", async () => {
    const onValueChange = vi.fn();
    render(
      <RadioGroup
        aria-label="Position"
        options={RADIO_OPTIONS}
        value="controlled"
        onValueChange={onValueChange}
      />
    );
    await userEvent.click(screen.getByRole("radio", { name: "Risky" }));
    expect(onValueChange).toHaveBeenCalledWith("risky");
    expect(screen.getByRole("radio", { name: "Controlled" }).getAttribute("aria-checked")).toBe(
      "true"
    );
  });
});

describe("Toggle behavior", () => {
  it("toggles uncontrolled aria-pressed", async () => {
    render(<Toggle>Grid</Toggle>);
    const button = screen.getByRole("button", { name: "Grid" });
    await userEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("emits but does not flip when controlled", async () => {
    const onPressedChange = vi.fn();
    render(
      <Toggle pressed={false} onPressedChange={onPressedChange}>
        Grid
      </Toggle>
    );
    const button = screen.getByRole("button", { name: "Grid" });
    await userEvent.click(button);
    expect(onPressedChange).toHaveBeenCalledWith(true);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });
});

const GROUP_ITEMS = [
  { value: "map", label: "Map" },
  { value: "log", label: "Log" },
  { value: "party", label: "Party" },
];

describe("ToggleGroup behavior", () => {
  it("single mode switches selection and deselects on second click", async () => {
    const onValueChange = vi.fn();
    render(<ToggleGroup aria-label="View" items={GROUP_ITEMS} onValueChange={onValueChange} />);
    const map = screen.getByRole("button", { name: "Map" });
    const log = screen.getByRole("button", { name: "Log" });
    await userEvent.click(map);
    expect(map.getAttribute("aria-pressed")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("map");
    await userEvent.click(log);
    expect(map.getAttribute("aria-pressed")).toBe("false");
    expect(log.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(log);
    expect(log.getAttribute("aria-pressed")).toBe("false");
    expect(onValueChange).toHaveBeenLastCalledWith(null);
  });

  it("multiple mode toggles independently", async () => {
    const onValueChange = vi.fn();
    render(
      <ToggleGroup
        aria-label="Layers"
        type="multiple"
        items={GROUP_ITEMS}
        onValueChange={onValueChange}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: "Map" }));
    await userEvent.click(screen.getByRole("button", { name: "Party" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["map", "party"]);
    await userEvent.click(screen.getByRole("button", { name: "Map" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["party"]);
  });

  it("arrow keys rove focus without changing selection", async () => {
    render(<ToggleGroup aria-label="View" items={GROUP_ITEMS} defaultValue="map" />);
    const map = screen.getByRole("button", { name: "Map" });
    map.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Log" }));
    expect(map.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Log" }).getAttribute("aria-pressed")).toBe("false");
  });
});
