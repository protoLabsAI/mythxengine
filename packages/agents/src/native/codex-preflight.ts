import { z } from "zod";
import type { CodexRpcClient } from "./codex-rpc.js";
import { NativeRuntimeError } from "./errors.js";
import { NativeVerificationContextSchema } from "./selection.js";

/** Schema provenance only. This is NOT a supported-runtime/isolation allowlist. */
export const CODEX_PREFLIGHT_SCHEMA_VERSION = "0.153.4";
const contextSchema = z
  .object({
    verification: NativeVerificationContextSchema,
    version: z.literal(CODEX_PREFLIGHT_SCHEMA_VERSION),
  })
  .strict()
  .refine((value) => value.verification.selection.provider === "codex");
export type CodexPreflightContext = z.infer<typeof contextSchema>;

const source = z.enum([
  "packagedDefaults",
  "mdm",
  "system",
  "enterpriseManaged",
  "user",
  "project",
  "sessionFlags",
  "legacyManagedConfigTomlFromFile",
  "legacyManagedConfigTomlFromMdm",
]);
const configSchema = z.object({
  config: z.object({
    model_provider: z.string().max(128).nullable(),
    approval_policy: z.enum(["untrusted", "on-request", "never"]).nullable(),
    sandbox_mode: z.enum(["read-only", "workspace-write", "danger-full-access"]).nullable(),
    web_search: z.enum(["disabled", "cached", "live"]).nullable(),
  }),
  layers: z.array(z.object({ name: z.object({ type: source }) })).max(32),
});
const requirementsSchema = z.object({
  // Intentionally do not interpret/override managed policy. Any non-null policy
  // needs operator review, including future fields this adapter cannot evaluate.
  requirements: z.record(z.string(), z.unknown()).nullable(),
});
const accountSchema = z.object({
  account: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("apiKey") }),
      z.object({ type: z.literal("chatgpt") }),
      z.object({ type: z.literal("amazonBedrock") }),
    ])
    .nullable(),
  requiresOpenaiAuth: z.boolean(),
});

export interface CodexPreflightReport {
  context: CodexPreflightContext;
  /** No observation here proves excluded instructions/tools or login compatibility. */
  isolation: "unverified";
  configuration: {
    provider: "openai" | "other" | "unspecified";
    approval: "untrusted" | "on-request" | "never" | "unspecified";
    sandbox: "read-only" | "workspace-write" | "danger-full-access" | "unspecified";
    webSearch: "disabled" | "cached" | "live" | "unspecified";
    sources: z.infer<typeof source>[];
  };
  policy: "unreviewed" | "blocked";
  blockers: ("managed-policy" | "provider" | "permissions" | "web-search")[];
  auth:
    | { state: "not-checked" }
    | {
        state: "signed-out" | "chatgpt" | "api-key" | "unsupported";
        requiresOpenaiAuth: boolean;
      };
}

export interface CodexPreflightOptions {
  /** Trusted host snapshot. Revision includes executable identity, profile and policy. */
  expected: CodexPreflightContext;
  /** Re-read host-owned identity/revision before and after every asynchronous boundary. */
  current: () => CodexPreflightContext;
  /** Explicit metadata-read authority, NOT permission to sign in or refresh credentials. */
  readAuth?: boolean;
  signal?: AbortSignal;
}

/**
 * Reads an ALREADY admitted and initialized, exclusively owned RPC connection.
 * No process/profile discovery, initialization, login, inference or verification.
 * A projection is diagnostic data, never launch authority or readiness evidence.
 * Failure stops the client; the owning scheduler must still await client.closed.
 */
export async function readCodexPreflight(
  client: Pick<CodexRpcClient, "request" | "stop" | "assertReady">,
  options: CodexPreflightOptions
): Promise<CodexPreflightReport> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  const signal = options.signal;
  const readAuth = options.readAuth;
  const currentContext = options.current;
  let failure: NativeRuntimeError | undefined;
  const fail = (code: "aborted" | "timeout") => {
    failure ??= new NativeRuntimeError(code);
    controller.abort();
    client.stop(failure);
  };
  const abort = () => fail("aborted");
  try {
    const parsed = contextSchema.safeParse(options.expected);
    if (!parsed.success || (readAuth !== undefined && typeof readAuth !== "boolean"))
      throw new NativeRuntimeError("configuration");
    const expected = parsed.data;
    const fingerprint = JSON.stringify(expected);
    const check = () => {
      if (failure) throw failure;
      if (signal?.aborted) throw new NativeRuntimeError("aborted");
      const current = contextSchema.safeParse(currentContext());
      if (!current.success || JSON.stringify(current.data) !== fingerprint)
        throw new NativeRuntimeError("configuration");
      client.assertReady();
    };
    check();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    timeout = setTimeout(() => fail("timeout"), 15_000);
    const request = async (method: string, params: unknown): Promise<unknown> => {
      check();
      const result = await client.request(method, params, {
        signal: controller.signal,
        timeoutMs: 5_000,
      });
      check();
      return result;
    };
    const configuration = configSchema.safeParse(
      await request("config/read", { includeLayers: true })
    );
    if (!configuration.success) throw new NativeRuntimeError("protocol");
    const requirements = requirementsSchema.safeParse(await request("configRequirements/read", {}));
    if (!requirements.success) throw new NativeRuntimeError("protocol");
    const config = configuration.data.config;
    const blockers: CodexPreflightReport["blockers"] = [];
    if (
      requirements.data.requirements !== null ||
      configuration.data.layers.some((layer) =>
        [
          "mdm",
          "system",
          "enterpriseManaged",
          "legacyManagedConfigTomlFromFile",
          "legacyManagedConfigTomlFromMdm",
        ].includes(layer.name.type)
      )
    )
      blockers.push("managed-policy");
    if (config.model_provider !== "openai") blockers.push("provider");
    if (config.sandbox_mode !== "read-only" || config.approval_policy !== "never")
      blockers.push("permissions");
    if (config.web_search !== "disabled") blockers.push("web-search");
    let auth: CodexPreflightReport["auth"] = { state: "not-checked" };
    if (readAuth === true && blockers.length === 0) {
      const account = accountSchema.safeParse(
        await request("account/read", { refreshToken: false })
      );
      if (!account.success) throw new NativeRuntimeError("protocol");
      const type = account.data.account?.type;
      auth = {
        state:
          type === undefined
            ? "signed-out"
            : type === "chatgpt"
              ? "chatgpt"
              : type === "apiKey"
                ? "api-key"
                : "unsupported",
        requiresOpenaiAuth: account.data.requiresOpenaiAuth,
      };
    }
    check();
    if (blockers.length > 0) client.stop(new NativeRuntimeError("configuration"));
    return {
      context: expected,
      isolation: "unverified",
      configuration: {
        provider:
          config.model_provider === null
            ? "unspecified"
            : config.model_provider === "openai"
              ? "openai"
              : "other",
        approval: config.approval_policy ?? "unspecified",
        sandbox: config.sandbox_mode ?? "unspecified",
        webSearch: config.web_search ?? "unspecified",
        sources: [...new Set(configuration.data.layers.map((layer) => layer.name.type))],
      },
      policy: blockers.length > 0 ? "blocked" : "unreviewed",
      blockers,
      auth,
    };
  } catch (error) {
    const safe = new NativeRuntimeError(
      error instanceof NativeRuntimeError ? error.code : "protocol"
    );
    client.stop(safe);
    throw safe;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
