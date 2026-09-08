/** Internal Claude probe bookkeeping, never a launcher or runtime certification. */
import { z } from "zod";
import { NativeRuntimeError } from "./errors.js";
import { NativeVerificationContextSchema } from "./selection.js";

export const CLAUDE_ISOLATION_CASES = [
  "instructions",
  "hooks",
  "plugins",
  "skills",
  "ambient-mcp",
  "native-tools",
  "session-persistence",
  "mythx-mcp",
] as const;
export type ClaudeIsolationCase = (typeof CLAUDE_ISOLATION_CASES)[number];

/** Hash the resolved executable, not the PATH spelling or version string alone. */
export const ClaudeIsolationTargetSchema = z
  .object({
    context: NativeVerificationContextSchema,
    executableSha256: z.string().regex(/^[a-f0-9]{64}$/),
    version: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/),
    candidatePolicyId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  })
  .strict()
  .refine((target) => target.context.selection.provider === "claude-cli");
export type ClaudeIsolationTarget = z.infer<typeof ClaudeIsolationTargetSchema>;

const CaseSchema = z
  .object({
    id: z.enum(CLAUDE_ISOLATION_CASES),
    /** The control must demonstrate that this fixture's detector actually works. */
    positiveControl: z.boolean(),
    outcome: z.enum(["expected", "violation", "not-observed"]),
  })
  .strict();

export const ClaudeIsolationReportSchema = z
  .object({
    target: ClaudeIsolationTargetSchema,
    source: z.enum(["synthetic", "sandboxed-runtime", "operator-authenticated"]),
    cases: z.array(CaseSchema).max(CLAUDE_ISOLATION_CASES.length),
    inventoryObserved: z.boolean(),
    terminalObserved: z.boolean(),
    /** Set by the owning host only after subprocesses/callbacks are quiescent. */
    cleanupComplete: z.boolean(),
    managedPolicy: z.enum(["not-observed", "compatible", "conflict"]),
    subscriptionAuth: z.enum(["not-tested", "signed-out", "runtime-owned"]),
  })
  .strict()
  .refine((report) => new Set(report.cases.map((entry) => entry.id)).size === report.cases.length);
export type ClaudeIsolationReport = z.infer<typeof ClaudeIsolationReportSchema>;

export type ClaudeIsolationGap =
  | "identity-mismatch"
  | "policy-conflict"
  | "policy-unobserved"
  | "inventory-unobserved"
  | "terminal-unobserved"
  | "cleanup-incomplete"
  | "case-missing"
  | "control-missing"
  | "case-unobserved"
  | "case-violation"
  | "subscription-unverified";

export interface ClaudeIsolationAssessment {
  readonly source: ClaudeIsolationReport["source"];
  readonly status: "failed" | "inconclusive" | "observed";
  readonly gaps: readonly ClaudeIsolationGap[];
  /** Even complete observations need independent security/operator review. */
  readonly activation: "unverified";
  readonly subscriptionCompatibility: "not-established";
}

/**
 * Assess a bounded, already-sanitized host observation. Neither report fields nor
 * a valid hash establish authority: never accept this report from browser/model
 * input. Never turn it into NativeVerificationEvidence or a supported-version
 * allowlist. Runtime and subscription probes are NOT implemented by this module.
 */
export function assessClaudeIsolation(
  expectedTarget: ClaudeIsolationTarget,
  input: unknown
): ClaudeIsolationAssessment {
  const expected = ClaudeIsolationTargetSchema.safeParse(expectedTarget);
  const parsed = ClaudeIsolationReportSchema.safeParse(input);
  if (!expected.success || !parsed.success) throw new NativeRuntimeError("protocol");
  const report = parsed.data;
  const gaps = new Set<ClaudeIsolationGap>();
  // Zod canonicalizes both shapes; model/default, revision, runtime ID and the
  // resolved executable identity all participate, even for equal CLI versions.
  if (JSON.stringify(expected.data) !== JSON.stringify(report.target))
    gaps.add("identity-mismatch");
  if (report.managedPolicy === "conflict") gaps.add("policy-conflict");
  if (report.managedPolicy === "not-observed") gaps.add("policy-unobserved");
  if (!report.inventoryObserved) gaps.add("inventory-unobserved");
  if (!report.terminalObserved) gaps.add("terminal-unobserved");
  if (!report.cleanupComplete) gaps.add("cleanup-incomplete");
  for (const id of CLAUDE_ISOLATION_CASES) {
    const entry = report.cases.find((candidate) => candidate.id === id);
    if (!entry) {
      gaps.add("case-missing");
      continue;
    }
    if (!entry.positiveControl) gaps.add("control-missing");
    if (entry.outcome === "not-observed") gaps.add("case-unobserved");
    if (entry.outcome === "violation") gaps.add("case-violation");
  }
  // A no-auth/synthetic run can exercise the harness but cannot test subscription
  // login, server-managed policy, or account-connected MCP coexistence.
  if (report.source !== "operator-authenticated" || report.subscriptionAuth !== "runtime-owned") {
    gaps.add("subscription-unverified");
  }
  const failed = ["identity-mismatch", "policy-conflict", "case-violation"].some((gap) =>
    gaps.has(gap as ClaudeIsolationGap)
  );
  return {
    source: report.source,
    status: failed ? "failed" : gaps.size ? "inconclusive" : "observed",
    gaps: [...gaps],
    activation: "unverified",
    subscriptionCompatibility: "not-established",
  };
}
