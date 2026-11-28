/**
 * ImageGenClient — standalone session id bootstrap, reset, and the
 * generator surface it hands to ImageGenCompact (#989).
 *
 * The client has no error state of its own: generation errors come from
 * useImageGen and are passed through to ImageGenCompact, which is what the
 * last test asserts. Its "Preparing..." placeholder renders only before
 * the mount effect assigns a session id, which happens synchronously
 * inside render() here, so the tests cover the states a user can observe
 * after mount.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { useImageGen } from "@/hooks/useImageGen";
import type { ImageGenCompactProps } from "@/components/imagegen";
import { ImageGenClient } from "../ImageGenClient";

type ImageGenState = ReturnType<typeof useImageGen>;

const hook = vi.hoisted(() => ({
  sessionIds: [] as string[],
  overrides: {} as Partial<ImageGenState>,
}));

function hookState(): ImageGenState {
  return {
    progress: { phase: "idle", step: 0, totalSteps: 4, progress: 0, message: "Ready" },
    result: null,
    error: null,
    isGenerating: false,
    connectionState: "connected",
    isConnected: true,
    generate: vi.fn(),
    cancel: vi.fn(),
    reset: vi.fn(),
    ...hook.overrides,
  } as ImageGenState;
}

vi.mock("@/hooks/useImageGen", () => ({
  useImageGen: (sessionId: string) => {
    hook.sessionIds.push(sessionId);
    return hookState();
  },
}));

vi.mock("@/components/imagegen", () => ({
  ImageGenCompact: ({ error, isGenerating, isConnected, progress }: ImageGenCompactProps) => (
    <div data-testid="imagegen-compact">
      <span>{isConnected ? "connected" : "disconnected"}</span>
      <span>{isGenerating ? "generating" : "idle"}</span>
      <span>{progress.message}</span>
      {error && <span role="alert">{error.error}</span>}
    </div>
  ),
}));

vi.mock("@/components/layouts", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AppBar: ({ actions }: { actions?: React.ReactNode }) => <header>{actions}</header>,
}));

vi.mock("@/components/settings", () => ({
  ConfigSetupGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const STORED = "imagegen-11111111-2222-4333-8444-555555555555";
const ID_PATTERN = /^imagegen-[0-9a-f-]{36}$/i;

beforeEach(() => {
  localStorage.clear();
  hook.sessionIds = [];
  hook.overrides = {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ImageGenClient", () => {
  it("reuses a valid stored standalone session id", () => {
    localStorage.setItem("imagegen-session", STORED);
    render(<ImageGenClient />);

    expect(screen.getByTestId("imagegen-compact")).toBeInTheDocument();
    expect(screen.queryByText("Preparing...")).not.toBeInTheDocument();
    expect(hook.sessionIds.at(-1)).toBe(STORED);
    expect(localStorage.getItem("imagegen-session")).toBe(STORED);
  });

  it("mints and stores a fresh id when the stored one is not a standalone id", () => {
    localStorage.setItem("imagegen-session", "some-game-session");
    render(<ImageGenClient />);

    const id = hook.sessionIds.at(-1);
    expect(id).toMatch(ID_PATTERN);
    expect(localStorage.getItem("imagegen-session")).toBe(id);
  });

  it("Reset swaps in a new session id", () => {
    localStorage.setItem("imagegen-session", STORED);
    render(<ImageGenClient />);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    const id = hook.sessionIds.at(-1);
    expect(id).toMatch(ID_PATTERN);
    expect(id).not.toBe(STORED);
    expect(localStorage.getItem("imagegen-session")).toBe(id);
  });

  it("passes generating and error state from useImageGen through to the generator", () => {
    hook.overrides = {
      isGenerating: true,
      error: { requestId: "req-1", error: "Image provider unreachable", code: "GPU_ERROR" },
      connectionState: "disconnected",
      isConnected: false,
    };
    render(<ImageGenClient />);

    expect(screen.getByText("generating")).toBeInTheDocument();
    expect(screen.getByText("disconnected")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Image provider unreachable");
  });
});
