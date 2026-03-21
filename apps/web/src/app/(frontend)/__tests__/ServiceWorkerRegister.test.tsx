// @vitest-environment jsdom
import React from "react";
import { render, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerRegister } from "../ServiceWorkerRegister";

// jsdom does not provide navigator.serviceWorker — set up a mock container
const mockRegister = vi.fn();

describe("ServiceWorkerRegister", () => {
  beforeEach(() => {
    mockRegister.mockReset();
    mockRegister.mockResolvedValue({} as ServiceWorkerRegistration);
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: mockRegister },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("should register service worker with correct path and scope", async () => {
    mockRegister.mockResolvedValue({} as ServiceWorkerRegistration);

    render(<ServiceWorkerRegister />);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
      expect(mockRegister).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    });
  });

  it("should silently catch registration errors", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockRegister.mockRejectedValue(new Error("SW error"));

    render(<ServiceWorkerRegister />);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalled();
    });

    expect(consoleErrorSpy).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it("should not register when navigator is undefined (SSR safety)", () => {
    const originalNavigator = global.navigator;

    Object.defineProperty(global, "navigator", {
      value: undefined,
      configurable: true,
    });

    render(<ServiceWorkerRegister />);

    expect(mockRegister).not.toHaveBeenCalled();

    Object.defineProperty(global, "navigator", {
      value: originalNavigator,
      configurable: true,
    });
  });

  it("should not register when serviceWorker API is missing", () => {
    // Remove the serviceWorker property entirely so 'serviceWorker' in navigator is false
    const descriptor = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
    // Temporarily replace with a getter that returns undefined, making property absent from 'in' check
    // by deleting and re-adding without it being enumerable
    const navProto = Object.getPrototypeOf(navigator);
    const protoDescriptor = Object.getOwnPropertyDescriptor(navProto, "serviceWorker");

    // Delete from prototype chain temporarily
    if (protoDescriptor) {
      delete (navProto as unknown as Record<string, unknown>).serviceWorker;
    }
    // Also delete own property
    if (descriptor) {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    }

    render(<ServiceWorkerRegister />);

    expect(mockRegister).not.toHaveBeenCalled();

    // Restore
    if (descriptor) {
      Object.defineProperty(navigator, "serviceWorker", descriptor);
    }
    if (protoDescriptor) {
      Object.defineProperty(navProto, "serviceWorker", protoDescriptor);
    }
  });

  it("should register only once on component mount (empty dependency array)", async () => {
    mockRegister.mockResolvedValue({} as ServiceWorkerRegistration);

    const { rerender } = render(<ServiceWorkerRegister />);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledTimes(1);
    });

    rerender(<ServiceWorkerRegister />);

    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  it("should render null (no visible DOM)", () => {
    const { container } = render(<ServiceWorkerRegister />);

    expect(container.firstChild).toBeNull();
  });
});
