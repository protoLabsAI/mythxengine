/**
 * #1092: solo-wizard a11y.
 * - ArchetypeCard's select control and features toggle are siblings, not
 *   a control nested inside a <button>.
 * - PartyConfigStep's ToggleSwitch is a real <button role="switch">, and
 *   clicking its label text toggles it.
 *
 * @vitest-environment jsdom
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { ArchetypeCard, ArchetypeSelectionStep } from "../ArchetypeSelectionStep";
import { PartyConfigStep } from "../PartyConfigStep";
import type { ArchetypeData } from "../types";

const archetype: ArchetypeData = {
  id: "warden",
  name: "Warden",
  tagline: "Holds the line",
  description: "A stalwart defender.",
  playstyle: "defensive",
  starting: { abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 }, hp: 8, maxHp: 8 },
  startingItems: [],
  features: [
    { id: "shield-wall", name: "Shield Wall", description: "Brace to protect an ally." },
    { id: "stand-fast", name: "Stand Fast", description: "Ignore the first knockback." },
  ],
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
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
  vi.restoreAllMocks();
});

describe("ArchetypeCard (#1092)", () => {
  it("nests no button or role=button inside another button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ archetypes: [archetype] }) })
    );
    const { container } = render(
      <ArchetypeSelectionStep worldId="w1" selectedArchetypeId="warden" onSelect={vi.fn()} />
    );
    await screen.findByText("Warden");
    fireEvent.click(screen.getByRole("button", { name: /2 Features/ }));

    expect(container.querySelectorAll('button button, button [role="button"]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="button"]:not(button)')).toHaveLength(0);
  });

  it("the select button selects the archetype and reports aria-pressed", async () => {
    const onSelect = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ archetypes: [archetype] }) })
    );
    render(<ArchetypeSelectionStep worldId="w1" selectedArchetypeId={null} onSelect={onSelect} />);
    const select = await screen.findByRole("button", { name: /Warden/ });

    expect(select).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(select);
    expect(onSelect).toHaveBeenCalledWith("warden", "Warden");
  });

  it("the features toggle expands the list without selecting the archetype", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<ArchetypeCard archetype={archetype} selected onClick={onClick} />);

    expect(screen.getByRole("button", { name: /Warden/ })).toHaveAttribute("aria-pressed", "true");
    const toggle = screen.getByRole("button", { name: /2 Features/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Shield Wall")).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Shield Wall")).toBeVisible();
    expect(onClick).not.toHaveBeenCalled();

    // Keyboard activation comes from the native button.
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(onClick).not.toHaveBeenCalled();
  });
});

function PartyHarness() {
  const [enabled, setEnabled] = useState(false);
  return (
    <PartyConfigStep
      worldId="w1"
      playerArchetypeId="someone-else"
      partyEnabled={enabled}
      partyMembers={[]}
      onToggleParty={setEnabled}
      onAddMember={vi.fn()}
      onRemoveMember={vi.fn()}
      onSetMemberName={vi.fn()}
      onSetMemberPlaystyle={vi.fn()}
    />
  );
}

describe("PartyConfigStep ToggleSwitch (#1092)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ archetypes: [archetype] }) })
    );
  });

  it("is a button with role=switch, labelled and described by its text", () => {
    render(<PartyHarness />);
    const sw = screen.getByRole("switch", { name: "Enable AI Party" });

    expect(sw.tagName).toBe("BUTTON");
    expect(sw).toHaveAttribute("type", "button");
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveAccessibleDescription(
      "AI-controlled characters will accompany you on your adventure"
    );
  });

  it("clicking the label text or the description toggles aria-checked", async () => {
    const user = userEvent.setup();
    render(<PartyHarness />);
    const sw = screen.getByRole("switch", { name: "Enable AI Party" });

    await user.click(screen.getByText("Enable AI Party"));
    expect(sw).toHaveAttribute("aria-checked", "true");

    await user.click(
      screen.getByText("AI-controlled characters will accompany you on your adventure")
    );
    expect(sw).toHaveAttribute("aria-checked", "false");
  });

  it("Space and Enter on the focused switch toggle it", async () => {
    const user = userEvent.setup();
    render(<PartyHarness />);
    const sw = screen.getByRole("switch", { name: "Enable AI Party" });

    sw.focus();
    await user.keyboard(" ");
    expect(sw).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Enter}");
    expect(sw).toHaveAttribute("aria-checked", "false");
  });
});
