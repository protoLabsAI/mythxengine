// @vitest-environment jsdom
/**
 * ParserInput tests — action delivery, draft retention, and suggestion
 * buttons that show only the action text (no stakes chips; KJ playtest
 * 2026-11-29).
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

describe("ParserInput — suggestions show only the action", () => {
  const staked: SuggestedAction = {
    id: "press",
    label: "Press Dr. Kross",
    kind: "custom",
    stakes: {
      position: "risky",
      effect: "standard",
      ability: "WIT",
      skill: "persuasion",
      difficulty: "hard",
    },
    disabled: false,
  };

  it("renders the label and no position, effect or test text for a staked action", () => {
    render(<ParserInput actions={[staked]} allowFreeText onSubmit={() => {}} />);

    const button = screen.getByRole("button", { name: "Press Dr. Kross" });
    expect(button).toHaveTextContent(/^Press Dr\. Kross$/);
    for (const text of ["risky", "standard", "WIT", "persuasion", "hard"]) {
      expect(screen.queryByText(text, { exact: false })).toBeNull();
    }
  });

  it("clicking a staked action still submits it with its id", async () => {
    const submit = vi.fn();
    render(<ParserInput actions={[staked]} allowFreeText={false} onSubmit={submit} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Press Dr. Kross" }));
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]![0]).toMatchObject({
      action: { id: "press" },
      text: "Press Dr. Kross",
    });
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
