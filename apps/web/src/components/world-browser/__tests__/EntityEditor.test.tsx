/**
 * Component tests for EntityEditor.
 *
 * Covers the three audit fixes wired in this PR:
 *   - #5 Null fields offer a type-selector before becoming editable
 *   - #6 Dirty state surfaces via onDirtyChange and Cancel asks for
 *     confirm when there are unsaved edits
 *   - #7 Add-field button + form for declaring new fields
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EntityEditor } from "../EntityEditor";

beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
  // Default fetch mock — tests that need to assert PATCH bodies override.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 200 }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const BASE_PROPS = {
  worldId: "w1",
  entityType: "npcs",
  onSave: vi.fn(),
  onCancel: vi.fn(),
};

describe("EntityEditor — null field type selector (#5)", () => {
  it("shows a type-selector for null fields instead of a text input", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", goal: null }} />);
    // Look for the empty marker + type buttons
    expect(screen.getByText(/empty/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^string$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^number$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^boolean$/i })).toBeInTheDocument();
  });

  it("recasts the field to the chosen type and renders the right editor", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", hp: null }} />);
    fireEvent.click(screen.getByRole("button", { name: /^number$/i }));
    // After picking number, a numeric input should appear (with value 0).
    const numInputs = document.querySelectorAll('input[type="number"]');
    expect(numInputs.length).toBeGreaterThan(0);
    expect((numInputs[0] as HTMLInputElement).value).toBe("0");
  });

  it("PATCH body sends a number, not the string '42', when a null field is recast and edited", async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response("{}", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    const onSave = vi.fn();
    render(
      <EntityEditor {...BASE_PROPS} onSave={onSave} entity={{ id: "x", name: "X", hp: null }} />
    );
    // Recast to number and type 42.
    fireEvent.click(screen.getByRole("button", { name: /^number$/i }));
    const numInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(numInput, { target: { value: "42" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    // EntityEditor fires an extra GET to /api/worlds/<id>/schema/<type>
    // for schema-aware widget hints (PR #293). Filter for the PATCH
    // call rather than indexing calls[0] — the schema fetch order
    // isn't stable.
    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === "PATCH"
      );
      expect(patchCall).toBeDefined();
    });
    const patchCall = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === "PATCH"
    );
    const init = patchCall![1] as RequestInit;
    const body = JSON.parse(init.body as string);
    // Crucially: hp is the number 42, not the string "42".
    expect(body.hp).toBe(42);
    expect(typeof body.hp).toBe("number");
  });
});

describe("EntityEditor — dirty state + cancel confirm (#6)", () => {
  it("fires onDirtyChange(true) after the user edits a field", async () => {
    const onDirtyChange = vi.fn();
    render(
      <EntityEditor {...BASE_PROPS} onDirtyChange={onDirtyChange} entity={{ id: "x", name: "X" }} />
    );
    // Initial dirty=false on mount
    expect(onDirtyChange).toHaveBeenCalledWith(false);

    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "X (renamed)" } });

    await waitFor(() => {
      expect(onDirtyChange).toHaveBeenCalledWith(true);
    });
  });

  it("Cancel asks 'Discard changes?' when dirty, fires onCancel only on confirm", async () => {
    const onCancel = vi.fn();
    render(<EntityEditor {...BASE_PROPS} onCancel={onCancel} entity={{ id: "x", name: "X" }} />);
    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Changed" } });

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.getByText(/Discard changes/i)).toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^discard$/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("Cancel fires immediately (no prompt) when not dirty", () => {
    const onCancel = vi.fn();
    render(<EntityEditor {...BASE_PROPS} onCancel={onCancel} entity={{ id: "x", name: "X" }} />);
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Discard changes/i)).toBeNull();
  });
});

describe("EntityEditor — add field (#7)", () => {
  it("opens the add-field form and inserts the new field with the chosen type", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X" }} />);

    fireEvent.click(screen.getByRole("button", { name: /add field/i }));
    const nameInput = screen.getByPlaceholderText(/e\.g\. goals/i) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "hp" } });

    // Pick "number" via the select
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "number" } });

    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    // The new field should now be in the field list with a numeric input.
    expect(screen.getByText(/^hp$/i)).toBeInTheDocument();
  });

  it("doesn't clobber an existing field when the user picks a colliding name", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", existing: "preserved" }} />);

    fireEvent.click(screen.getByRole("button", { name: /add field/i }));
    const nameInput = screen.getByPlaceholderText(/e\.g\. goals/i) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "existing" } });
    fireEvent.click(screen.getByRole("button", { name: /^add$/i }));

    // The original "preserved" string should still be in the document.
    expect(screen.getByDisplayValue("preserved")).toBeInTheDocument();
  });
});
