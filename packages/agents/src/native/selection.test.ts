import { describe, expect, it } from "vitest";
import {
  NativeCandidateSchema,
  NativeSelectionSchema,
  NativeVerificationContextSchema,
  NativeVerificationEvidenceSchema,
  TextRoleSelectionSchema,
  nativeOperationStatus,
  preselectNativeRuntime,
  resolveTextRoleSelection,
  type NativeCandidate,
  type NativeSelection,
  type NativeVerificationContext,
} from "./selection.js";

const claude: NativeSelection = {
  kind: "native",
  provider: "claude-cli",
  runtimeId: "claude-local",
  model: { kind: "provider-default" },
};
const codex: NativeSelection = { ...claude, provider: "codex", runtimeId: "codex-local" };
const candidates: NativeCandidate[] = [claude, codex].map(({ provider, runtimeId }) => ({
  provider,
  runtimeId,
  availability: "available",
}));
const context: NativeVerificationContext = { selection: claude, revision: "host-revision-1" };
const evidence = NativeVerificationEvidenceSchema.parse({
  context,
  verifiedAt: "2026-09-06T12:00:00Z",
  passed: ["text", "structured", "tools"],
});

describe("strict native contracts", () => {
  it.each(["claude-cli", "codex"])("defaults %s to runtime-owned model choice", (provider) => {
    const parsed = NativeSelectionSchema.parse({ kind: "native", provider, runtimeId: "local" });
    expect(parsed.model).toEqual({ kind: "provider-default" });
  });

  it.each(["apiKey", "authToken", "oauthSource", "cwd", "env", "executable", "profilePath"])(
    "rejects unauthorized field %s rather than stripping it",
    (key) => {
      expect(NativeSelectionSchema.safeParse({ ...claude, [key]: "not-allowed" }).success).toBe(
        false
      );
    }
  );

  it.each(["", "/usr/bin/claude", "../profile", "local profile"])(
    "rejects non-registry runtime reference %j",
    (runtimeId) => {
      expect(NativeSelectionSchema.safeParse({ ...claude, runtimeId }).success).toBe(false);
    }
  );

  it("keeps explicit model IDs and rejects empty or mixed default selectors", () => {
    const model = { kind: "explicit", modelId: "operator-selected-model" };
    expect(NativeSelectionSchema.parse({ ...claude, model }).model).toEqual(model);
    for (const invalid of [
      { kind: "explicit", modelId: " " },
      { kind: "provider-default", modelId: "not-a-default" },
      { kind: "latest" },
    ]) {
      expect(NativeSelectionSchema.safeParse({ ...claude, model: invalid }).success).toBe(false);
    }
  });

  it("does not treat discovery as verification or accept unknown providers", () => {
    expect(
      NativeCandidateSchema.safeParse({ ...candidates[0], availability: "ready" }).success
    ).toBe(false);
    expect(NativeSelectionSchema.safeParse({ ...claude, provider: "gateway" }).success).toBe(false);
  });

  it("rejects unknown fields in API references and verification metadata", () => {
    expect(
      TextRoleSelectionSchema.safeParse({
        kind: "api",
        connectionId: "api-local",
        modelId: "api-model",
        apiKey: "not-allowed",
      }).success
    ).toBe(false);
    expect(NativeVerificationContextSchema.safeParse({ ...context, authToken: "no" }).success).toBe(
      false
    );
    expect(NativeVerificationEvidenceSchema.safeParse({ ...evidence, stderr: "no" }).success).toBe(
      false
    );
    expect(NativeVerificationEvidenceSchema.safeParse({ ...evidence, passed: [] }).success).toBe(
      false
    );
    expect(
      NativeVerificationEvidenceSchema.safeParse({ ...evidence, passed: ["text", "text"] }).success
    ).toBe(false);
    expect(
      NativeVerificationEvidenceSchema.safeParse({ ...evidence, verifiedAt: "yesterday" }).success
    ).toBe(false);
  });
});

