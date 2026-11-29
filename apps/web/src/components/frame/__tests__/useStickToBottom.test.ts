// @vitest-environment jsdom
// Ported from protoLabsAI/protoAgent apps/web/src/chat/streamFollow.test.ts (MIT License, Copyright (c) protoLabs)
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createStreamFollower,
  PIN_THRESHOLD,
  useStickToBottom,
  type ScrollBox,
} from "../useStickToBottom";

/** A scroll box with real clamping, so scrollTop behaves like the browser's. */
function box(content: number, viewport = 500): ScrollBox & { content: number } {
  let top = 0;
  const b = {
    content,
    get scrollHeight() {
      return Math.max(b.content, viewport);
    },
    clientHeight: viewport,
    get scrollTop() {
      return top;
    },
    set scrollTop(v: number) {
      top = Math.max(0, Math.min(v, b.scrollHeight - viewport));
    },
  };
  return b;
}

const dist = (b: ScrollBox): number => b.scrollHeight - b.scrollTop - b.clientHeight;

describe("createStreamFollower", () => {
  it("lands at the bottom and stays pinned as content grows", () => {
    const b = box(2000);
    const f = createStreamFollower(b, () => {});
    f.pin();
    expect(dist(b)).toBe(0);
    b.content += 300;
    f.follow();
    expect(dist(b)).toBe(0);
    expect(f.pinned).toBe(true);
  });

  it("stays pinned when content grows between the follow scroll and its scroll event", () => {
    const b = box(2000);
    const changes: boolean[] = [];
    const f = createStreamFollower(b, (p) => changes.push(p));
    f.pin();
    b.content += 40;
    f.follow();
    b.content += 450; // a card measures itself before the scroll event lands
    f.onScroll();
    expect(f.pinned).toBe(true);
    f.follow();
    expect(dist(b)).toBe(0);
    expect(changes).toEqual([]);
  });

  it("a user scroll up unpins, and growth no longer moves the view", () => {
    const b = box(2000);
    const f = createStreamFollower(b, () => {}, () => true);
    f.pin();
    b.scrollTop -= 400;
    f.onScroll();
    expect(f.pinned).toBe(false);
    const top = b.scrollTop;
    b.content += 600;
    f.follow();
    expect(b.scrollTop).toBe(top);
  });

  it("a small upward nudge within the threshold keeps following", () => {
    const b = box(2000);
    const f = createStreamFollower(b, () => {});
    f.pin();
    b.scrollTop -= 10;
    f.onScroll();
    expect(f.pinned).toBe(true);
  });

  it("scrolling back within 32px of the bottom re-pins", () => {
    const b = box(2000);
    const f = createStreamFollower(b, () => {});
    f.pin();
    b.scrollTop -= 400;
    f.onScroll();
    expect(f.pinned).toBe(false);
    b.scrollTop = b.scrollHeight - b.clientHeight - (PIN_THRESHOLD - 1);
    f.onScroll();
    expect(f.pinned).toBe(true);
  });

  it("pin() re-pins from anywhere and lands at the bottom", () => {
    const b = box(3000);
    const f = createStreamFollower(b, () => {});
    f.pin();
    b.scrollTop = 0;
    f.onScroll();
    expect(f.pinned).toBe(false);
    f.pin();
    expect(f.pinned).toBe(true);
    expect(dist(b)).toBe(0);
  });

  it("an animated jump is not unpinned by its own in-flight scroll events", () => {
    const b = box(3000);
    const f = createStreamFollower(b, () => {});
    f.pin();
    b.scrollTop = 0;
    f.onScroll();
    let target = 0;
    f.pin((t) => {
      target = t;
    });
    b.scrollTop = 1000;
    f.onScroll();
    b.content += 200;
    b.scrollTop = 2000;
    f.onScroll();
    expect(f.pinned).toBe(true);
    expect(target).toBe(3000);
    f.follow();
    expect(dist(b)).toBe(0);
  });

  it("a non-gesture scroll up while pinned (scroll anchoring) jumps back to the bottom", () => {
    const b = box(2000);
    const f = createStreamFollower(b, () => {}, () => false);
    f.pin();
    b.content -= 40;
    b.scrollTop -= 200;
    f.onScroll();
    expect(f.pinned).toBe(true);
    expect(dist(b)).toBe(0);
  });

  it("a non-gesture upward move while already unpinned leaves the view alone", () => {
    let user = true;
    const b = box(3000);
    const f = createStreamFollower(b, () => {}, () => user);
    f.pin();
    b.scrollTop = 1000;
    f.onScroll();
    user = false;
    b.scrollTop = 900;
    f.onScroll();
    expect(f.pinned).toBe(false);
    expect(b.scrollTop).toBe(900);
  });
});

// ---------------------------------------------------------------------------
// The hook, against a real element whose scroll metrics clamp like a browser's.

type FakeScroller = { el: HTMLDivElement; content: HTMLDivElement; setContent: (h: number) => void };

function fakeScroller(contentHeight: number, viewport = 500): FakeScroller {
  const el = document.createElement("div");
  const content = document.createElement("div");
  el.appendChild(content);
  document.body.appendChild(el);
  let height = contentHeight;
  let top = 0;
  const max = (): number => Math.max(height, viewport) - viewport;
  Object.defineProperty(el, "scrollHeight", { get: () => Math.max(height, viewport) });
  Object.defineProperty(el, "clientHeight", { get: () => viewport });
  Object.defineProperty(el, "scrollTop", {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(v, max()));
    },
  });
  return {
    el,
    content,
    setContent: (h) => {
      height = h;
      top = Math.min(top, max());
    },
  };
}

