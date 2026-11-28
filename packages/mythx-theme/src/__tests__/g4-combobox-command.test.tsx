// @vitest-environment jsdom
/**
 * Behavior tests for the G4 batch — `Combobox` + `Command`/`CommandDialog`
 * on the shared listbox core (active-descendant navigation, typeahead
 * filtering, Escape layering).
 *
 * user-event note: named `userEvent` export + per-test `setup()`, per the
 * NodeNext typing note in g1-behavior.test.tsx.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import * as React from "react";
import { Combobox, type ComboboxOption } from "../components/Combobox.js";
import { Command, CommandDialog, type CommandItem } from "../components/Command.js";
import { Dialog } from "../components/Dialog.js";
import { AlertDialog } from "../components/AlertDialog.js";
import { Popover } from "../components/Popover.js";

afterEach(cleanup);

const WEAPONS: ComboboxOption[] = [
  { value: "sword", label: "Rust Sword", group: "Melee" },
  { value: "axe", label: "Boarding Axe", group: "Melee", disabled: true },
  { value: "bow", label: "Short Bow", group: "Ranged" },
  { value: "dredge", label: "Dredge Hook", group: "Ranged" },
];

const combobox = () => screen.getByRole("combobox") as HTMLInputElement;
const activeDescendant = () => combobox().getAttribute("aria-activedescendant");
const optionIdOf = (name: string | RegExp) => screen.getByRole("option", { name }).id;

/* ─────────────────────────── Combobox ─────────────────────────── */

describe("Combobox — popup + ARIA wiring", () => {
  it("renders collapsed: no listbox, aria-expanded=false", () => {
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    expect(combobox().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("opens on click with aria-expanded/controls wired to the listbox", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    await user.click(combobox());
    const listbox = screen.getByRole("listbox");
    expect(combobox().getAttribute("aria-expanded")).toBe("true");
    expect(combobox().getAttribute("aria-controls")).toBe(listbox.id);
    expect(screen.getAllByRole("option")).toHaveLength(4);
  });

  it("group headers are rendered but are not options and are not focusable", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    await user.click(combobox());
    const header = screen.getByText("Melee");
    expect(header.getAttribute("role")).toBe("presentation");
    expect(header.getAttribute("tabindex")).toBeNull();
    expect(header.closest('[role="option"]')).toBeNull();
    // Headers live inside labelled role="group" containers.
    const group = header.closest('[role="group"]') as HTMLElement;
    expect(group.getAttribute("aria-labelledby")).toBe(header.id);
    // Options are not tab stops either — the input is the only stop.
    for (const option of screen.getAllByRole("option")) {
      expect(option.getAttribute("tabindex")).toBeNull();
    }
  });
});

describe("Combobox — keyboard navigation", () => {
  it("ArrowDown opens on the first enabled option; navigation skips disabled options", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    combobox().focus();
    await user.keyboard("{ArrowDown}");
    expect(activeDescendant()).toBe(optionIdOf("Rust Sword"));

    // Boarding Axe (disabled) is rendered but skipped.
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: "Boarding Axe" })).toBeTruthy();
    expect(activeDescendant()).toBe(optionIdOf("Short Bow"));
  });

  it("wraps at both ends", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    combobox().focus();
    await user.keyboard("{ArrowDown}"); // open → Rust Sword
    await user.keyboard("{ArrowUp}"); // wrap ↑ from first → last enabled
    expect(activeDescendant()).toBe(optionIdOf("Dredge Hook"));
    await user.keyboard("{ArrowDown}"); // wrap ↓ from last → first enabled
    expect(activeDescendant()).toBe(optionIdOf("Rust Sword"));
  });

  it("ArrowUp from closed opens on the LAST enabled option (APG)", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    combobox().focus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(activeDescendant()).toBe(optionIdOf("Dredge Hook"));
  });

  it("Home/End stay text-editing keys — caret moves, list cursor does not", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    await user.click(combobox());
    await user.keyboard("bo");
    await user.keyboard("{ArrowDown}{ArrowDown}"); // Short Bow → wrap? (bo → Short Bow only enabled match)
    const before = activeDescendant();
    await user.keyboard("{Home}");
    expect(combobox().selectionStart).toBe(0);
    expect(activeDescendant()).toBe(before); // list cursor untouched
    await user.keyboard("{End}");
    expect(combobox().selectionStart).toBe(2);
  });

  it("Enter selects the active option, closes the popup, and fills the input", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />);
    combobox().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(onValueChange).toHaveBeenCalledWith("bow");
    expect(combobox().value).toBe("Short Bow");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(combobox().getAttribute("aria-expanded")).toBe("false");
  });

  it("clicking an option selects it and marks it aria-selected on reopen", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} defaultValue="sword" />);
    await user.click(combobox());
    await user.click(screen.getByRole("option", { name: /Dredge Hook/ }));
    expect(combobox().value).toBe("Dredge Hook");
    expect(screen.queryByRole("listbox")).toBeNull();

    await user.click(combobox());
    // A filled combobox reopens un-filtered, cursor on the selection.
    expect(screen.getAllByRole("option")).toHaveLength(4);
    const dredge = screen.getByRole("option", { name: /Dredge Hook/ });
    expect(dredge.getAttribute("aria-selected")).toBe("true");
    expect(activeDescendant()).toBe(dredge.id);
  });

  it("disabled options cannot be selected by click", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />);
    await user.click(combobox());
    await user.click(screen.getByRole("option", { name: "Boarding Axe" }));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole("listbox")).toBeTruthy(); // still open
  });
});

