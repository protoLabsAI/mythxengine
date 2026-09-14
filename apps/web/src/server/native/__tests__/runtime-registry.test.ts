// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createNativeRuntimeRegistry } from "../runtime-registry";

const launch = "l".repeat(32);
const runtime = {
  profileKey: "synthetic-canonical-profile",
  provider: "codex" as const,
  executable: "/synthetic/bin/codex",
  cwd: "/synthetic/work",
  env: { HOME: "/synthetic/home" },
};
describe("host-owned native runtime registry", () => {
  it("rejects invalid launch scope", () => {
    expect(() => createNativeRuntimeRegistry("invalid launch")).toThrow("Invalid native launch");
  });
  it("starts empty and cannot advertise native execution", () => {
    expect(createNativeRuntimeRegistry(launch).status()).toEqual({
      launchId: launch,
      nativeExecution: "disabled",
      runtimes: [],
    });
  });

  it("mints opaque unique IDs and keeps launch options out of descriptors", () => {
    const registry = createNativeRuntimeRegistry(launch);
    const id = registry.register(runtime);
    expect(registry.register(runtime)).toBe(id);
    expect(() => registry.register({ ...runtime, executable: "/changed/codex" })).toThrow(
      "identity changed"
    );
    const other = registry.register({ ...runtime, profileKey: "another-profile" });
    expect(id).not.toBe(other);
    const descriptor = registry.status().runtimes[0];
    expect(descriptor).toEqual({
      runtimeId: id,
      profileId: expect.any(String),
      provider: "codex",
      availability: "unsupported",
    });
    expect(descriptor.profileId).not.toBe(id);
    expect(JSON.stringify(registry.status())).not.toContain("synthetic");
    expect(registry.resolve(id)?.executable).toBe(runtime.executable);
    expect(createNativeRuntimeRegistry("o".repeat(32)).resolve(id)).toBeUndefined();
  });

  it("copies and freezes host configuration", () => {
    const registry = createNativeRuntimeRegistry(launch);
    const input = { ...runtime, env: { ...runtime.env } };
    const id = registry.register(input);
    input.env.HOME = "/changed";
    expect(registry.resolve(id)?.env.HOME).toBe("/synthetic/home");
    expect(Object.isFrozen(registry.resolve(id))).toBe(true);
    expect(Object.isFrozen(registry.resolve(id)?.env)).toBe(true);
  });

  it.each(["MYTHX_NATIVE_CAPABILITY", "MYTHX_PAIRING_CODE", "OPENAI_API_KEY", "NODE_OPTIONS"])(
    "rejects unauthorized environment variable %s",
    (key) => {
      expect(() =>
        createNativeRuntimeRegistry(launch).register({
          ...runtime,
          env: { ...runtime.env, [key]: "private" },
        })
      ).toThrow(/^Invalid host runtime$/);
    }
  );

  it("rejects relative paths and bounds registry growth", () => {
    const registry = createNativeRuntimeRegistry(launch);
    expect(() => registry.register({ ...runtime, executable: "codex" })).toThrow("Invalid");
    for (let n = 0; n < 32; n++) registry.register({ ...runtime, profileKey: `profile-${n}` });
    expect(() => registry.register(runtime)).toThrow("unavailable");
  });

  it("revokes all records and refuses further admission", () => {
    const registry = createNativeRuntimeRegistry(launch);
    const id = registry.register(runtime);
    registry.revoke();
    expect(registry.resolve(id)).toBeUndefined();
    expect(() => registry.status()).toThrow("unavailable");
    expect(() => registry.register(runtime)).toThrow("unavailable");
  });
});