const distEl = (el: HTMLElement): number => el.scrollHeight - el.scrollTop - el.clientHeight;

let resizeCallbacks: Array<() => void> = [];
let reducedMotion = false;

class FakeResizeObserver {
  private readonly cb: () => void;
  constructor(cb: () => void) {
    this.cb = cb;
    resizeCallbacks.push(cb);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    resizeCallbacks = resizeCallbacks.filter((c) => c !== this.cb);
  }
}

const resize = (): void => {
  for (const cb of resizeCallbacks) cb();
};

beforeEach(() => {
  resizeCallbacks = [];
  reducedMotion = false;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal(
    "matchMedia",
    (query: string): MediaQueryList =>
      ({
        matches: reducedMotion && query.includes("reduce"),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList
  );
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function mount(s: FakeScroller, signal: number = 0) {
  const scrollRef = { current: s.el };
  const contentRef = { current: s.content };
  return renderHook(
    ({ sig }: { sig: number }) => useStickToBottom({ scrollRef, contentRef, signal: sig }),
    { initialProps: { sig: signal } }
  );
}

function scrollTo(el: HTMLElement, top: number): void {
  act(() => {
    el.scrollTop = top;
    el.dispatchEvent(new Event("scroll"));
  });
}

describe("useStickToBottom", () => {
  it("lands at the bottom, disables scroll anchoring, and follows content growth", () => {
    const s = fakeScroller(2000);
    const { result } = mount(s);
    expect(result.current.pinned).toBe(true);
    expect(distEl(s.el)).toBe(0);
    expect(s.el.style.overflowAnchor).toBe("none");
    s.setContent(2600);
    act(() => resize());
    expect(distEl(s.el)).toBe(0);
    expect(result.current.pinned).toBe(true);
  });

  it("a gesture scroll up unpins and re-enables scroll anchoring", () => {
    const s = fakeScroller(2000);
    const { result } = mount(s);
    act(() => {
      s.el.dispatchEvent(new Event("wheel"));
    });
    scrollTo(s.el, 500);
    expect(result.current.pinned).toBe(false);
    expect(s.el.style.overflowAnchor).toBe("");
    s.setContent(3000);
    act(() => resize());
    expect(s.el.scrollTop).toBe(500);
  });

  it("a non-gesture scroll up while pinned jumps back to the bottom", () => {
    const s = fakeScroller(2000);
    const { result } = mount(s);
    scrollTo(s.el, 800); // no wheel/touch/key/pointer gesture preceded it
    expect(result.current.pinned).toBe(true);
    expect(distEl(s.el)).toBe(0);
  });

  it("scrolling back within 32px of the bottom re-pins", () => {
    const s = fakeScroller(2000);
    const { result } = mount(s);
    act(() => {
      s.el.dispatchEvent(new Event("touchmove"));
    });
    scrollTo(s.el, 400);
    expect(result.current.pinned).toBe(false);
    scrollTo(s.el, 1500 - 20);
    expect(result.current.pinned).toBe(true);
    expect(s.el.style.overflowAnchor).toBe("none");
  });

  it("changing signal re-pins and jumps to the bottom", () => {
    const s = fakeScroller(2000);
    const { result, rerender } = mount(s, 0);
    act(() => {
      s.el.dispatchEvent(new Event("pointerdown"));
    });
    scrollTo(s.el, 0);
    act(() => {
      window.dispatchEvent(new Event("pointerup"));
    });
    expect(result.current.pinned).toBe(false);
    s.setContent(2400);
    rerender({ sig: 1 });
    expect(result.current.pinned).toBe(true);
    expect(distEl(s.el)).toBe(0);
  });

  it("an unchanged signal on re-render does not re-pin", () => {
    const s = fakeScroller(2000);
    const { result, rerender } = mount(s, 0);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp" }));
    });
    scrollTo(s.el, 300);
    rerender({ sig: 0 });
    expect(result.current.pinned).toBe(false);
    expect(s.el.scrollTop).toBe(300);
  });

  it("jump() scrolls to the bottom instantly under reduced motion", () => {
    reducedMotion = true;
    const s = fakeScroller(2000);
    const smooth = vi.fn();
    s.el.scrollTo = smooth;
    const { result } = mount(s);
    act(() => {
      s.el.dispatchEvent(new Event("wheel"));
    });
    scrollTo(s.el, 200);
    expect(result.current.pinned).toBe(false);
    act(() => result.current.jump());
    expect(result.current.pinned).toBe(true);
    expect(distEl(s.el)).toBe(0);
    expect(smooth).not.toHaveBeenCalled();
  });

  it("jump() smooth-scrolls to the bottom when motion is allowed", () => {
    const s = fakeScroller(2000);
    const smooth = vi.fn((opts: ScrollToOptions) => {
      s.el.scrollTop = opts.top ?? 0;
    });
    s.el.scrollTo = smooth as HTMLElement["scrollTo"];
    const { result } = mount(s);
    act(() => {
      s.el.dispatchEvent(new Event("wheel"));
    });
    scrollTo(s.el, 200);
    act(() => result.current.jump());
    expect(smooth).toHaveBeenCalledWith({ top: 2000, behavior: "smooth" });
    expect(result.current.pinned).toBe(true);
    expect(distEl(s.el)).toBe(0);
  });

  it("restores scroll anchoring on unmount", () => {
    const s = fakeScroller(2000);
    const { unmount } = mount(s);
    expect(s.el.style.overflowAnchor).toBe("none");
    unmount();
    expect(s.el.style.overflowAnchor).toBe("");
    expect(resizeCallbacks).toHaveLength(0);
  });
});
