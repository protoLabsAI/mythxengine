// @vitest-environment jsdom
/**
 * useFocusTrap re-binds when its container ELEMENT is replaced while the
 * trap stays active (#982). The trap used to read `containerRef.current`
 * once at activation, so a keyed remount left it trapping Tab inside the
 * detached node.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { getTrapStackDepth, useFocusTrap } from "../components/focus-trap.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Listener = EventListenerOrEventListenerObject;

/** Track the document keydown listeners currently attached. */
function trackKeydownListeners(): Set<Listener> {
  const attached = new Set<Listener>();
  const add = document.addEventListener.bind(document);
  const remove = document.removeEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation(
    (type: string, listener: Listener, options?: boolean | AddEventListenerOptions) => {
      if (type === "keydown") attached.add(listener);
      add(type, listener, options);
    }
  );
  vi.spyOn(document, "removeEventListener").mockImplementation(
    (type: string, listener: Listener, options?: boolean | EventListenerOptions) => {
      if (type === "keydown") attached.delete(listener);
      remove(type, listener, options);
    }
  );
  return attached;
}

function Trap({ active, generation }: { active: boolean; generation: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active);
  return (
    <div ref={ref} key={generation} data-testid={`container-${generation}`}>
      <button type="button">First {generation}</button>
      <button type="button">Last {generation}</button>
    </div>
  );
}

function Harness({
  active,
  generation,
  withBase = false,
}: {
  active: boolean;
  generation: number;
  withBase?: boolean;
}) {
  return (
    <>
      <button type="button">Opener</button>
      {withBase && <BaseTrap />}
      <Trap active={active} generation={generation} />
    </>
  );
}

/** An always-active trap underneath, to prove the top trap leaves no stale token. */
function BaseTrap() {
  const ref = React.useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true);
  return (
    <div ref={ref}>
      <button type="button">Base first</button>
      <button type="button">Base last</button>
    </div>
  );
}

describe("useFocusTrap container re-bind", () => {
  it("re-binds Tab to the new container after a keyed remount and drops the old listeners", async () => {
    const user = userEvent.setup();
    const attached = trackKeydownListeners();
    const view = render(<Harness active={false} generation={0} />);
    screen.getByRole("button", { name: "Opener" }).focus();

    view.rerender(<Harness active generation={0} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First 0" }));
    const listenersBefore = new Set(attached);
    expect(listenersBefore.size).toBe(2);
    expect(getTrapStackDepth()).toBe(1);

    const oldContainer = screen.getByTestId("container-0");
    view.rerender(<Harness active generation={1} />);
    expect(oldContainer.isConnected).toBe(false);

    // The old node's listeners are gone; exactly one fresh pair is bound.
    for (const listener of listenersBefore) expect(attached.has(listener)).toBe(false);
    expect(attached.size).toBe(2);
    // Same activation — the re-bind neither pushes a second token nor leaves one.
    expect(getTrapStackDepth()).toBe(1);

    const first = screen.getByRole("button", { name: "First 1" });
    const last = screen.getByRole("button", { name: "Last 1" });
    expect(document.activeElement).toBe(first);

    await user.tab();
    expect(document.activeElement).toBe(last);
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);
  });

  it("restores focus to the pre-trap element and empties the stack on deactivation after a re-bind", () => {
    const view = render(<Harness active={false} generation={0} />);
    const opener = screen.getByRole("button", { name: "Opener" });
    opener.focus();

    view.rerender(<Harness active generation={0} />);
    view.rerender(<Harness active generation={1} />);
    view.rerender(<Harness active generation={2} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First 2" }));

    view.rerender(<Harness active={false} generation={2} />);
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("hands Tab back to a covered trap after the top trap re-binds and deactivates", async () => {
    const user = userEvent.setup();
    const view = render(<Harness active={false} generation={0} withBase />);
    expect(getTrapStackDepth()).toBe(1);
    const baseFirst = screen.getByRole("button", { name: "Base first" });
    const baseLast = screen.getByRole("button", { name: "Base last" });
    expect(document.activeElement).toBe(baseFirst);

    view.rerender(<Harness active generation={0} withBase />);
    view.rerender(<Harness active generation={1} withBase />);
    expect(getTrapStackDepth()).toBe(2);

    view.rerender(<Harness active={false} generation={1} withBase />);
    expect(getTrapStackDepth()).toBe(1);
    expect(document.activeElement).toBe(baseFirst);

    // The base trap owns Tab again — no stale top token suspends it.
    await user.tab();
    expect(document.activeElement).toBe(baseLast);
    await user.tab();
    expect(document.activeElement).toBe(baseFirst);

    act(() => view.unmount());
    expect(getTrapStackDepth()).toBe(0);
  });
});
