/** Pure host policy. No discovery, credentials, persistence or inference here. */
import { z } from "zod";

export const NativeProviderSchema = z.enum(["claude-cli", "codex"]);
export type NativeProvider = z.infer<typeof NativeProviderSchema>;

const IdentifierSchema = z.string().trim().min(1).max(256);
export const NativeModelSelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("provider-default") }).strict(),
  z.object({ kind: z.literal("explicit"), modelId: IdentifierSchema }).strict(),
]);
export type NativeModelSelection = z.infer<typeof NativeModelSelectionSchema>;

export const NativeSelectionSchema = z
  .object({
    kind: z.literal("native"),
    provider: NativeProviderSchema,
    // Opaque host registry reference, never an executable/profile filesystem path.
    runtimeId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
    model: NativeModelSelectionSchema.default({ kind: "provider-default" }),
  })
  .strict();
export type NativeSelection = z.infer<typeof NativeSelectionSchema>;

/** API selections remain explicit; native defaults cannot overwrite them. */
export const TextRoleSelectionSchema = z.discriminatedUnion("kind", [
  NativeSelectionSchema,
  z
    .object({
      kind: z.literal("api"),
      connectionId: IdentifierSchema,
      modelId: IdentifierSchema,
    })
    .strict(),
]);
export type TextRoleSelection = z.infer<typeof TextRoleSelectionSchema>;

/** The caller resolves existing role/tier API assignments before calling this. */
export function resolveTextRoleSelection(
  explicitAssignment: TextRoleSelection | undefined,
  nativeDefault: NativeSelection | undefined
): TextRoleSelection | undefined {
  return explicitAssignment ?? nativeDefault;
}

export const NativeAvailabilitySchema = z.enum([
  "not-installed",
  "signed-out",
  "unsupported",
  "available",
  "checking",
  "failed",
]);
export type NativeAvailability = z.infer<typeof NativeAvailabilitySchema>;

export const NativeCandidateSchema = z
  .object({
    provider: NativeProviderSchema,
    runtimeId: NativeSelectionSchema.shape.runtimeId,
    availability: NativeAvailabilitySchema,
  })
  .strict();
export type NativeCandidate = z.infer<typeof NativeCandidateSchema>;

export type NativePreselection =
  | { kind: "saved"; selection: NativeSelection }
  | { kind: "suggested"; selection: NativeSelection }
  | { kind: "choose"; candidates: NativeCandidate[] }
  | { kind: "none" };

/** Suggest only; never saves a choice, logs in, or verifies a model. */
export function preselectNativeRuntime(
  candidates: readonly NativeCandidate[],
  saved?: NativeSelection
): NativePreselection {
  if (saved) return { kind: "saved", selection: saved };
  const available = candidates.filter((candidate) => candidate.availability === "available");
  if (available.length === 0) return { kind: "none" };
  if (available.length > 1) return { kind: "choose", candidates: available };
  const candidate = available[0]!;
  return {
    kind: "suggested",
    selection: {
      kind: "native",
      provider: candidate.provider,
      runtimeId: candidate.runtimeId,
      model: { kind: "provider-default" },
    },
  };
}

/**
 * Host-issued revision changes whenever executable/path, login, effective
 * provider default model, profile, or capability policy changes. It contains
 * no secret values. Browser-supplied revisions/evidence are never trusted.
 */
export const NativeVerificationContextSchema = z
  .object({
    selection: NativeSelectionSchema,
    revision: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  })
  .strict();
export type NativeVerificationContext = z.infer<typeof NativeVerificationContextSchema>;

export const NativeOperationSchema = z.enum(["text", "structured", "tools"]);
export type NativeOperation = z.infer<typeof NativeOperationSchema>;
export const NativeVerificationEvidenceSchema = z
  .object({
    context: NativeVerificationContextSchema,
    verifiedAt: z.string().datetime(),
    passed: z.array(NativeOperationSchema).min(1).max(3),
  })
  .strict()
  .refine((evidence) => new Set(evidence.passed).size === evidence.passed.length, {
    message: "Verification operations must be unique",
    path: ["passed"],
  });
export type NativeVerificationEvidence = z.infer<typeof NativeVerificationEvidenceSchema>;

function sameContext(a: NativeVerificationContext, b: NativeVerificationContext): boolean {
  const left = a.selection;
  const right = b.selection;
  return (
    a.revision === b.revision &&
    left.provider === right.provider &&
    left.runtimeId === right.runtimeId &&
    left.model.kind === right.model.kind &&
    (left.model.kind !== "explicit" ||
      (right.model.kind === "explicit" && left.model.modelId === right.model.modelId))
  );
}

/** Ready is scoped to an operation, not proof that a provider is safe to launch. */
export function nativeOperationStatus(
  availability: NativeAvailability,
  current: NativeVerificationContext,
  operation: NativeOperation,
  evidence?: NativeVerificationEvidence
): NativeAvailability | "ready" {
  if (availability !== "available") return availability;
  if (!evidence || !sameContext(current, evidence.context)) return "available";
  return evidence.passed.includes(operation) ? "ready" : "available";
}