describe("deterministic selection (no fallback)", () => {
  it("leaves neither-installed unselected", () => {
    expect(preselectNativeRuntime([])).toEqual({ kind: "none" });
  });

  it.each(["not-installed", "signed-out", "unsupported", "checking", "failed"] as const)(
    "does not suggest a %s runtime",
    (availability) => {
      expect(preselectNativeRuntime([{ ...candidates[0]!, availability }])).toEqual({
        kind: "none",
      });
    }
  );

  it.each([0, 1])("suggests a single available runtime %i with provider default", (index) => {
    expect(preselectNativeRuntime([candidates[index]!])).toEqual({
      kind: "suggested",
      selection: [claude, codex][index],
    });
  });

  it("requires choice for both regardless of discovery order", () => {
    for (const ordered of [candidates, [...candidates].reverse()]) {
      expect(preselectNativeRuntime(ordered)).toEqual({ kind: "choose", candidates: ordered });
    }
  });

  it("requires choice between profiles of the same provider too", () => {
    const profiles = [candidates[0]!, { ...candidates[0]!, runtimeId: "claude-other" }];
    expect(preselectNativeRuntime(profiles).kind).toBe("choose");
  });

  it("preserves saved missing or failed choice instead of switching accounts", () => {
    expect(preselectNativeRuntime([candidates[1]!], claude)).toEqual({
      kind: "saved",
      selection: claude,
    });
    expect(preselectNativeRuntime([], claude)).toEqual({ kind: "saved", selection: claude });
  });

  it("inherits only unassigned roles and preserves explicit API/native selections", () => {
    const api = TextRoleSelectionSchema.parse({
      kind: "api",
      connectionId: "existing-api",
      modelId: "existing-model",
    });
    expect(resolveTextRoleSelection(api, claude)).toBe(api);
    expect(resolveTextRoleSelection(codex, claude)).toBe(codex);
    expect(resolveTextRoleSelection(undefined, claude)).toBe(claude);
    expect(resolveTextRoleSelection(undefined, undefined)).toBeUndefined();
  });
});

describe("operation-scoped readiness", () => {
  it("requires evidence for the exact operation", () => {
    expect(nativeOperationStatus("available", context, "text")).toBe("available");
    const textOnly = { ...evidence, passed: ["text" as const] };
    expect(nativeOperationStatus("available", context, "text", textOnly)).toBe("ready");
    expect(nativeOperationStatus("available", context, "structured", textOnly)).toBe("available");
    expect(nativeOperationStatus("available", context, "tools", textOnly)).toBe("available");
    expect(nativeOperationStatus("available", context, "tools", evidence)).toBe("ready");
  });

  it.each(["not-installed", "signed-out", "unsupported", "checking", "failed"] as const)(
    "never overrides current %s with old evidence",
    (availability) => {
      expect(nativeOperationStatus(availability, context, "text", evidence)).toBe(availability);
    }
  );

  it.each([
    { ...context, revision: "changed-path-auth-or-capability" },
    { ...context, selection: codex },
    { ...context, selection: { ...claude, runtimeId: "different-profile" } },
    {
      ...context,
      selection: { ...claude, model: { kind: "explicit" as const, modelId: "model-other" } },
    },
  ])("invalidates mismatched context %j", (changed) => {
    expect(nativeOperationStatus("available", changed, "text", evidence)).toBe("available");
  });

  it("compares explicit model IDs, not just selector kind", () => {
    const selected = {
      ...context,
      selection: { ...claude, model: { kind: "explicit" as const, modelId: "one" } },
    };
    const proof = { ...evidence, context: selected };
    expect(nativeOperationStatus("available", selected, "text", proof)).toBe("ready");
    const changed = {
      ...selected,
      selection: { ...selected.selection, model: { kind: "explicit" as const, modelId: "two" } },
    };
    expect(nativeOperationStatus("available", changed, "text", proof)).toBe("available");
  });
});