describe("Combobox — typeahead filtering", () => {
  it("typing filters (case-insensitive substring) and opens the popup", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    await user.click(combobox());
    await user.keyboard("dredge");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Dredge Hook/ })).toBeTruthy();
  });

  it("keeps the active option while it survives the filter, resets to first enabled when it is filtered out", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    combobox().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}"); // Short Bow
    expect(activeDescendant()).toBe(optionIdOf("Short Bow"));

    // "o" matches Short Bow (and others) — cursor stays put.
    await user.keyboard("o");
    expect(activeDescendant()).toBe(optionIdOf("Short Bow"));

    // Backspace to "" then type "d": Short Bow is filtered out (no "d"),
    // so the cursor snaps to the first ENABLED match — Rust Sword
    // ("Swor-d"; Boarding Axe also matches but is disabled and skipped).
    await user.keyboard("{Backspace}d");
    expect(screen.queryByRole("option", { name: "Short Bow" })).toBeNull();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(activeDescendant()).toBe(optionIdOf("Rust Sword"));
  });

  it("supports a custom filter", async () => {
    const user = userEvent.setup();
    render(
      <Combobox
        aria-label="Weapon"
        options={WEAPONS}
        filter={(option, query) => option.value.startsWith(query)}
      />
    );
    await user.click(combobox());
    await user.keyboard("sw");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Rust Sword/ })).toBeTruthy();
  });

  it("shows the default pixel empty state when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    await user.click(combobox());
    await user.keyboard("zzz");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("NO SIGNAL")).toBeTruthy();
  });

  it("supports a custom empty-state slot", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} emptyState={<em>the void</em>} />);
    await user.click(combobox());
    await user.keyboard("zzz");
    expect(screen.getByText("the void")).toBeTruthy();
    expect(screen.queryByText("NO SIGNAL")).toBeNull();
  });

  it("shows a spinner (and no options) while loading", async () => {
    const user = userEvent.setup();
    render(<Combobox aria-label="Weapon" options={WEAPONS} loading />);
    await user.click(combobox());
    expect(screen.getByRole("status", { name: "Loading options" })).toBeTruthy();
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.queryByText("NO SIGNAL")).toBeNull();
  });
});

describe("Combobox — Escape closes, then clears (APG)", () => {
  it("Escape #1 closes the popup keeping the text; Escape #2 clears text and value", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />);
    combobox().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}"); // select Short Bow
    expect(combobox().value).toBe("Short Bow");

    await user.click(combobox()); // reopen
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(combobox().value).toBe("Short Bow"); // close only

    await user.keyboard("{Escape}");
    expect(combobox().value).toBe(""); // clear
    expect(onValueChange).toHaveBeenLastCalledWith("");
  });
});

describe("Combobox — Tab-out and focus departure", () => {
  it("Tab out of the input closes the popup and moves focus on", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Combobox aria-label="Weapon" options={WEAPONS} />
        <button>after</button>
      </>
    );
    await user.click(combobox());
    expect(screen.getByRole("listbox")).toBeTruthy();

    await user.tab();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "after" }));
  });
});

