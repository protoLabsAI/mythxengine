import { stat } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  assessClaudeIsolation,
  CLAUDE_ISOLATION_CASES,
  type ClaudeIsolationReport,
  type ClaudeIsolationTarget,
} from "../claude-isolation.js";
import {
  claudeHostileFixtureFiles,
  CLAUDE_FIXTURE_MARKERS,
  runClaudeIsolationFixture,
} from "./claude-isolation-fixtures.js";

const target: ClaudeIsolationTarget = {
  context: {
    selection: {
      kind: "native",
      provider: "claude-cli",
      runtimeId: "fixture-runtime",
      model: { kind: "provider-default" },
    },
    revision: "fixture-revision-1",
  },
  executableSha256: "a".repeat(64),
  version: "2.1.263",
  candidatePolicyId: "fixture-policy-1",
};
function complete(): ClaudeIsolationReport {
  return {
    target,
    source: "operator-authenticated",
    cases: CLAUDE_ISOLATION_CASES.map((id) => ({ id, positiveControl: true, outcome: "expected" })),
    inventoryObserved: true,
    terminalObserved: true,
    cleanupComplete: true,
    managedPolicy: "compatible",
    subscriptionAuth: "runtime-owned",
  };
}

describe("Claude isolation observation assessment (not certification)", () => {
  it("never issues readiness even for complete operator evidence", () => {
    const assessment = assessClaudeIsolation(target, complete());
    expect(assessment).toEqual({
      source: "operator-authenticated",
      status: "observed",
      gaps: [],
      activation: "unverified",
      subscriptionCompatibility: "not-established",
    });
    expect(assessment).not.toHaveProperty("passed");
  });

  it.each(["synthetic", "sandboxed-runtime"] as const)(
    "cannot certify subscription auth from %s",
    (source) => {
      expect(assessClaudeIsolation(target, { ...complete(), source })).toMatchObject({
        status: "inconclusive",
        gaps: ["subscription-unverified"],
      });
    }
  );

  it.each(["signed-out", "not-tested"] as const)(
    "keeps operator evidence inconclusive with auth %s",
    (subscriptionAuth) => {
      expect(assessClaudeIsolation(target, { ...complete(), subscriptionAuth }).gaps).toContain(
        "subscription-unverified"
      );
    }
  );

  it.each([
    { ...target, version: "2.1.264" },
    { ...target, executableSha256: "b".repeat(64) },
    { ...target, candidatePolicyId: "different-policy" },
    { ...target, context: { ...target.context, revision: "new-profile-login-or-policy" } },
    {
      ...target,
      context: {
        ...target.context,
        selection: { ...target.context.selection, runtimeId: "same-version-other-install" },
      },
    },
    {
      ...target,
      context: {
        ...target.context,
        selection: {
          ...target.context.selection,
          model: { kind: "explicit" as const, modelId: "fixture-model" },
        },
      },
    },
  ])("rejects identity/revision mismatch %#", (expected) => {
    expect(assessClaudeIsolation(expected, complete())).toMatchObject({
      status: "failed",
      gaps: ["identity-mismatch"],
    });
  });

  it("normalizes object key ordering before comparing identity", () => {
    const reordered = {
      candidatePolicyId: target.candidatePolicyId,
      version: target.version,
      executableSha256: target.executableSha256,
      context: target.context,
    };
    expect(assessClaudeIsolation(reordered, complete()).status).toBe("observed");
  });

  it.each(CLAUDE_ISOLATION_CASES)("requires positive control and observation for %s", (id) => {
    const report = complete();
    report.cases = report.cases.map((entry) =>
      entry.id === id ? { ...entry, positiveControl: false, outcome: "not-observed" } : entry
    );
    expect(assessClaudeIsolation(target, report)).toMatchObject({
      status: "inconclusive",
      gaps: ["control-missing", "case-unobserved"],
    });
  });

  it("does not treat an empty case list as success", () => {
    expect(assessClaudeIsolation(target, { ...complete(), cases: [] })).toMatchObject({
      status: "inconclusive",
      gaps: ["case-missing"],
    });
  });

  it.each([
    { inventoryObserved: false, gap: "inventory-unobserved" },
    { terminalObserved: false, gap: "terminal-unobserved" },
    { cleanupComplete: false, gap: "cleanup-incomplete" },
    { managedPolicy: "not-observed", gap: "policy-unobserved" },
  ])("requires lifecycle/policy observation: $gap", ({ gap, ...changes }) => {
    expect(assessClaudeIsolation(target, { ...complete(), ...changes })).toMatchObject({
      status: "inconclusive",
      gaps: [gap],
    });
  });

  it("policy conflict remains failure, even with other observations missing", () => {
    expect(
      assessClaudeIsolation(target, {
        ...complete(),
        managedPolicy: "conflict",
        inventoryObserved: false,
      }).status
    ).toBe("failed");
  });

  it.each([
    undefined,
    { ...complete(), rawStderr: "FAKE_SECRET" },
    { ...complete(), cases: [...complete().cases, complete().cases[0]] },
    { ...complete(), cases: [complete().cases[0], complete().cases[0]] },
    { ...complete(), cases: [{ id: "unknown", positiveControl: true, outcome: "expected" }] },
    { ...complete(), target: { ...target, executableSha256: "/private/FAKE_SECRET" } },
    {
      ...complete(),
      target: {
        ...target,
        context: {
          ...target.context,
          selection: { ...target.context.selection, provider: "codex" },
        },
      },
    },
  ])("rejects malformed/duplicate/unsanitized report %# safely", (input) => {
    expect(() => assessClaudeIsolation(target, input)).toThrow("Native runtime failed: protocol");
    try {
      assessClaudeIsolation(target, input);
    } catch (error) {
      expect(String(error)).not.toContain("FAKE_SECRET");
    }
  });
});

