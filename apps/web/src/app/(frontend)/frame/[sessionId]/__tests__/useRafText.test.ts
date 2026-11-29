// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRafText } from "../useRafText";

// A hand-driven requestAnimationFrame: frames fire only on `step()`.
let queue: Map<number, FrameRequestCallback>;
let nextId: number;
const step = () =>
  act(() => {
    const due = [...queue.values()];
    queue.clear();
    for (const cb of due) cb(0);
  });

beforeEach(() => {
  queue = new Map();
  nextId = 1;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++;
      queue.set(id, cb);
      return id;
    })
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      queue.delete(id);
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Render the hook, counting how many times it commits a new `text`. */
function setup() {
  const commits: string[] = [];
  const hook = renderHook(() => {
    const raf = useRafText();
    return raf;
  });
  let last = hook.result.current.text;
  const record = () => {
    if (hook.result.current.text !== last) {
      last = hook.result.current.text;
      commits.push(last);
    }
  };
  return { hook, commits, record };
}

it("commits five appends in one frame once", () => {
  const { hook, commits, record } = setup();
  act(() => {
    for (const d of ["a", "b", "c", "d", "e"]) hook.result.current.append(d);
  });
  record();
  expect(hook.result.current.text).toBe("");
  expect(hook.result.current.current()).toBe("abcde");
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1);

  step();
  record();
  expect(hook.result.current.text).toBe("abcde");
  expect(commits).toEqual(["abcde"]);
});

it("flush() commits immediately and cancels the pending frame", () => {
  const { hook } = setup();
  act(() => {
    hook.result.current.append("The rope ");
    hook.result.current.append("holds.");
  });
  expect(hook.result.current.text).toBe("");
  act(() => hook.result.current.flush());
  expect(hook.result.current.text).toBe("The rope holds.");
  expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
  expect(queue.size).toBe(0);
});

it("reset() drops pending text and commits the new value at once", () => {
  const { hook } = setup();
  act(() => hook.result.current.append("stale"));
  act(() => hook.result.current.reset());
  expect(hook.result.current.text).toBe("");
  expect(hook.result.current.current()).toBe("");
  expect(queue.size).toBe(0);
  act(() => hook.result.current.append("fresh"));
  step();
  expect(hook.result.current.text).toBe("fresh");
});

it("schedules a new frame for appends after a commit", () => {
  const { hook } = setup();
  act(() => hook.result.current.append("one "));
  step();
  act(() => hook.result.current.append("two"));
  expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
  step();
  expect(hook.result.current.text).toBe("one two");
});

it("cancels the pending frame on unmount", () => {
  const { hook } = setup();
  act(() => hook.result.current.append("late"));
  expect(queue.size).toBe(1);
  hook.unmount();
  expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
  expect(queue.size).toBe(0);
});

it("keeps its callbacks stable across commits", () => {
  const { hook } = setup();
  const { append, flush, reset, current } = hook.result.current;
  act(() => append("x"));
  step();
  expect(hook.result.current.append).toBe(append);
  expect(hook.result.current.flush).toBe(flush);
  expect(hook.result.current.reset).toBe(reset);
  expect(hook.result.current.current).toBe(current);
});