describe("Combobox — controlled and uncontrolled value", () => {
  function ControlledHarness({ onValueChange }: { onValueChange: (v: string) => void }) {
    const [value, setValue] = React.useState("bow");
    return (
      <Combobox
        aria-label="Weapon"
        options={WEAPONS}
        value={value}
        onValueChange={(v) => {
          onValueChange(v);
          setValue(v);
        }}
      />
    );
  }

  it("controlled: reflects the initial value, reports selections, and follows parent updates", async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<ControlledHarness onValueChange={spy} />);
    expect(combobox().value).toBe("Short Bow");

    await user.click(combobox());
    await user.click(screen.getByRole("option", { name: /Rust Sword/ }));
    expect(spy).toHaveBeenCalledWith("sword");
    expect(combobox().value).toBe("Rust Sword");
  });

  it("controlled: an external value change resyncs the input text", () => {
    const { rerender } = render(<Combobox aria-label="Weapon" options={WEAPONS} value="sword" />);
    expect(combobox().value).toBe("Rust Sword");
    rerender(<Combobox aria-label="Weapon" options={WEAPONS} value="dredge" />);
    expect(combobox().value).toBe("Dredge Hook");
  });

  it("uncontrolled: defaultValue pre-fills the input", () => {
    render(<Combobox aria-label="Weapon" options={WEAPONS} defaultValue="dredge" />);
    expect(combobox().value).toBe("Dredge Hook");
  });
});

/* ─────────────────── Escape layering in a Dialog ────────────────── */

function HostDialog({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  return (
    <Dialog open={open} onClose={() => setOpen(false)} aria-label="Host dialog">
      {children}
    </Dialog>
  );
}

const hostDialog = () => screen.queryByRole("dialog", { name: "Host dialog" });

describe("Combobox in a Dialog — Escape layering (G2 convention)", () => {
  it("walks the full ladder: popup → text → dialog, one layer per Escape", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog>
        <Combobox aria-label="Weapon" options={WEAPONS} />
      </HostDialog>
    );
    await user.click(combobox());
    await user.keyboard("dr");
    expect(screen.getByRole("listbox")).toBeTruthy();

    await user.keyboard("{Escape}"); // #1 → popup only
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(combobox().value).toBe("dr");
    expect(hostDialog()).toBeTruthy();

    await user.keyboard("{Escape}"); // #2 → clears text only
    expect(combobox().value).toBe("");
    expect(hostDialog()).toBeTruthy();

    await user.keyboard("{Escape}"); // #3 → nothing left to consume → dialog
    expect(hostDialog()).toBeNull();
  });
});

/* ───────────────────────────── Command ──────────────────────────── */

const makeItems = (spies?: Record<string, () => void>): CommandItem[] => [
  { label: "Roll dice", onSelect: spies?.roll ?? (() => {}), group: "Play", shortcut: "R" },
  { label: "Open map", onSelect: spies?.map ?? (() => {}), group: "Play" },
  { label: "Take rest", onSelect: spies?.rest ?? (() => {}), group: "Play", disabled: true },
  { label: "Delete session", onSelect: spies?.nuke ?? (() => {}), group: "Danger" },
];

