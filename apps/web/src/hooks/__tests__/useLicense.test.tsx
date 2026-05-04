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

  it("re-renders when the same id is renewed with a later updates_until", async () => {
    // Customer activated, then later re-activated against a renewed
    // token (same license id, extended updates_until). The cache must
    // notice the change — earlier the dirty-check only looked at id +
    // expired, which silently swallowed renewals.
    await storage.write(await signLicense(examplePayload(), privateKey));
    const { result } = renderHook(() => useLicense());
    await waitFor(() => expect(result.current.tier).toBe("lifetime"));
    expect(result.current.updatesUntil).toBe("2027-05-03T12:00:00.000Z");

    // Same id, later updates_until. URL-scheme handler lands the new
    // token via storage write, then the focus refresh picks it up.
    const renewed = await signLicense(
      examplePayload({ updates_until: "2028-05-03T12:00:00.000Z" }),
      privateKey
    );
    await storage.write(renewed);

    await act(async () => {
      await refreshLicense();
    });

    await waitFor(() => expect(result.current.updatesUntil).toBe("2028-05-03T12:00:00.000Z"));
  });

  it("does not surface unhandled rejection when statusOpts throws synchronously on mount", async () => {
    // Regression for the singleton init's mount refresh: a malformed
    // env (e.g. NEXT_PUBLIC_LICENSE_PUBLIC_KEY not 64 hex chars) causes
    // getLicensePublicKey() to throw synchronously inside statusOpts(),
    // which makes refreshLicense() reject before its body awaits
    // anything. Without the safe wrapper the void call would bubble
    // up as an unhandled rejection on every mount.
    //
    // We force the throw by stubbing the public-key getter through the
    // existing test override but with a sentinel that our spy treats as
    // "throw on read" — the cleanest way to simulate the malformed env
    // without mocking the entire client module.
    __setPublicKeyForTests("BAD_KEY_NOT_HEX"); // bypasses the format guard via override
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    // Make the override path itself throw to mirror the env-getter's
    // behavior (the override skips Zod, so we simulate via a spy).
    const spy = vi
      .spyOn(await import("@/lib/license/client"), "getLicensePublicKey")
      .mockImplementation(() => {
        throw new Error("NEXT_PUBLIC_LICENSE_PUBLIC_KEY is malformed");
      });

    const unhandled: unknown[] = [];
    const onUnhandled = (e: PromiseRejectionEvent) => {
      unhandled.push(e.reason);
      e.preventDefault();
    };
    window.addEventListener("unhandledrejection", onUnhandled);

    try {
      const { result } = renderHook(() => useLicense());
      // Cache stays at demo; no unhandled rejection bubbles up.
      expect(result.current.tier).toBe("demo");
      // Let any pending microtasks settle.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(unhandled).toHaveLength(0);
    } finally {
      window.removeEventListener("unhandledrejection", onUnhandled);
      spy.mockRestore();
    }
  });

  it("a failed activate doesn't invalidate an in-flight refresh's result", async () => {
    // The seq-guard correctness case: refresh issues seq=N, then a
    // bogus activate fires (issues seq=N+1 but throws on bad
    // signature). With the OLD writeSeq guard (issued counter doubled
    // as the comparator), refresh's commit(N) would be dropped because
    // N < N+1=writeSeq, even though no newer state ever committed —
    // leaving the user's valid stored license stuck at demo.
    //
    // The fix splits issuedSeq (advances on claim) from committedSeq
    // (advances only on actual commit). commit() compares against
    // committedSeq, so a failed activate doesn't poison earlier
    // operations.
    await storage.write(await signLicense(examplePayload(), privateKey));
    const { result } = renderHook(() => useLicense());
    // Wait for demo first render; the mount-effect refresh will fire.
    expect(result.current.tier).toBe("demo");

    // Now race: a refresh that will resolve to lifetime, and a bogus
    // activate that will throw on bad signature. The activate's
    // nextSeq() advances issuedSeq past refresh's, but its commit
    // never runs because kitActivate throws — so committedSeq stays
    // at refresh's seq when refresh's commit lands.
    const refreshPromise = refreshLicense();
    const activatePromise = activateLicense("not-a-real-token").catch(() => "rejected");

    await act(async () => {
      await Promise.all([refreshPromise, activatePromise]);
    });

    // Refresh's lifetime result must have stuck. Pre-fix this would
    // have been silently dropped (committedSeq would be the failed
    // activate's seq) and the user stayed in demo.
    await waitFor(() => expect(result.current.tier).toBe("lifetime"));
    expect(result.current.id).toBe(examplePayload().id);
  });

  it("does not let an out-of-order refresh clobber a fresh activate", async () => {
    // Race: refresh starts on empty storage and returns demo, but its
    // commit microtask hasn't run yet. Activate fires, captures a
    // higher seq, writes + commits lifetime. The refresh then resumes
    // and tries to commit its stale demo result — the writeSeq guard
    // must drop it.
    //
    // We stall storage.read so the refresh observably sits between
    // "captured seq" and "computed result" while activate runs. The
    // stall makes the ordering deterministic across CI vs local.
    const realRead = storage.read.bind(storage);
    let pendingResolve: ((v: string | null) => void) | null = null;
    vi.spyOn(storage, "read").mockImplementation(() => {
      // First call after mount-effect refresh is the one we want to
      // stall. Subsequent calls (activate's verify path doesn't read,
      // and we never trigger another refresh) pass through.
      if (pendingResolve === null) {
        return new Promise<string | null>((resolve) => {
          pendingResolve = resolve;
        });
      }
      return realRead();
    });

    const { result } = renderHook(() => useLicense());
    // The mount-effect refresh is parked on the stalled read. Resolve
    // it to demo and clear the spy hook so the next refresh stalls.
    await waitFor(() => expect(pendingResolve).not.toBeNull());
    const firstResolver = pendingResolve!;
    pendingResolve = null; // arm for the next refresh
    firstResolver(null);
    await waitFor(() => expect(result.current.tier).toBe("demo"));

    // Kick off a stale refresh — it'll park on the second stalled read.
    const slowRefresh = refreshLicense();
    await waitFor(() => expect(pendingResolve).not.toBeNull());

    // Activate during the stall. It uses storage.write (not read), so
    // it doesn't hit the spy and completes promptly. Its commit lands
    // with a higher seq than the parked refresh.
    const token = await signLicense(examplePayload(), privateKey);
    await act(async () => {
      await activateLicense(token);
    });
    expect(result.current.tier).toBe("lifetime");

    // Release the stale refresh with `null` (empty storage view from
    // its perspective). It computes demo, attempts to commit, but its
    // captured seq is older than activate's — guard drops the write.
    pendingResolve!(null);
    await act(async () => {
      await slowRefresh;
    });

    expect(result.current.tier).toBe("lifetime");
    expect(result.current.id).toBe(examplePayload().id);
  });
});
