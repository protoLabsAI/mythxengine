/**
 * useHotkey / useHotkeys — `yieldToModals` (#694).
 *
 * A yielding hotkey stands down for any keydown that began while an
 * `aria-modal="true"` element was mounted. The sample is taken in the
 * window capture phase, so the outcome must not depend on which window
 * listener runs first — including a dialog's own Escape handler that
 * removes the dialog before the hotkey's bubble listener gets a turn.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";
import { useHotkey, useHotkeys } from "../use-hotkey";

function mountModal(attributes: Record<string, string> = { "aria-modal": "true" }): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("role", "dialog");
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  document.body.appendChild(el);
  return el;
}

function pressEscape(target: EventTarget = document.body, repeat = false): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", repeat, bubbles: true, cancelable: true })
  );
}

const cleanups: Array<() => void> = [];

afterEach(() => {
  cleanup();
  for (const undo of cleanups.splice(0)) undo();
  document.body.innerHTML = "";
});

describe("useHotkey — yieldToModals", () => {
  it("fires when no modal is open", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, callback));

    pressEscape();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("stands down while an aria-modal dialog is mounted", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, callback));
    const modal = mountModal();

    pressEscape(modal);

    expect(callback).not.toHaveBeenCalled();
  });

  it("stands down even when the dialog's own Escape handler removes it first", () => {
    // The ordering hazard behind #694: a dialog whose window listener was
    // registered before the hotkey's runs first and closes the dialog. In
    // a real browser React commits that close in the microtask checkpoint
    // between listeners; removing the node synchronously reproduces the
    // same "already gone" DOM the hotkey's bubble listener would see.
    const modal = mountModal();
    const dialogEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") modal.remove();
    };
    window.addEventListener("keydown", dialogEscape);
    cleanups.push(() => window.removeEventListener("keydown", dialogEscape));
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, callback));

    pressEscape();

    expect(modal.isConnected).toBe(false);
    expect(callback).not.toHaveBeenCalled();
  });

  it("fires again once the dialog is gone", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, callback));
    const modal = mountModal();

    pressEscape();
    modal.remove();
    pressEscape();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("ignores non-modal dialogs (role=dialog without aria-modal)", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, callback));
    mountModal({});

    pressEscape();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("is opt-in: a hotkey without it still fires through an open modal", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape" }, callback));
    mountModal();

    pressEscape();

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("can ignore keydown auto-repeat while accepting the initial press", () => {
    const callback = vi.fn();
    renderHook(() => useHotkey({ key: "Escape", ignoreRepeat: true }, callback));

    pressEscape(document.body);
    pressEscape(document.body, true);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("keeps yielding after another yielding hotkey unmounts", () => {
    const survivor = vi.fn();
    const first = renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, vi.fn()));
    renderHook(() => useHotkey({ key: "Escape", yieldToModals: true }, survivor));
    first.unmount();
    mountModal();

    pressEscape();

    expect(survivor).not.toHaveBeenCalled();
  });
});

describe("useHotkeys — yieldToModals", () => {
  it("skips a yielding entry under a modal and falls through to the next match", () => {
    const yielding = vi.fn();
    const fallback = vi.fn();
    renderHook(() =>
      useHotkeys([
        [{ key: "Escape", yieldToModals: true }, yielding],
        [{ key: "Escape" }, fallback],
      ])
    );
    mountModal();

    pressEscape();

    expect(yielding).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("fires a yielding entry when no modal is open", () => {
    const yielding = vi.fn();
    renderHook(() => useHotkeys([[{ key: "Escape", yieldToModals: true }, yielding]]));

    pressEscape();

    expect(yielding).toHaveBeenCalledTimes(1);
  });

  it("can ignore keydown auto-repeat for one matching entry", () => {
    const callback = vi.fn();
    renderHook(() => useHotkeys([[{ key: "Escape", ignoreRepeat: true }, callback]]));

    pressEscape(document.body);
    pressEscape(document.body, true);

    expect(callback).toHaveBeenCalledTimes(1);
  });
});