describe("Command — inline palette", () => {
  it("renders the listbox expanded with the cursor on the first enabled item", () => {
    render(<Command aria-label="Actions" items={makeItems()} />);
    expect(combobox().getAttribute("aria-expanded")).toBe("true");
    expect(combobox().getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(activeDescendant()).toBe(optionIdOf(/Roll dice/));
  });

  it("ArrowDown/Up navigate with wrap and skip disabled items; Enter runs onSelect", async () => {
    const user = userEvent.setup();
    const roll = vi.fn();
    const nuke = vi.fn();
    render(<Command aria-label="Actions" items={makeItems({ roll, nuke })} />);
    combobox().focus();

    await user.keyboard("{ArrowDown}"); // Open map
    await user.keyboard("{ArrowDown}"); // skips Take rest → Delete session
    expect(activeDescendant()).toBe(optionIdOf("Delete session"));
    await user.keyboard("{ArrowDown}"); // wrap → Roll dice
    expect(activeDescendant()).toBe(optionIdOf(/Roll dice/));
    await user.keyboard("{ArrowUp}"); // wrap ← back to Delete session
    expect(activeDescendant()).toBe(optionIdOf("Delete session"));

    await user.keyboard("{Enter}");
    expect(nuke).toHaveBeenCalledOnce();
    expect(roll).not.toHaveBeenCalled();
  });

  it("filters on typing, highlights the matched substring, and shows shortcuts as Kbd", async () => {
    const user = userEvent.setup();
    const { container } = render(<Command aria-label="Actions" items={makeItems()} />);
    expect(container.querySelector("kbd")?.textContent).toBe("R");

    combobox().focus();
    await user.keyboard("roll");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    const mark = container.querySelector("mark");
    expect(mark?.textContent).toBe("Roll");
  });

  it("group headers render for grouped items and are not options", () => {
    render(<Command aria-label="Actions" items={makeItems()} />);
    const header = screen.getByText("Danger");
    expect(header.getAttribute("role")).toBe("presentation");
    expect(header.closest('[role="option"]')).toBeNull();
    expect(screen.getAllByRole("option")).toHaveLength(4);
  });

  it("shows the empty state when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Command aria-label="Actions" items={makeItems()} />);
    combobox().focus();
    await user.keyboard("zzz");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("NO SIGNAL")).toBeTruthy();
  });

  it("never traps Tab — focus moves on and nothing crashes", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Command aria-label="Actions" items={makeItems()} />
        <button>after</button>
      </>
    );
    combobox().focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "after" }));
  });

  it("supports a controlled query", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [query, setQuery] = React.useState("map");
      return (
        <Command aria-label="Actions" items={makeItems()} query={query} onQueryChange={setQuery} />
      );
    }
    render(<Harness />);
    expect(screen.getAllByRole("option")).toHaveLength(1);
    combobox().focus();
    await user.keyboard("{Backspace}{Backspace}{Backspace}");
    expect(screen.getAllByRole("option")).toHaveLength(4);
  });
});

/* ─────── CommandDialog — the G2 menu-in-dialog Escape bug class ─────── */

function CommandDialogHarness({ items }: { items: CommandItem[] }) {
  const [open, setOpen] = React.useState(true);
  return <CommandDialog open={open} onClose={() => setOpen(false)} items={items} />;
}

const palette = () => screen.queryByRole("dialog", { name: "Command palette" });

describe("CommandDialog — Escape layering regression", () => {
  it("while filtering, Escape #1 clears ONLY the query; Escape #2 closes the dialog", async () => {
    const user = userEvent.setup();
    render(<CommandDialogHarness items={makeItems()} />);
    expect(palette()).toBeTruthy();
    expect(document.activeElement).toBe(combobox()); // autofocused

    await user.keyboard("roll");
    expect(screen.getAllByRole("option")).toHaveLength(1);

    await user.keyboard("{Escape}"); // #1 → palette state only
    expect(combobox().value).toBe("");
    expect(screen.getAllByRole("option")).toHaveLength(4); // filter unwound
    expect(palette()).toBeTruthy(); // dialog survived

    await user.keyboard("{Escape}"); // #2 → dialog
    expect(palette()).toBeNull();
  });

  it("with no filter active, a single Escape closes the dialog", async () => {
    const user = userEvent.setup();
    render(<CommandDialogHarness items={makeItems()} />);
    await user.keyboard("{Escape}");
    expect(palette()).toBeNull();
  });

  it("choosing an item runs its onSelect and closes the dialog (closeOnSelect)", async () => {
    const user = userEvent.setup();
    const map = vi.fn();
    render(<CommandDialogHarness items={makeItems({ map })} />);
    await user.keyboard("{ArrowDown}{Enter}"); // Roll dice → Open map
    expect(map).toHaveBeenCalledOnce();
    expect(palette()).toBeNull();
  });
});

/* ────────────── Review-fix regressions (PR #612 findings) ────────────── */

