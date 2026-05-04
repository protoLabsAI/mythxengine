/**
 * status / activation / deactivation flow tests.
 *
 * Uses real signing + verification with a freshly-generated keypair —
 * no mocks of the crypto. Storage is the in-memory adapter so tests
 * stay isolated.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { generateKeypair, signLicense } from "./sign.js";
import { getLicenseStatus, activateLicense, deactivateLicense, isPaid } from "./status.js";
import { MemoryLicenseStorage, WebStorageLicenseStorage } from "./storage.js";
import { LicenseError, type LicensePayload } from "./types.js";

const examplePayload = (overrides: Partial<LicensePayload> = {}): LicensePayload => ({
  id: "01900000-0000-7000-8000-000000000001",
  cust: "cus_test_001",
  iat: "2026-05-03T12:00:00.000Z",
  tier: "lifetime",
  updates_until: "2027-05-03T12:00:00.000Z",
  ck: "cs_test_001",
  ...overrides,
});

let privateKey: string;
let publicKey: string;

beforeEach(async () => {
  ({ privateKey, publicKey } = await generateKeypair());
});

describe("getLicenseStatus", () => {
  it("returns demo when storage is empty", async () => {
    const storage = new MemoryLicenseStorage();
    const status = await getLicenseStatus({ storage, publicKey });
    expect(status).toMatchObject({
      tier: "demo",
      id: null,
      updatesUntil: null,
      expired: false,
      payload: null,
    });
  });

  it("returns lifetime status for a stored, valid token", async () => {
    const storage = new MemoryLicenseStorage();
    const payload = examplePayload();
    await storage.write(await signLicense(payload, privateKey));

    const status = await getLicenseStatus({ storage, publicKey });
    expect(status.tier).toBe("lifetime");
    expect(status.id).toBe(payload.id);
    expect(status.updatesUntil).toBe(payload.updates_until);
    expect(status.expired).toBe(false);
    expect(status.payload).toEqual(payload);
  });

  it("returns demo when the stored token was signed by another key", async () => {
    const storage = new MemoryLicenseStorage();
    const otherKp = await generateKeypair();
    await storage.write(await signLicense(examplePayload(), otherKp.privateKey));

    // Verifying against OUR public key fails — falls back to demo.
    const status = await getLicenseStatus({ storage, publicKey });
    expect(status.tier).toBe("demo");
  });

  it("returns demo when the stored token is malformed", async () => {
    const storage = new MemoryLicenseStorage();
    await storage.write("v1.garbage.garbage");

    const status = await getLicenseStatus({ storage, publicKey });
    expect(status.tier).toBe("demo");
  });

  it("returns demo when storage.read throws (logged, not bubbled)", async () => {
    const storage: MemoryLicenseStorage = new MemoryLicenseStorage();
    storage.read = async () => {
      throw new Error("keychain locked");
    };

    const status = await getLicenseStatus({ storage, publicKey });
    expect(status.tier).toBe("demo");
  });

  describe("expired flag", () => {
    it("is false when no buildDate is provided", async () => {
      const storage = new MemoryLicenseStorage();
      await storage.write(
        await signLicense(examplePayload({ updates_until: "2026-01-01T00:00:00.000Z" }), privateKey)
      );

      const status = await getLicenseStatus({ storage, publicKey });
      expect(status.expired).toBe(false);
    });

    it("is true when build date is after updates_until", async () => {
      const storage = new MemoryLicenseStorage();
      await storage.write(
        await signLicense(examplePayload({ updates_until: "2026-01-01T00:00:00.000Z" }), privateKey)
      );

      const status = await getLicenseStatus({
        storage,
        publicKey,
        buildDate: "2026-06-01T00:00:00.000Z",
      });
      expect(status.expired).toBe(true);
      // Tier stays lifetime — expired updates don't downgrade entitlement.
      expect(status.tier).toBe("lifetime");
    });

    it("is false when build date is before updates_until", async () => {
      const storage = new MemoryLicenseStorage();
      await storage.write(
        await signLicense(examplePayload({ updates_until: "2027-01-01T00:00:00.000Z" }), privateKey)
      );

      const status = await getLicenseStatus({
        storage,
        publicKey,
        buildDate: "2026-06-01T00:00:00.000Z",
      });
      expect(status.expired).toBe(false);
    });
  });
});

describe("activateLicense", () => {
  it("verifies + persists + returns the resolved status", async () => {
    const storage = new MemoryLicenseStorage();
    const token = await signLicense(examplePayload(), privateKey);

    const status = await activateLicense(token, { storage, publicKey });
    expect(status.tier).toBe("lifetime");

    // Stored and re-readable.
    expect(await storage.read()).toBe(token);
    const reread = await getLicenseStatus({ storage, publicKey });
    expect(reread.id).toBe(status.id);
  });

  it("throws LicenseError(MALFORMED) on a bad token + does NOT persist", async () => {
    const storage = new MemoryLicenseStorage();
    await storage.write("pre-existing-untouched-value");

    // Asserting on the specific error code (not just the class) so a
    // regression that flips the contract from MALFORMED → BAD_PAYLOAD
    // would break this test. The activation modal switches on this
    // code to render precise reason copy.
    let caught: unknown;
    try {
      await activateLicense("v1.garbage.garbage", { storage, publicKey });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LicenseError);
    expect((caught as LicenseError).code).toBe("MALFORMED");

    // Pre-existing value is intact — bad activation doesn't clobber storage.
    expect(await storage.read()).toBe("pre-existing-untouched-value");
  });
});

describe("deactivateLicense", () => {
  it("clears storage and returns demo status", async () => {
    const storage = new MemoryLicenseStorage();
    await storage.write(await signLicense(examplePayload(), privateKey));

    const after = await deactivateLicense({ storage });
    expect(after.tier).toBe("demo");
    expect(await storage.read()).toBeNull();
  });

  it("is idempotent — clearing an empty storage is fine", async () => {
    const storage = new MemoryLicenseStorage();
    const after = await deactivateLicense({ storage });
    expect(after.tier).toBe("demo");
  });
});

describe("isPaid", () => {
  it("is true for lifetime status", async () => {
    const storage = new MemoryLicenseStorage();
    await storage.write(await signLicense(examplePayload(), privateKey));
    const status = await getLicenseStatus({ storage, publicKey });
    expect(isPaid(status)).toBe(true);
  });

  it("is false for demo status", async () => {
    const storage = new MemoryLicenseStorage();
    const status = await getLicenseStatus({ storage, publicKey });
    expect(isPaid(status)).toBe(false);
  });

  it("stays true for expired-updates lifetime (entitlement preserved)", async () => {
    const storage = new MemoryLicenseStorage();
    await storage.write(
      await signLicense(examplePayload({ updates_until: "2026-01-01T00:00:00.000Z" }), privateKey)
    );
    const status = await getLicenseStatus({
      storage,
      publicKey,
      buildDate: "2026-06-01T00:00:00.000Z",
    });
    expect(status.expired).toBe(true);
    expect(isPaid(status)).toBe(true);
  });
});

describe("WebStorageLicenseStorage", () => {
  it("round-trips a token through a Storage-API mock", async () => {
    const map = new Map<string, string>();
    // Seed an unrelated entry so we'd catch a bug where adapter.clear()
    // calls storage.clear() instead of storage.removeItem(key) — the
    // adapter is supposed to scope its operations to its own key only.
    map.set("unrelated.key", "must-survive-adapter.clear");

    const fakeStorage: Storage = {
      get length() {
        return map.size;
      },
      clear() {
        map.clear();
      },
      getItem(key) {
        return map.get(key) ?? null;
      },
      key(index) {
        return Array.from(map.keys())[index] ?? null;
      },
      removeItem(key) {
        map.delete(key);
      },
      setItem(key, value) {
        map.set(key, value);
      },
    };
    const adapter = new WebStorageLicenseStorage(fakeStorage, "test.license");

    expect(await adapter.read()).toBeNull();
    await adapter.write("v1.payload.sig");
    expect(map.get("test.license")).toBe("v1.payload.sig");
    expect(await adapter.read()).toBe("v1.payload.sig");
    await adapter.clear();
    expect(map.has("test.license")).toBe(false);
    expect(await adapter.read()).toBeNull();
    // The unrelated entry is untouched — adapter.clear() didn't nuke
    // the whole storage.
    expect(map.get("unrelated.key")).toBe("must-survive-adapter.clear");
  });
});
