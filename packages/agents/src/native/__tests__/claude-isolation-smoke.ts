/** Direct Node22/Bun smoke. Never launches Claude or contacts a provider. */
import assert from "node:assert/strict";
import { assessClaudeIsolation, type ClaudeIsolationTarget } from "../claude-isolation.js";
import { runClaudeIsolationFixture } from "./claude-isolation-fixtures.js";

const target: ClaudeIsolationTarget = {
  context: {
    selection: {
      kind: "native",
      provider: "claude-cli",
      runtimeId: "fixture",
      model: { kind: "provider-default" },
    },
    revision: "fixture",
  },
  executableSha256: "a".repeat(64),
  version: "2.1.263",
  candidatePolicyId: "synthetic-only",
};
const clean = assessClaudeIsolation(target, await runClaudeIsolationFixture(target));
assert.equal(clean.activation, "unverified");
assert.deepEqual(clean.gaps, ["subscription-unverified"]);
assert.equal(
  assessClaudeIsolation(target, await runClaudeIsolationFixture(target, "contaminated")).status,
  "failed"
);
assert.equal(
  assessClaudeIsolation(target, await runClaudeIsolationFixture(target, "auth-first")).status,
  "inconclusive"
);
await assert.rejects(runClaudeIsolationFixture(target, "flood"), /output_limit/);
await assert.rejects(
  runClaudeIsolationFixture(target, "cancel", AbortSignal.timeout(200)),
  /aborted/
);
console.log(
  "Claude synthetic isolation smoke passed: controls, contamination, inconclusive auth, bounds, cancellation and owned cleanup; no runtime certification"
);