describe("Combobox — late-arriving options (async loading)", () => {
  it("controlled: options arriving after `value` resync the input label", () => {
    const { rerender } = render(<Combobox aria-label="Weapon" options={[]} value="bow" />);
    expect(combobox().value).toBe(""); // nothing to resolve the label yet
    rerender(<Combobox aria-label="Weapon" options={WEAPONS} value="bow" />);
    expect(combobox().value).toBe("Short Bow");
  });

  it("uncontrolled: options arriving after `defaultValue` resync the input label", () => {
    const { rerender } = render(<Combobox aria-label="Weapon" options={[]} defaultValue="bow" />);
    expect(combobox().value).toBe("");
    rerender(<Combobox aria-label="Weapon" options={WEAPONS} defaultValue="bow" />);
    expect(combobox().value).toBe("Short Bow");
  });

  it("typing mid-fetch is not clobbered when options arrive", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Combobox aria-label="Weapon" options={[]} value="bow" />);
    await user.click(combobox());
    await user.keyboard("dr"); // in-flight draft while the fetch runs
    rerender(<Combobox aria-label="Weapon" options={WEAPONS} value="bow" />);
    expect(combobox().value).toBe("dr"); // draft preserved
    // …and the arrived options are filtered by the preserved draft.
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Dredge Hook/ })).toBeTruthy();
  });

  it("an options-driven label change resyncs while mirroring, but never mid-edit", async () => {
    const user = userEvent.setup();
    const relabeled = WEAPONS.map((w) =>
      w.value === "bow" ? { ...w, label: "Short Bow MkII" } : w
    );

    // Not editing (input mirrors the selection) → the new label flows in.
    const mirroring = render(<Combobox aria-label="Weapon" options={WEAPONS} value="bow" />);
    expect(combobox().value).toBe("Short Bow");
    mirroring.rerender(<Combobox aria-label="Weapon" options={relabeled} value="bow" />);
    expect(combobox().value).toBe("Short Bow MkII");
    mirroring.unmount();

    // Mid-edit → the user's draft wins over the label change.
    const editing = render(<Combobox aria-label="Weapon" options={WEAPONS} value="bow" />);
    await user.clear(combobox());
    await user.keyboard("dr");
    editing.rerender(<Combobox aria-label="Weapon" options={relabeled} value="bow" />);
    expect(combobox().value).toBe("dr");
  });
});

describe("IME composition — keys during composition are ignored", () => {
  it("Combobox: composing ArrowDown/Enter neither open, move the cursor, nor select", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />);
    combobox().focus();

    // Closed: a composing ArrowDown must not open the popup.
    fireEvent.keyDown(combobox(), { key: "ArrowDown", isComposing: true });
    expect(screen.queryByRole("listbox")).toBeNull();

    await user.click(combobox()); // open for real
    const before = activeDescendant();
    fireEvent.keyDown(combobox(), { key: "ArrowDown", isComposing: true });
    expect(activeDescendant()).toBe(before); // cursor unmoved

    fireEvent.keyDown(combobox(), { key: "Enter", isComposing: true });
    expect(onValueChange).not.toHaveBeenCalled(); // no selection
    expect(screen.getByRole("listbox")).toBeTruthy(); // still open
  });

  it("Combobox: keyCode 229 (WebKit post-composition edge) is ignored too", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />);
    await user.click(combobox());
    fireEvent.keyDown(combobox(), { key: "Enter", keyCode: 229 });
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("Command: composing ArrowDown/Enter neither move the cursor nor run onSelect", () => {
    const roll = vi.fn();
    render(<Command aria-label="Actions" items={makeItems({ roll })} />);
    const before = activeDescendant();
    fireEvent.keyDown(combobox(), { key: "ArrowDown", isComposing: true });
    expect(activeDescendant()).toBe(before);
    fireEvent.keyDown(combobox(), { key: "Enter", isComposing: true });
    expect(roll).not.toHaveBeenCalled();
  });

  it("Command: keyCode 229 is ignored too", () => {
    const roll = vi.fn();
    render(<Command aria-label="Actions" items={makeItems({ roll })} />);
    fireEvent.keyDown(combobox(), { key: "Enter", keyCode: 229 });
    expect(roll).not.toHaveBeenCalled();
  });
});

