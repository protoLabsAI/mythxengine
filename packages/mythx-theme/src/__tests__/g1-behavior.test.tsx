// @vitest-environment jsdom
/**
 * Interaction/behavior tests for the G1 static-parity components —
 * clicks, keyboard operation, controlled vs. uncontrolled state. Runs in
 * jsdom (the rest of the suite is node/SSR; the docblock above switches
 * just this file).
 *
 * user-event note: this package typechecks under NodeNext, where the CJS
 * typings put v14's default export behind `.default` (TS2339 on direct
 * property access). The named `userEvent` export is typed identically in
 * both module systems and exists in both runtime builds, so we import
 * that and use the documented v14 `setup()` API per test.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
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
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<Chip onDismiss={onDismiss}>ranger</Chip>);
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("dismisses via keyboard: Enter and Delete on the dismiss button", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<Chip onDismiss={onDismiss}>ranger</Chip>);
    const button = screen.getByRole("button", { name: "Remove" });
    button.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{Delete}");
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("does not dismiss when disabled", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <Chip onDismiss={onDismiss} disabled>
        ranger
      </Chip>
    );
    const button = screen.getByRole("button", { name: "Remove" });
    expect(button).toHaveProperty("disabled", true);
    await user.click(button).catch(() => undefined);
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
    const user = userEvent.setup();
    render(<Switch label="Scanlines" />);
    const control = screen.getByRole("switch");
    expect(control.getAttribute("aria-checked")).toBe("false");
    await user.click(control);
    expect(control.getAttribute("aria-checked")).toBe("true");
    control.focus();
    await user.keyboard(" ");
    expect(control.getAttribute("aria-checked")).toBe("false");
  });

  it("stays controlled: emits the next value but renders the prop", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole("switch");
    await user.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    // still false — parent didn't re-render with a new prop
    expect(control.getAttribute("aria-checked")).toBe("false");
  });

  it("does nothing when disabled", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch disabled onCheckedChange={onCheckedChange} />);
    await user.click(screen.getByRole("switch")).catch(() => undefined);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});

describe("Alert behavior", () => {
  it("fires onDismiss from the dismiss button", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <Alert variant="error" onDismiss={onDismiss}>
        The ritual failed.
      </Alert>
    );
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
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
    const user = userEvent.setup();
    render(<RadioGroup aria-label="Position" options={RADIO_OPTIONS} />);
    await user.click(screen.getByRole("radio", { name: "Risky" }));
    expect(screen.getByRole("radio", { name: "Risky" }).getAttribute("aria-checked")).toBe("true");
  });

  it("arrow keys move focus AND selection, wrapping at the edges", async () => {
    const user = userEvent.setup();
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
    await user.keyboard("{ArrowDown}");
    const desperate = screen.getByRole("radio", { name: "Desperate" });
    expect(desperate.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(desperate);
    expect(onValueChange).toHaveBeenLastCalledWith("desperate");
    // wraps from last to first
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Controlled" }).getAttribute("aria-checked")).toBe(
      "true"
    );
  });

  it("Home and End jump to the first and last enabled options", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <RadioGroup
        aria-label="Position"
        options={RADIO_OPTIONS}
        defaultValue="risky"
        onValueChange={onValueChange}
      />
    );
    screen.getByRole("radio", { name: "Risky" }).focus();
    await user.keyboard("{End}");
    const desperate = screen.getByRole("radio", { name: "Desperate" });
    expect(document.activeElement).toBe(desperate);
    expect(desperate.getAttribute("aria-checked")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("desperate");
    await user.keyboard("{Home}");
    const controlled = screen.getByRole("radio", { name: "Controlled" });
    expect(document.activeElement).toBe(controlled);
    expect(controlled.getAttribute("aria-checked")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("controlled");
  });

  it("Home and End skip disabled edge options", async () => {
    const user = userEvent.setup();
    render(
      <RadioGroup
        aria-label="Position"
        options={[
          { value: "a", label: "A", disabled: true },
          { value: "b", label: "B" },
          { value: "c", label: "C" },
          { value: "d", label: "D", disabled: true },
        ]}
        defaultValue="c"
      />
    );
    screen.getByRole("radio", { name: "C" }).focus();
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "B" }));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "C" }));
  });

  it("skips disabled options when roving", async () => {
    const user = userEvent.setup();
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
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "C" }).getAttribute("aria-checked")).toBe("true");
  });

  it("respects controlled value", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <RadioGroup
        aria-label="Position"
        options={RADIO_OPTIONS}
        value="controlled"
        onValueChange={onValueChange}
      />
    );
    await user.click(screen.getByRole("radio", { name: "Risky" }));
    expect(onValueChange).toHaveBeenCalledWith("risky");
    expect(screen.getByRole("radio", { name: "Controlled" }).getAttribute("aria-checked")).toBe(
      "true"
    );
  });
});

describe("Toggle behavior", () => {
  it("toggles uncontrolled aria-pressed", async () => {
    const user = userEvent.setup();
    render(<Toggle>Grid</Toggle>);
    const button = screen.getByRole("button", { name: "Grid" });
    await user.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    await user.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("emits but does not flip when controlled", async () => {
    const user = userEvent.setup();
    const onPressedChange = vi.fn();
    render(
      <Toggle pressed={false} onPressedChange={onPressedChange}>
        Grid
      </Toggle>
    );
    const button = screen.getByRole("button", { name: "Grid" });
    await user.click(button);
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
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<ToggleGroup aria-label="View" items={GROUP_ITEMS} onValueChange={onValueChange} />);
    const map = screen.getByRole("button", { name: "Map" });
    const log = screen.getByRole("button", { name: "Log" });
    await user.click(map);
    expect(map.getAttribute("aria-pressed")).toBe("true");
    expect(onValueChange).toHaveBeenLastCalledWith("map");
    await user.click(log);
    expect(map.getAttribute("aria-pressed")).toBe("false");
    expect(log.getAttribute("aria-pressed")).toBe("true");
    await user.click(log);
    expect(log.getAttribute("aria-pressed")).toBe("false");
    expect(onValueChange).toHaveBeenLastCalledWith(null);
  });

  it("multiple mode toggles independently", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <ToggleGroup
        aria-label="Layers"
        type="multiple"
        items={GROUP_ITEMS}
        onValueChange={onValueChange}
      />
    );
    await user.click(screen.getByRole("button", { name: "Map" }));
    await user.click(screen.getByRole("button", { name: "Party" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["map", "party"]);
    await user.click(screen.getByRole("button", { name: "Map" }));
    expect(onValueChange).toHaveBeenLastCalledWith(["party"]);
  });

  it("arrow keys rove focus without changing selection", async () => {
    const user = userEvent.setup();
    render(<ToggleGroup aria-label="View" items={GROUP_ITEMS} defaultValue="map" />);
    const map = screen.getByRole("button", { name: "Map" });
    map.focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Log" }));
    expect(map.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Log" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("Home and End rove focus to the first and last items without selecting", async () => {
    const user = userEvent.setup();
    render(<ToggleGroup aria-label="View" items={GROUP_ITEMS} defaultValue="map" />);
    const map = screen.getByRole("button", { name: "Map" });
    const party = screen.getByRole("button", { name: "Party" });
    map.focus();
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(party);
    // focus roves, selection stays put
    expect(map.getAttribute("aria-pressed")).toBe("true");
    expect(party.getAttribute("aria-pressed")).toBe("false");
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(map);
    expect(map.getAttribute("aria-pressed")).toBe("true");
  });

  it("Home and End skip disabled edge items", async () => {
    const user = userEvent.setup();
    render(
      <ToggleGroup
        aria-label="View"
        items={[
          { value: "a", label: "A", disabled: true },
          { value: "b", label: "B" },
          { value: "c", label: "C" },
          { value: "d", label: "D", disabled: true },
        ]}
      />
    );
    screen.getByRole("button", { name: "B" }).focus();
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "C" }));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "B" }));
  });
});
