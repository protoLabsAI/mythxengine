// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeSetup } from "../NativeSetup";

const mocks = vi.hoisted(() => ({
  pair: vi.fn(),
  desktop: vi.fn(),
  clear: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@/lib/native-control", () => ({ createNativeControlClient: () => mocks }));
vi.mock("@/lib/license/tauri-keychain", () => ({ getTauriInvoke: () => mocks.invoke() }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.invoke.mockReturnValue(null);
  mocks.pair.mockResolvedValue({ runtimes: [] });
  mocks.desktop.mockResolvedValue({ runtimes: [] });
});
afterEach(cleanup);

describe("human-gated native setup", () => {
  it("does not automatically pair or invoke a runtime", () => {
    render(<NativeSetup />);
    expect(screen.getByText("Not paired. Native execution is disabled.")).toBeTruthy();
    expect(mocks.pair).not.toHaveBeenCalled();
    expect(mocks.desktop).not.toHaveBeenCalled();
  });
  it("clears the password field immediately and only displays safe status", async () => {
    render(<NativeSetup />);
    const input = screen.getByLabelText("One-time pairing code") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "p".repeat(43) } });
    fireEvent.submit(input.form!);
    expect(input.value).toBe("");
    expect(mocks.pair).toHaveBeenCalledWith("p".repeat(43));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("none admitted"));
    expect(screen.getByRole("status").textContent).toContain("Last check:");
  });
  it("sanitizes failures and clears connection ownership on pagehide/unmount", async () => {
    mocks.pair.mockRejectedValue(new Error("private raw credential"));
    const view = render(<NativeSetup />);
    const input = screen.getByLabelText("One-time pairing code") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "p".repeat(43) } });
    fireEvent.submit(input.form!);
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Could not pair"));
    expect(screen.queryByText(/private raw/)).toBeNull();
    fireEvent.change(input, { target: { value: "unsubmitted secret" } });
    fireEvent(window, new Event("pagehide"));
    expect(input.value).toBe("");
    expect(mocks.clear).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(mocks.clear).toHaveBeenCalledTimes(2);
  });
  it("offers explicit desktop IPC only inside the desktop surface", async () => {
    mocks.invoke.mockReturnValue(vi.fn());
    render(<NativeSetup />);
    fireEvent.click(screen.getByRole("button", { name: "Connect desktop control" }));
    await waitFor(() => expect(mocks.desktop).toHaveBeenCalledTimes(1));
    expect(screen.queryByLabelText("One-time pairing code")).toBeNull();
  });
});
