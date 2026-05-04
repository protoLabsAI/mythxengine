/**
 * Tests for the useLicense React binding around the kit.
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { MemoryLicenseStorage } from "@mythxengine/license-kit/storage";
import { generateKeypair, signLicense } from "@mythxengine/license-kit/sign";

import {
  useLicense,
  activateLicense,
  deactivateLicense,
  refreshLicense,
  __resetLicenseCacheForTests,
} from "../useLicense";
import { __setLicenseStorageForTests, __setPublicKeyForTests } from "@/lib/license/client";

const examplePayload = (overrides: Record<string, unknown> = {}) => ({
  id: "01900000-0000-7000-8000-000000000001",
  cust: "cus_test_001",
  iat: "2026-05-03T12:00:00.000Z",
  tier: "lifetime" as const,
  updates_until: "2027-05-03T12:00:00.000Z",
  ck: "cs_test_001",
  ...overrides,
});

let storage: MemoryLicenseStorage;
let publicKey: string;
let privateKey: string;

beforeEach(async () => {
  ({ publicKey, privateKey } = await generateKeypair());
  storage = new MemoryLicenseStorage();
  __setLicenseStorageForTests(storage);
  __setPublicKeyForTests(publicKey);
  __resetLicenseCacheForTests();
});

afterEach(() => {
  __setLicenseStorageForTests(null);
  __setPublicKeyForTests(null);
  __resetLicenseCacheForTests();
  vi.restoreAllMocks();
});

describe("useLicense", () => {
  it("starts in demo, refreshes to lifetime when storage already has a token", async () => {
    await storage.write(await signLicense(examplePayload(), privateKey));

    const { result } = renderHook(() => useLicense());
    // First synchronous render — cache is still demo.
    expect(result.current.tier).toBe("demo");

    // Effect kicks off refresh; wait for the lifetime status to land.
    await waitFor(() => expect(result.current.tier).toBe("lifetime"));
    expect(result.current.id).toBe(examplePayload().id);
  });

  it("stays demo when storage is empty", async () => {
    const { result } = renderHook(() => useLicense());
    await waitFor(() => expect(result.current.tier).toBe("demo"));
    expect(result.current.id).toBeNull();
  });

  it("notifies subscribers after activateLicense", async () => {
    const { result } = renderHook(() => useLicense());
    await waitFor(() => expect(result.current.tier).toBe("demo"));

    const token = await signLicense(examplePayload(), privateKey);
    await act(async () => {
      await activateLicense(token);
    });

    expect(result.current.tier).toBe("lifetime");
    expect(result.current.id).toBe(examplePayload().id);
  });

  it("notifies subscribers after deactivateLicense", async () => {
    await storage.write(await signLicense(examplePayload(), privateKey));
    const { result } = renderHook(() => useLicense());
    await waitFor(() => expect(result.current.tier).toBe("lifetime"));

    await act(async () => {
      await deactivateLicense();
    });

    expect(result.current.tier).toBe("demo");
    expect(await storage.read()).toBeNull();
  });

  it("does not re-render when refresh resolves to the same status", async () => {
    await storage.write(await signLicense(examplePayload(), privateKey));
    let renderCount = 0;
    const { result } = renderHook(() => {
      renderCount++;
      return useLicense();
    });
    await waitFor(() => expect(result.current.tier).toBe("lifetime"));
    const stable = renderCount;

    await act(async () => {
      await refreshLicense();
    });

    // No extra render — id + expired didn't change, the cache stays
    // referentially stable, useSyncExternalStore doesn't fire.
    expect(renderCount).toBe(stable);
  });
});
