// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import JoinPage from "../page";

const nav = vi.hoisted(() => ({
  // Next's redirect() never returns: it throws a NEXT_REDIRECT error that the
  // framework catches. Throwing here keeps the page from rendering past it.
  redirect: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
vi.mock("next/navigation", () => ({ redirect: nav.redirect }));

const flagState = vi.hoisted(() => ({ flags: { multiplayer: false } }));
vi.mock("@/lib/flags", () => flagState);

vi.mock("@/components/multiplayer/JoinSession", () => ({
  JoinSession: (props: {
    initialJoinCode?: string;
    targetPlayerId?: string;
    autoNavigate?: boolean;
  }) => (
    <div data-testid="join-session">
      <span data-testid="initial-join-code">{String(props.initialJoinCode)}</span>
      <span data-testid="target-player-id">{String(props.targetPlayerId)}</span>
      <span data-testid="auto-navigate">{String(props.autoNavigate)}</span>
    </div>
  ),
}));

beforeEach(() => {
  nav.redirect.mockClear();
  flagState.flags.multiplayer = false;
});

afterEach(() => {
  cleanup();
});

it("redirects to /play and renders no JoinSession when multiplayer is off", async () => {
  await expect(
    JoinPage({ searchParams: Promise.resolve({ code: "AB3X7Y", playerId: "player-1" }) })
  ).rejects.toThrow("NEXT_REDIRECT:/play");

  expect(nav.redirect).toHaveBeenCalledTimes(1);
  expect(nav.redirect).toHaveBeenCalledWith("/play");
  expect(screen.queryByTestId("join-session")).not.toBeInTheDocument();
});

it("passes ?code and ?playerId through to JoinSession with autoNavigate", async () => {
  flagState.flags.multiplayer = true;

  const element = await JoinPage({
    searchParams: Promise.resolve({ code: "AB3X7Y", playerId: "player-1" }),
  });
  render(element);

  expect(nav.redirect).not.toHaveBeenCalled();
  expect(screen.getByTestId("join-session")).toBeInTheDocument();
  expect(screen.getByTestId("initial-join-code")).toHaveTextContent("AB3X7Y");
  expect(screen.getByTestId("target-player-id")).toHaveTextContent("player-1");
  expect(screen.getByTestId("auto-navigate")).toHaveTextContent("true");
});

it("passes undefined for both when the URL carries no params", async () => {
  flagState.flags.multiplayer = true;

  const element = await JoinPage({ searchParams: Promise.resolve({}) });
  render(element);

  expect(nav.redirect).not.toHaveBeenCalled();
  expect(screen.getByTestId("initial-join-code")).toHaveTextContent("undefined");
  expect(screen.getByTestId("target-player-id")).toHaveTextContent("undefined");
  expect(screen.getByTestId("auto-navigate")).toHaveTextContent("true");
});
