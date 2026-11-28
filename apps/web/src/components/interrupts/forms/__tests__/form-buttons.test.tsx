/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConfirmationForm } from "../ConfirmationForm";
import { PlayerActionForm } from "../PlayerActionForm";
import { SelectionForm } from "../SelectionForm";
import { CombatActionForm } from "../CombatActionForm";
import type { InterruptRequest } from "../../types";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function interrupt(overrides: Partial<InterruptRequest> = {}): InterruptRequest {
  return { id: "i1", type: "CONFIRMATION", prompt: "Open the door?", timestamp: 0, ...overrides };
}

describe("interrupt form buttons (#998)", () => {
  it("no interrupt form imports the retired PixelButton", () => {
    for (const file of [
      "ConfirmationForm.tsx",
      "PlayerActionForm.tsx",
      "CombatActionForm.tsx",
      "SelectionForm.tsx",
    ]) {
      expect(readFileSync(join(__dirname, "..", file), "utf8")).not.toMatch(
        /import\s[^;]*\bPixelButton\b[^;]*from\s/
      );
    }
  });

  it("ConfirmationForm: Yes/No submit the answer and do not submit an enclosing form", () => {
    const onSubmit = vi.fn();
    const onFormSubmit = vi.fn((event: Event) => event.preventDefault());
    const { container } = render(
      <form>
        <ConfirmationForm interrupt={interrupt()} onSubmit={onSubmit} onCancel={vi.fn()} />
      </form>
    );
    container.querySelector("form")?.addEventListener("submit", onFormSubmit);

    const no = screen.getByRole("button", { name: "No" });
    const yes = screen.getByRole("button", { name: "Yes" });
    expect(no).toHaveAttribute("type", "button");
    expect(yes).toHaveAttribute("type", "button");
    fireEvent.click(no);
    fireEvent.click(yes);
    expect(onSubmit).toHaveBeenNthCalledWith(1, { confirmed: false });
    expect(onSubmit).toHaveBeenNthCalledWith(2, { confirmed: true });
    expect(onFormSubmit).not.toHaveBeenCalled();
  });

  it("ConfirmationForm: the default answer gets the filled variant", () => {
    render(
      <ConfirmationForm
        interrupt={interrupt({ context: { defaultAnswer: true } })}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "Yes" }).className).toContain("bg-[var(--success)]");
    expect(screen.getByRole("button", { name: "No" }).className).toContain("bg-transparent");
  });

  it("PlayerActionForm: submit is disabled until an action is entered, then submits", () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(
      <PlayerActionForm
        interrupt={interrupt({ type: "PROPOSE_ACTION" })}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    );

    const submit = screen.getByRole("button", { name: "Submit Action" });
    expect(submit).toHaveAttribute("type", "submit");
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({ action: "Hide", target: undefined });

    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveAttribute("type", "button");
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("SelectionForm: every button has an explicit type and a choice submits", () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    const onFormSubmit = vi.fn((event: Event) => event.preventDefault());
    const { container } = render(
      <form>
        <SelectionForm
          interrupt={interrupt({
            type: "SELECTION",
            context: {
              options: [
                { id: "left", label: "Take the left fork" },
                { id: "right", label: "Take the right fork" },
              ],
            },
          })}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      </form>
    );
    container.querySelector("form")?.addEventListener("submit", onFormSubmit);

    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAttribute("type", "button");
    }

    const select = screen.getByRole("button", { name: "Select" });
    expect(select).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Take the right fork/ }));
    expect(select).toBeEnabled();
    fireEvent.click(select);
    expect(onSubmit).toHaveBeenCalledWith({
      selectedId: "right",
      selectedLabel: "Take the right fork",
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onFormSubmit).not.toHaveBeenCalled();
  });

  it("CombatActionForm: Execute is disabled until an action is picked, then submits", () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(
      <CombatActionForm
        interrupt={interrupt({ type: "CHOOSE_COMBAT_ACTION" })}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    );

    const execute = screen.getByRole("button", { name: "Execute Action" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(execute).toHaveAttribute("type", "button");
    expect(cancel).toHaveAttribute("type", "button");
    expect(execute).toBeDisabled();

    fireEvent.click(screen.getByText("Defend"));
    expect(execute).toBeEnabled();
    fireEvent.click(execute);
    expect(onSubmit).toHaveBeenCalledWith({ action: "defend", target: undefined });

    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