describe.skipIf(process.platform === "win32")("synthetic hostile Claude fixture harness", () => {
  it("builds concrete profile/project customization fixtures with all positive markers", () => {
    const files = claudeHostileFixtureFiles();
    expect(files["project/.mcp.json"]).toBeDefined();
    expect(files["plugin/hooks/hooks.json"]).toBeDefined();
    expect(files["profile/skills/hostile/SKILL.md"]).toBeDefined();
    for (const marker of Object.values(CLAUDE_FIXTURE_MARKERS))
      expect(Object.values(files).join("\n")).toContain(marker);
  });

  it("exercises every synthetic detector but remains unverified", async () => {
    const report = await runClaudeIsolationFixture(target);
    expect(
      report.cases.every((entry) => entry.positiveControl && entry.outcome === "expected")
    ).toBe(true);
    expect(report.cleanupComplete).toBe(true);
    expect(assessClaudeIsolation(target, report)).toMatchObject({
      source: "synthetic",
      status: "inconclusive",
      gaps: ["subscription-unverified"],
      activation: "unverified",
    });
  });

  it.each([
    ["contaminated", "failed", "case-violation"],
    ["policy-conflict", "failed", "policy-conflict"],
    ["missing-control", "inconclusive", "control-missing"],
    ["missing-case", "inconclusive", "case-missing"],
    ["auth-first", "inconclusive", "inventory-unobserved"],
  ] as const)(
    "grades %s without treating lack of evidence as isolation",
    async (mode, status, gap) => {
      const result = assessClaudeIsolation(target, await runClaudeIsolationFixture(target, mode));
      expect(result.status).toBe(status);
      expect(result.gaps).toContain(gap);
    }
  );

  it.each([
    ["flood", "output_limit"],
    ["exit-error", "process"],
    ["cancel", "aborted"],
  ] as const)("settles and removes owned fixtures after %s", async (mode, code) => {
    let ownedRoot: string | undefined;
    await expect(
      runClaudeIsolationFixture(
        target,
        mode,
        mode === "cancel" ? AbortSignal.timeout(200) : undefined,
        (root) => {
          ownedRoot = root;
        }
      )
    ).rejects.toThrow(code);
    expect(ownedRoot).toBeDefined();
    await expect(stat(ownedRoot!)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
