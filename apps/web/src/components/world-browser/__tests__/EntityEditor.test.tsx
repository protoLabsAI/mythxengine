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

describe("EntityEditor — schema-driven enum select preserves option identity", () => {
  // Regression for CodeRabbit feedback on PR #294: when the enum has
  // entries whose String() representations collide (eg. number 1 vs
  // string "1"), the prior `options.find(opt => String(opt) === next)`
  // always returned the FIRST occurrence — silently flipping a "1"
  // selection back into 1 (or losing the user's distinction entirely).
  // The index-keyed select fixes this by mapping back via array index.

  interface FetchCall {
    url: string;
    method: string;
    body: unknown;
  }

  function mockSchemaResponse(payload: unknown): { calls: FetchCall[] } {
    const calls: FetchCall[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const u = typeof url === "string" ? url : url.toString();
        const method = init?.method ?? "GET";
        const body = init?.body ?? null;
        calls.push({ url: u, method, body });
        if (u.includes("/schema/") && method === "GET") {
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        // PATCH and any other call — succeed quietly.
        return new Response("{}", { status: 200 });
      })
    );
    return { calls };
  }

  it("renders distinct options for [1, '1'] and selecting each preserves the original primitive", async () => {
    const { calls } = mockSchemaResponse({
      entityType: "npcs",
      // The schema route inlines definitions ($refStrategy: "none"), so
      // the payload carries `properties`/`required` at the top level.
      schema: {
        type: "object",
        properties: {
          level: {
            // Heterogeneous-typed enum to force the collision.
            enum: [1, "1", 2],
          },
        },
        required: [],
      },
    });

    const onSave = vi.fn();
    render(
      <EntityEditor
        worldId="w-enum-collision-1"
        entityType="npcs"
        entity={{ id: "x", name: "X", level: 1 }}
        onSave={onSave}
        onCancel={() => {}}
      />
    );

    // Wait for the schema fetch + render to settle into the enum select
    // (the schema endpoint is async — initially the field renders as a
    // number input, then re-renders as <select> once the schema lands).
    const select = await waitFor(() => {
      const sel = document.querySelector<HTMLSelectElement>("select");
      if (!sel || sel.options.length !== 3) {
        throw new Error("enum select not rendered yet");
      }
      return sel;
    });

    // Three <option>s rendered (none collapsed). Index-keyed values
    // mean both "1" entries get distinct value="0" and value="1".
    expect(select.options).toHaveLength(3);
    expect(select.options[0].value).toBe("0"); // index of number 1
    expect(select.options[1].value).toBe("1"); // index of string "1"
    expect(select.options[2].value).toBe("2"); // index of number 2

    // Select the SECOND option (string "1"). The handler should write
    // the string, not coerce back to number 1.
    fireEvent.change(select, { target: { value: "1" } });

    // Save and verify the PATCH body carries the string, not the number.
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    const patchCall = calls.find((c) => c.method === "PATCH" && c.url.includes("/entities/"));
    expect(patchCall).toBeDefined();
    const sentBody = JSON.parse(patchCall!.body as string) as { level?: unknown };
    // The saved value is the STRING "1", not the number 1 — proving
    // the index-keyed select round-tripped the user's distinction.
    expect(sentBody.level).toBe("1");
    expect(typeof sentBody.level).toBe("string");
  });
});

describe("EntityEditor — Field labelling for non-input controls (#1078)", () => {
  it("the boolean toggle carries aria-pressed matching its value and flips on click", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", hostile: true }} />);
    const toggle = screen.getByRole("button", { name: "hostile" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveTextContent("True");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveTextContent("False");
  });

  it("names the null-field type-selector group by the field label", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", secretGoal: null }} />);
    const group = screen.getByRole("group", { name: "secret Goal" });
    expect(group).toHaveTextContent(/empty/i);
  });
});