describe("Command — duplicate labels (collision-proof identity)", () => {
  const dupItems = (first: () => void, second: () => void): CommandItem[] => [
    { label: "Open file", onSelect: first, group: "Files" },
    { label: "Open file", onSelect: second, group: "Files" },
  ];

  it("colliding labels get unique DOM ids", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <Command
        aria-label="Actions"
        items={dupItems(
          () => {},
          () => {}
        )}
      />
    );
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0].id).toBeTruthy();
    expect(options[1].id).toBeTruthy();
    expect(options[0].id).not.toBe(options[1].id);
    warn.mockRestore();
  });

  it("keyboard and pointer agree: hover the second, Enter runs the SECOND's onSelect", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const user = userEvent.setup();
    const first = vi.fn();
    const second = vi.fn();
    render(<Command aria-label="Actions" items={dupItems(first, second)} />);
    const options = screen.getAllByRole("option");

    await user.hover(options[1]);
    expect(activeDescendant()).toBe(options[1].id); // cursor followed the pointer

    combobox().focus();
    await user.keyboard("{Enter}");
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("warns in dev suggesting an explicit `value`; explicit values do not warn", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <Command
        aria-label="Actions"
        items={dupItems(
          () => {},
          () => {}
        )}
      />
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("explicit"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"Open file"'));

    warn.mockClear();
    render(
      <Command
        aria-label="Distinct"
        items={[
          { label: "Open file", value: "open-a", onSelect: () => {} },
          { label: "Open file", value: "open-b", onSelect: () => {} },
        ]}
      />
    );
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("Command — suffixed keys never collide with literal identities (#1035)", () => {
  it('items ["X#1", "X", "X"] get three distinct keys, all render, no duplicate-key warning', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Command
        aria-label="Actions"
        items={[
          { label: "X#1", onSelect: () => {} },
          { label: "X", onSelect: () => {} },
          { label: "X", onSelect: () => {} },
        ]}
      />
    );
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["X#1", "X", "X"]);
    expect(new Set(options.map((o) => o.id)).size).toBe(3);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
    warn.mockRestore();
  });

  it('items ["X", "X", "X#1"] also stay unique (the literal X#1 bumps past the taken suffix)', () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Command
        aria-label="Actions"
        items={[
          { label: "X", onSelect: () => {} },
          { label: "X", onSelect: () => {} },
          { label: "X#1", onSelect: () => {} },
        ]}
      />
    );
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(3);
    expect(new Set(options.map((o) => o.id)).size).toBe(3);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
    warn.mockRestore();
  });
});

describe("Command — standalone input accessible name (#1035)", () => {
  it("names the combobox input from aria-label", () => {
    render(<Command aria-label="Actions" items={[{ label: "Roll", onSelect: () => {} }]} />);
    expect(screen.getByRole("combobox", { name: "Actions" })).toBeTruthy();
  });

  it("names the combobox input from aria-labelledby", () => {
    render(
      <>
        <h2 id="cmd-heading">Quick actions</h2>
        <Command aria-labelledby="cmd-heading" items={[{ label: "Roll", onSelect: () => {} }]} />
      </>
    );
    expect(screen.getByRole("combobox", { name: "Quick actions" })).toBeTruthy();
  });

  it("an unnamed Command is a type error", () => {
    // Compile-time assertion: the props type requires aria-label or
    // aria-labelledby. Never rendered.
    const unnamed = () => (
      // @ts-expect-error — neither aria-label nor aria-labelledby
      <Command items={[]} />
    );
    expect(typeof unnamed).toBe("function");
  });
});

