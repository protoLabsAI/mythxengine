// @vitest-environment jsdom
/**
 * ParserInput stakes-chips tests — actions with structured stakes show
 * position (color-coded), effect, and the test line on the button, so
 * the player reads the risk BEFORE committing (feel-report §(b)1).
 */
import React from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { SuggestedAction } from "@mythxengine/types";
import { ParserInput } from "../ParserInput";

afterEach(cleanup);

describe("ParserInput action delivery", () => {
  const action: SuggestedAction = {
    id: "look",
    label: "Inspect the door",
    kind: "custom",
    disabled: false,
  };

  it("submits curated choices directly when free text is unavailable", async () => {
    const submit = vi.fn();
    render(<ParserInput actions={[action]} allowFreeText={false} onSubmit={submit} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: action.label })));
    expect(submit).toHaveBeenCalledExactlyOnceWith({ action, text: action.label });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("retains failed text, prevents duplicate submissions, and clears only on success", async () => {
    let settle!: (accepted: boolean) => void;
    const submit = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve;
        })
    );
    render(<ParserInput actions={[action]} allowFreeText onSubmit={submit} />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "A careful move" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(input).toBeDisabled();
    await act(async () => settle(false));
    expect(input).toHaveValue("A careful move");
    fireEvent.keyDown(input, { key: "Enter" });
    await act(async () => settle(true));
    expect(input).toHaveValue("");
  });

  it("keeps the text and re-enables submit when onSubmit rejects", async () => {
    let calls = 0;
    const submit = vi.fn(() =>
      ++calls === 1 ? Promise.reject(new Error("network down")) : Promise.resolve(true)
    );
    render(<ParserInput actions={[action]} allowFreeText onSubmit={submit} />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "A careful move" } });
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(submit).toHaveBeenCalledTimes(1);

    // The rejection is swallowed: the text stays and both controls are usable.
    expect(input).toHaveValue("A careful move");
    expect(input).toBeEnabled();
    const button = screen.getByRole("button", { name: "Submit action" });
    expect(button).toBeEnabled();

    await act(async () => fireEvent.click(button));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith({ action: null, text: "A careful move" });
    expect(input).toHaveValue("");
  });

  it("focuses a prefilled choice and does not submit a disabled choice by typing its label", async () => {
    const submit = vi.fn();
    const disabled = { ...action, id: "locked", label: "Locked door", disabled: true };
    render(<ParserInput actions={[action, disabled]} allowFreeText onSubmit={submit} />);
    fireEvent.click(screen.getByRole("button", { name: action.label }));
    const input = screen.getByRole("textbox");
    expect(input).toHaveFocus();
    expect(input).toHaveValue(action.label);
    fireEvent.change(input, { target: { value: disabled.label } });
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not clear a newer controlled draft when an older submission commits", async () => {
    let settle!: (accepted: boolean) => void;
    const onValueChange = vi.fn();
    const submit = () =>
      new Promise<boolean>((resolve) => {
        settle = resolve;
      });
    const view = render(
      <ParserInput
        actions={[]}
        allowFreeText
        value="First plan"
        onValueChange={onValueChange}
        onSubmit={submit}
      />
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    view.rerender(
      <ParserInput
        actions={[]}
        allowFreeText
        value="Newer plan"
        onValueChange={onValueChange}
        onSubmit={submit}
      />
    );
    await act(async () => settle(true));
    expect(onValueChange).not.toHaveBeenCalledWith("");
    expect(screen.getByRole("textbox")).toHaveValue("Newer plan");
  });
});

describe("ParserInput — stakes chips", () => {
  it("renders position, effect, and the test line for staked actions", () => {
    const actions: SuggestedAction[] = [
      {
        id: "press",
        label: "Press Dr. Kross",
        kind: "custom",
        stakes: {
          position: "risky",
          effect: "standard",
          ability: "WIT",
          difficulty: "hard",
        },
        disabled: false,
      },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("Press Dr. Kross", { exact: false })).toBeDefined();
    expect(screen.getByText("risky")).toBeDefined();
    expect(screen.getByText("standard")).toBeDefined();
    expect(screen.getByText("WIT · hard")).toBeDefined();
  });

  it("prefers skill over ability in the test line and omits it when absent", () => {
    const actions: SuggestedAction[] = [
      {
        id: "sneak",
        label: "Slip past",
        kind: "move",
        stakes: { position: "desperate", effect: "limited", ability: "AGI", skill: "stealth" },
        disabled: false,
      },
      {
        id: "flee",
        label: "Flee",
        kind: "move",
        stakes: { position: "desperate", effect: "limited" },
        disabled: false,
      },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("stealth")).toBeDefined();
    expect(screen.getAllByText("desperate")).toHaveLength(2);
  });

  it("renders plain buttons for actions without stakes", () => {
    const actions: SuggestedAction[] = [
      { id: "item", label: "Item", kind: "use_item", disabled: false },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("Item")).toBeDefined();
    expect(screen.queryByText("risky")).toBeNull();
  });
});

describe("ParserInput autoFocus", () => {
  it("focuses the text input once it is usable, and not while disabled", () => {
    const { rerender } = render(
      <ParserInput actions={[]} allowFreeText value="Leap the gap" disabled autoFocus />
    );
    const input = screen.getByRole("textbox");
    expect(input).not.toHaveFocus();
    rerender(<ParserInput actions={[]} allowFreeText value="Leap the gap" autoFocus />);
    expect(input).toHaveFocus();
    expect(input).toHaveValue("Leap the gap");
  });

  it("leaves focus alone without autoFocus", () => {
    render(<ParserInput actions={[]} allowFreeText value="" />);
    expect(screen.getByRole("textbox")).not.toHaveFocus();
  });
});