describe("EntityEditor — JsonTextarea draft", () => {
  it("keeps invalid JSON in the textarea instead of resetting to the last valid value", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", stats: { str: 3 } }} />);
    const textarea = screen.getByRole("textbox", { name: "stats" }) as HTMLTextAreaElement;
    expect(JSON.parse(textarea.value)).toEqual({ str: 3 });

    fireEvent.change(textarea, { target: { value: '{"str": 4' } });
    expect(textarea.value).toBe('{"str": 4');

    // A re-render from editing another field must not wipe the draft back
    // to the last valid value.
    fireEvent.change(screen.getByRole("textbox", { name: "name" }), { target: { value: "Y" } });
    expect(textarea.value).toBe('{"str": 4');

    // Once the JSON parses it commits upstream.
    fireEvent.change(textarea, { target: { value: '{"str": 4}' } });
    expect(JSON.parse(textarea.value)).toEqual({ str: 4 });
  });
  it("renders secondary actions without the primary fill (#1209)", () => {
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X" }} />);
    expect(screen.getByRole("button", { name: /^save$/i })).toHaveClass("bg-[var(--primary)]");
    expect(screen.getByRole("button", { name: /^cancel$/i })).not.toHaveClass(
      "bg-[var(--primary)]"
    );
    const nameInput = document.querySelector('input[type="text"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.getByRole("button", { name: /keep editing/i })).not.toHaveClass(
      "bg-[var(--primary)]"
    );
  });
});

describe("EntityEditor — number field and encoded URLs (#1209)", () => {
  function stubFetch() {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response("{}", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  function callFor(fetchMock: ReturnType<typeof stubFetch>, method: string) {
    return fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === method
    );
  }

  it("clearing a number field keeps it empty and never saves a 0", async () => {
    const fetchMock = stubFetch();
    const onSave = vi.fn();
    render(<EntityEditor {...BASE_PROPS} onSave={onSave} entity={{ id: "x", name: "X", hp: 7 }} />);
    const numInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    expect(numInput.value).toBe("7");

    fireEvent.change(numInput, { target: { value: "" } });
    expect(numInput.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const body = JSON.parse(callFor(fetchMock, "PATCH")![1]!.body as string);
    expect(body.hp).not.toBe(0);
    expect(body.hp).toBe(7);
  });

  it("restores the last valid number when a cleared field loses focus", () => {
    stubFetch();
    render(<EntityEditor {...BASE_PROPS} entity={{ id: "x", name: "X", hp: 7 }} />);
    const numInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(numInput, { target: { value: "" } });
    expect(numInput.value).toBe("");
    fireEvent.blur(numInput);
    expect(numInput.value).toBe("7");
  });

  it("emits the number once the cleared field is typed into again", async () => {
    const fetchMock = stubFetch();
    const onSave = vi.fn();
    render(<EntityEditor {...BASE_PROPS} onSave={onSave} entity={{ id: "x", name: "X", hp: 7 }} />);
    const numInput = document.querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(numInput, { target: { value: "" } });
    fireEvent.change(numInput, { target: { value: "12" } });
    expect(numInput.value).toBe("12");

    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const body = JSON.parse(callFor(fetchMock, "PATCH")![1]!.body as string);
    expect(body.hp).toBe(12);
  });

  const ODD = { worldId: "w/1?x", entityType: "npcs&a=b", id: "a/b?c" };
  const ENCODED_URL = `/api/worlds/${encodeURIComponent(ODD.worldId)}/entities/${encodeURIComponent(
    ODD.id
  )}?type=${encodeURIComponent(ODD.entityType)}`;

  it("encodes worldId, entity id and type in the PATCH URL", async () => {
    const fetchMock = stubFetch();
    const onSave = vi.fn();
    render(
      <EntityEditor
        {...BASE_PROPS}
        worldId={ODD.worldId}
        entityType={ODD.entityType}
        onSave={onSave}
        entity={{ id: ODD.id, name: "X" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(callFor(fetchMock, "PATCH")![0]).toBe(ENCODED_URL);
    expect(ENCODED_URL).toBe("/api/worlds/w%2F1%3Fx/entities/a%2Fb%3Fc?type=npcs%26a%3Db");
  });

  it("encodes worldId, entity id and type in the DELETE URL", async () => {
    const fetchMock = stubFetch();
    const onSave = vi.fn();
    render(
      <EntityEditor
        {...BASE_PROPS}
        worldId={ODD.worldId}
        entityType={ODD.entityType}
        onSave={onSave}
        entity={{ id: ODD.id, name: "X" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^yes$/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(callFor(fetchMock, "DELETE")![0]).toBe(ENCODED_URL);
  });
});