describe("CommandDialog — accessible name", () => {
  const items: CommandItem[] = [{ label: "Roll", onSelect: () => {} }];

  it('defaults both the dialog and the palette input to "Command palette"', () => {
    render(<CommandDialog open onClose={() => {}} items={items} />);
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Command palette" })).toBeTruthy();
  });

  it("honours aria-label on both the dialog and the palette input", () => {
    render(<CommandDialog open onClose={() => {}} items={items} aria-label="Jump to" />);
    expect(screen.getByRole("dialog", { name: "Jump to" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Jump to" })).toBeTruthy();
  });

  it("honours aria-labelledby on both the dialog and the palette input (no default label overrides it)", () => {
    render(
      <>
        <h2 id="palette-heading">Quick actions</h2>
        <CommandDialog
          open
          onClose={() => {}}
          items={items}
          aria-labelledby="palette-heading"
        />
      </>
    );
    const dialog = screen.getByRole("dialog", { name: "Quick actions" });
    expect(dialog.getAttribute("aria-labelledby")).toBe("palette-heading");
    expect(dialog.hasAttribute("aria-label")).toBe(false);
    const input = screen.getByRole("combobox", { name: "Quick actions" });
    expect(input.hasAttribute("aria-label")).toBe(false);
  });
});

describe("Combobox — abandoned-edit blur semantics", () => {
  it("Tab-out with an edited draft reverts to the selected label; value unchanged, no onValueChange", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <>
        <Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />
        <button>after</button>
      </>
    );
    combobox().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}"); // select Short Bow
    expect(onValueChange).toHaveBeenCalledTimes(1);

    await user.keyboard("{Backspace}{Backspace}"); // draft: "Short B"
    expect(combobox().value).toBe("Short B");

    await user.tab();
    expect(combobox().value).toBe("Short Bow"); // reverted to the selection
    expect(onValueChange).toHaveBeenCalledTimes(1); // value untouched, no extra event

    // Selection intact: reopening marks Short Bow selected.
    await user.click(combobox());
    const bow = screen.getByRole("option", { name: /Short Bow/ });
    expect(bow.getAttribute("aria-selected")).toBe("true");
  });

  it("with no selection, an abandoned draft clears on Tab-out", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <>
        <Combobox aria-label="Weapon" options={WEAPONS} onValueChange={onValueChange} />
        <button>after</button>
      </>
    );
    await user.click(combobox());
    await user.keyboard("xyz");
    await user.tab();
    expect(combobox().value).toBe(""); // reverted to the (empty) selection
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("Dialog — always traps focus", () => {
  it("default Dialog: Tab stays inside at both ends, close restores focus to the opener", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>opener</button>
          <Dialog open={open} onClose={() => setOpen(false)} aria-label="Plain dialog">
            <button>inside first</button>
            <button>inside last</button>
          </Dialog>
          <button>outside</button>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "opener" });
    await user.click(opener);
    const first = screen.getByRole("button", { name: "inside first" });
    const last = screen.getByRole("button", { name: "inside last" });
    const outside = screen.getByRole("button", { name: "outside" });

    last.focus();
    await user.tab(); // forward from the last control wraps, never escapes
    expect(document.activeElement).toBe(first);
    expect(document.activeElement).not.toBe(outside);
    await user.tab({ shift: true }); // backward from the first control wraps
    expect(document.activeElement).toBe(last);
    expect(document.activeElement).not.toBe(opener);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Plain dialog" })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("initial focus lands inside, Tab wraps at both ends, close restores focus", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>opener</button>
          <Dialog open={open} onClose={() => setOpen(false)} aria-label="Trapped dialog">
            <button>first</button>
            <button>last</button>
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "opener" });
    await user.click(opener);
    const first = screen.getByRole("button", { name: "first" });
    const last = screen.getByRole("button", { name: "last" });
    expect(document.activeElement).toBe(first); // trap's initial focus

    await user.tab();
    expect(document.activeElement).toBe(last);
    await user.tab(); // wraps forward
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true }); // wraps backward
    expect(document.activeElement).toBe(last);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Trapped dialog" })).toBeNull();
    expect(document.activeElement).toBe(opener); // focus returned
  });
});

describe("Dialog — Escape closes only the topmost of stacked Dialogs", () => {
  it("one Escape over two open Dialogs calls only the top Dialog's onClose", () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    render(
      <>
        <Dialog open onClose={onCloseBottom} aria-label="Bottom dialog">
          <button>bottom action</button>
        </Dialog>
        <Dialog open onClose={onCloseTop} aria-label="Top dialog">
          <button>top action</button>
        </Dialog>
      </>
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "top action" }));

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(onCloseTop).toHaveBeenCalledTimes(1);
    expect(onCloseBottom).not.toHaveBeenCalled();
  });

  it("closeOnEscape={false} on the top Dialog swallows Escape without closing the one beneath", () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    render(
      <>
        <Dialog open onClose={onCloseBottom} aria-label="Bottom dialog">
          <button>bottom action</button>
        </Dialog>
        <Dialog open closeOnEscape={false} onClose={onCloseTop} aria-label="Top dialog">
          <button>top action</button>
        </Dialog>
      </>
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(onCloseTop).not.toHaveBeenCalled();
    expect(onCloseBottom).not.toHaveBeenCalled();
  });
});

