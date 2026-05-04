/**
 * Shared test helpers for routes that wrap with `requireLicense`.
 *
 * Lives outside __tests__ so multiple test files can import it
 * without each picking it up as a test target. Not used in
 * production — the file's public API is the `setupLicenseTestFixture`
 * factory.
 *
 * Wire pattern in a route test:
 *
 *   import { setupLicenseTestFixture } from "@/lib/license/test-helpers";
 *
 *   const license = setupLicenseTestFixture();
 *
 *   beforeEach(async () => {
 *     await license.setup();           // generates keypair + stubs env
 *     // ... other test setup
 *   });
 *
 *   afterEach(async () => {
 *     await license.teardown();         // resets cache + unstubs env
 *     // ... other test teardown
 *   });
 *
 *   // In each test:
 *   const req = license.makeRequest("http://t/api/worlds", { method: "POST" });
 *   // → request automatically carries `X-MythX-License: <fixture-token>`
 *
 * The fixture re-keys per test (fresh keypair every `setup()` call) so
 * tests are isolated and don't share signing material.
 */

import { vi } from "vitest";

export interface LicenseTestFixture {
  /** Sign a fresh keypair, stub env, reset gate cache. Call in beforeEach. */
  setup(): Promise<void>;
  /** Reset gate cache + unstub env. Call in afterEach. */
  teardown(): Promise<void>;
  /** Build a Request with `X-MythX-License: <fixture-token>` attached. */
  makeRequest(url: string, init?: RequestInit): Request;
  /** The signed token for the current test. Set after `setup()`. */
  readonly token: string;
}

export function setupLicenseTestFixture(): LicenseTestFixture {
  let token = "";

  return {
    async setup() {
      const { generateKeypair, signLicense } = await import("@mythxengine/license-kit/sign");
      const kp = await generateKeypair();
      token = await signLicense(
        {
          id: "01900000-0000-7000-8000-test-fixture-",
          cust: "cus_test_fixture",
          iat: new Date().toISOString(),
          tier: "lifetime",
          updates_until: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          ck: "cs_test_fixture",
        },
        kp.privateKey
      );

      vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", kp.publicKey);

      // Reset the server-gate's cached public key so it picks up the
      // freshly-stubbed env var rather than a previous test's key.
      const { __resetServerGateCacheForTests } = await import("./server");
      __resetServerGateCacheForTests();
    },

    async teardown() {
      const { __resetServerGateCacheForTests } = await import("./server");
      __resetServerGateCacheForTests();
      // Note: the consumer's afterEach should also call vi.unstubAllEnvs()
      // — we don't unstub here because the caller often stubs additional
      // envs and a single unstubAll call is cleaner.
    },

    makeRequest(url: string, init?: RequestInit): Request {
      const headers = new Headers(init?.headers);
      // Only inject when setup() has been called (token is non-empty).
      // If token is "" it means setup() was skipped — injecting an empty
      // header would produce a "malformed" 402 instead of "missing_license",
      // which would mask bugs in the no-license path.
      if (!headers.has("X-MythX-License") && token) {
        headers.set("X-MythX-License", token);
      }
      return new Request(url, { ...init, headers });
    },

    get token() {
      return token;
    },
  };
}
