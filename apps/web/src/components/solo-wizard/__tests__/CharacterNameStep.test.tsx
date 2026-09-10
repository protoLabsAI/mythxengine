/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { CharacterNameStep } from "../CharacterNameStep";
import type { NameSuggestions } from "../useNameSuggestions";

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

function renderStep(suggestions: NameSuggestions) {
  const onNameChange = vi.fn();
  const onRefreshSuggestions = vi.fn();
  render(
    <CharacterNameStep
      characterName=""
      onNameChange={onNameChange}
      worldName="Amber Coast"
      archetypeName="Void Witch"
      suggestions={suggestions}
      onRefreshSuggestions={onRefreshSuggestions}
    />
  );
  return { onNameChange, onRefreshSuggestions };
}

const refreshButton = () => screen.getByRole("button", { name: "Refresh suggestions" });

describe("CharacterNameStep suggestions", () => {
  it("shows no suggestion panel before anything was asked for", () => {
    renderStep({ status: "idle" });
    expect(screen.queryByText("Need inspiration?")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Character Name" })).toBeVisible();
  });

  it("holds the refresh while suggestions load", () => {
    renderStep({ status: "loading" });
    expect(screen.getByText("Loading suggestions...")).toBeVisible();
    expect(refreshButton()).toBeDisabled();
  });

  it("offers each suggestion as a pick", () => {
    const { onNameChange, onRefreshSuggestions } = renderStep({
      status: "ready",
      names: ["Nyx", "Sable"],
    });
    fireEvent.click(screen.getByRole("button", { name: "Sable" }));
    expect(onNameChange).toHaveBeenCalledExactlyOnceWith("Sable");
    fireEvent.click(refreshButton());
    expect(onRefreshSuggestions).toHaveBeenCalledOnce();
  });

  it("says so when a batch came back empty, and offers another", () => {
    const { onRefreshSuggestions } = renderStep({ status: "ready", names: [] });
    expect(screen.getByText(/no suggestions this time/i)).toBeVisible();
    fireEvent.click(refreshButton());
    expect(onRefreshSuggestions).toHaveBeenCalledOnce();
  });

  it("says so when suggestions failed, and lets the player retry", () => {
    const { onRefreshSuggestions } = renderStep({ status: "error" });
    expect(screen.getByText(/couldn't load suggestions/i)).toBeVisible();
    expect(screen.getByText(/leave the name blank to use your class name/i)).toBeVisible();
    fireEvent.click(refreshButton());
    expect(onRefreshSuggestions).toHaveBeenCalledOnce();
  });
});