describe("Popover in a Dialog — Escape closes only the Popover", () => {
  it("with focus outside the popover, Escape #1 closes the popover, Escape #2 the dialog", async () => {
    const user = userEvent.setup();
    const onCloseDialog = vi.fn();
    function Harness() {
      const [popoverOpen, setPopoverOpen] = React.useState(true);
      return (
        <Dialog open onClose={onCloseDialog} aria-label="Host dialog">
          <button>elsewhere</button>
          <Popover
            open={popoverOpen}
            onOpenChange={setPopoverOpen}
            trigger={<button>more</button>}
            aria-label="More"
          >
            popover body
          </Popover>
        </Dialog>
      );
    }
    render(<Harness />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.getByText("popover body")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByText("popover body")).toBeNull();
    expect(onCloseDialog).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onCloseDialog).toHaveBeenCalledTimes(1);
  });
});

describe("CommandDialog — focus trap (modal, unlike inline Command)", () => {
  function TrapHarness({ items }: { items: CommandItem[] }) {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>open palette</button>
        <button>decoy behind overlay</button>
        <CommandDialog open={open} onClose={() => setOpen(false)} items={items} />
      </>
    );
  }

  it("Tab cycles inside the dialog and never lands behind the overlay", async () => {
    const user = userEvent.setup();
    render(<TrapHarness items={makeItems()} />);
    await user.click(screen.getByRole("button", { name: "open palette" }));
    expect(palette()).toBeTruthy();
    expect(document.activeElement).toBe(combobox()); // trap's initial focus

    await user.tab(); // the input is the only focusable → wraps onto itself
    expect(palette()!.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(combobox());
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(combobox());
  });

  it("closing restores focus to the opener", async () => {
    const user = userEvent.setup();
    render(<TrapHarness items={makeItems()} />);
    const opener = screen.getByRole("button", { name: "open palette" });
    await user.click(opener);
    expect(document.activeElement).toBe(combobox());

    await user.keyboard("{Escape}"); // empty query → closes the dialog
    expect(palette()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("composes with an AlertDialog stacked on top (shared trap stack)", async () => {
    function Stacked() {
      const [alertOpen, setAlertOpen] = React.useState(false);
      return (
        <>
          <CommandDialog
            open
            onClose={() => {}}
            closeOnSelect={false}
            items={[{ label: "Danger zone", onSelect: () => setAlertOpen(true) }]}
          />
          <AlertDialog open={alertOpen} onOpenChange={setAlertOpen} title="Sure?" />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Stacked />);
    expect(document.activeElement).toBe(combobox());

    await user.keyboard("{Enter}"); // choose "Danger zone" → alert opens on top
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Confirm" });
    expect(document.activeElement).toBe(cancel); // top trap took initial focus

    await user.tab();
    expect(document.activeElement).toBe(confirm); // forward Tab reached confirm
    await user.tab();
    expect(document.activeElement).toBe(cancel); // …and wraps INSIDE the alert

    await user.click(confirm); // close the alert
    expect(document.activeElement).toBe(combobox()); // focus returned to the palette
    await user.tab();
    expect(document.activeElement).toBe(combobox()); // lower trap resumed owning Tab
  });
});

describe("Combobox — theme-derived chevron", () => {
  it("renders an inline SVG chevron on currentColor instead of a hardcoded data-URI fill", () => {
    const { container } = render(<Combobox aria-label="Weapon" options={WEAPONS} />);
    const chevron = container.querySelector("svg");
    expect(chevron?.getAttribute("stroke")).toBe("currentColor");
    expect(combobox().className).not.toContain("%23888");
    expect(combobox().className).not.toContain("background-image");
  });
});

/* ────────────────────────── SSR sanity ──────────────────────────── */

describe("SSR static render", () => {
  it("Combobox renders server-side (collapsed)", () => {
    const html = renderToStaticMarkup(<Combobox aria-label="Weapon" options={WEAPONS} />);
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("Command renders server-side (expanded list, groups, shortcut)", () => {
    const html = renderToStaticMarkup(<Command aria-label="Actions" items={makeItems()} />);
    expect(html).toContain('role="listbox"');
    expect(html).toContain('role="option"');
    expect(html).toContain("<kbd");
    expect(html).toContain("Danger");
  });
});
