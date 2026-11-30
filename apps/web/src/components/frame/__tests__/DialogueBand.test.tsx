// @vitest-environment jsdom
/**
 * DialogueBand — NPC speech with response choices. Clicking a response
 * fires `onRespond` with its id; a disabled band takes no responses, and
 * with the typewriter still running no responses are offered yet (#1333).
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameDialogue } from "@mythxengine/types";
import { DialogueBand } from "../bands/DialogueBand";

const dialogue: FrameDialogue = {
  npcId: "old-wren",
  npcName: "Old Wren",
  npcPortraitUrl: null,
  text: "The tide brings in more than fish, stranger.",
  responses: [
    { id: "ask", text: "What else does it bring?", tone: "Curious" },
    { id: "threaten", text: "Talk, or swim.", tone: "Defiant" },
    { id: "leave", text: "Walk away." },
  ],
};

afterEach(cleanup);

const response = (name: RegExp) => screen.getByRole("button", { name });

describe("DialogueBand", () => {
  it("renders the speaker, the line and every response once settled", () => {
    render(<DialogueBand dialogue={dialogue} reveal={false} />);
    expect(screen.getByText("Old Wren")).toBeInTheDocument();
    expect(screen.getByText(/The tide brings in more than fish/)).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(response(/Talk, or swim\./)).toHaveTextContent("Defiant");
  });

  it("fires onRespond with the chosen response's id", () => {
    const onRespond = vi.fn();
    render(<DialogueBand dialogue={dialogue} reveal={false} onRespond={onRespond} />);
    fireEvent.click(response(/What else does it bring\?/));
    expect(onRespond).toHaveBeenCalledTimes(1);
    expect(onRespond).toHaveBeenCalledWith("ask");
    fireEvent.click(response(/Walk away\./));
    expect(onRespond).toHaveBeenLastCalledWith("leave");
  });

  it("takes no responses while disabled", () => {
    const onRespond = vi.fn();
    render(<DialogueBand dialogue={dialogue} reveal={false} onRespond={onRespond} disabled />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    for (const b of buttons) {
      expect(b).toBeDisabled();
      fireEvent.click(b);
    }
    expect(onRespond).not.toHaveBeenCalled();
  });

  it("offers no responses until the line finishes typing", () => {
    const onRespond = vi.fn();
    render(<DialogueBand dialogue={dialogue} onRespond={onRespond} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(onRespond).not.toHaveBeenCalled();
  });

  it("marks the selected response pressed, not by colour alone (#1324)", () => {
    const { rerender } = render(<DialogueBand dialogue={dialogue} reveal={false} />);
    for (const b of screen.getAllByRole("button"))
      expect(b).toHaveAttribute("aria-pressed", "false");

    rerender(<DialogueBand dialogue={dialogue} reveal={false} selectedId="threaten" />);
    expect(response(/Talk, or swim\./)).toHaveAttribute("aria-pressed", "true");
    expect(response(/What else does it bring\?/)).toHaveAttribute("aria-pressed", "false");
    expect(response(/Walk away\./)).toHaveAttribute("aria-pressed", "false");
  });
});
