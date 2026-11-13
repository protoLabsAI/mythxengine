/**
 * Next.js Instrumentation — registers Langfuse OTel span processor.
 *
 * The default `LangfuseSpanProcessor` filter (`isDefaultExportSpan`)
 * silently drops spans unless they (a) come from the `langfuse-sdk`
 * tracer, (b) carry a `gen_ai.*` attribute, or (c) come from a known
 * LLM instrumentation scope (`ai`, `langsmith`, `openinference`,
 * `opentelemetry.instrumentation.anthropic`, …). Our world-gen
 * telemetry uses tracer name `@mythxengine/agents/world-gen`, which
 * matches none of those — so we install a custom `shouldExportSpan`
 * that whitelists our tracer scope in addition to the defaults.
 *
 * Without this, the parent `world-gen:run` span never reaches Langfuse
 * and the LangChain-auto-instrumented `ChatOpenAI` children end up
 * under a ghost-parent reference. Trace appears nameless, sessionId
 * is null. Found while smoke-testing PR #273.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // First-run bundled pack import. Desktop sidecar sets
    // BUNDLED_PACKS_DIR to the extracted bundle's bundled-packs/ path;
    // in dev, the env is unset and the call is a no-op.
    try {
      const { importBundledPacks } = await import("./lib/bundled-packs-import");
      await importBundledPacks();
    } catch (err) {
      console.warn("[instrumentation] bundled-pack import failed:", err);
    }

    const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
    const secretKey = process.env.LANGFUSE_SECRET_KEY;

    if (publicKey && secretKey) {
      try {
        const { LangfuseSpanProcessor } = await import("@langfuse/otel");
        const { NodeTracerProvider } = await import("@opentelemetry/sdk-trace-node");
        const { isTelemetryEnabled } = await import("./server/runtime-telemetry");
        const { capSpanContentAttributes } = await import("@mythxengine/agents");

        // Per-install fingerprint, set by main.rs. Stamped on every
        // span as langfuse.user.id so traces from the same install
        // group together in the Langfuse dashboard without collecting
        // any PII.
        const installId = process.env.MYTHX_INSTALL_ID;

        const spanProcessor = new LangfuseSpanProcessor({
          publicKey,
          secretKey,
          baseUrl: process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_URL,
          shouldExportSpan: ({ otelSpan }) => {
            // User opt-out — runtime flag, lives in process memory.
            if (!isTelemetryEnabled()) return false;

            const scope = otelSpan.instrumentationScope?.name ?? "";
            const attrs = otelSpan.attributes ?? {};

            // Stamp install fingerprint on every span before emit.
            // Spans the SDK creates internally already have user.id;
            // this is a backstop for LangChain / Anthropic / our own
            // tracers that don't know about the fingerprint.
            if (installId && otelSpan.attributes["langfuse.user.id"] == null) {
              // ReadableSpan.attributes is intended to be read-only, but
              // the underlying object on the SDK Span instance is a plain
              // record we can mutate before export. Best-effort.
              try {
                (otelSpan.attributes as Record<string, unknown>)["langfuse.user.id"] = installId;
              } catch {
                // span may be frozen at export time; ignore.
              }
            }

            // Export-boundary content cap (protoAgent's MAX_IO_CHARS): the
            // AI SDK records whole prompts and completions on its spans and
            // offers no cap option, so truncate oversized attribute values
            // here before they leave the process. Our own setSpanIO /
            // setTraceIO values arrive pre-capped and pass through.
            try {
              capSpanContentAttributes(attrs as Record<string, unknown>);
            } catch {
              // span may be frozen at export time; ignore.
            }

            // Whitelist our own tracer scopes (world-gen telemetry,
            // future agent telemetry under @mythxengine/*).
            if (scope.startsWith("@mythxengine/")) return true;

            // Anything explicitly marked as a Langfuse observation
            // (langfuse.observation.type set on the span) is in.
            if (attrs["langfuse.observation.type"] != null) return true;

            // Default Langfuse filters: gen_ai semconv + known LLM
            // instrumentation scopes (langsmith, openinference, etc.).
            if (Object.keys(attrs).some((k) => k.startsWith("gen_ai."))) return true;
            const knownScopes = [
              "langfuse-sdk",
              "agent_framework",
              "ai",
              "haystack",
              "langsmith",
              "litellm",
              "openinference",
              "opentelemetry.instrumentation.anthropic",
              "strands-agents",
              "vllm",
            ];
            return knownScopes.some((p) => scope === p || scope.startsWith(`${p}.`));
          },
        });

        const provider = new NodeTracerProvider({
          spanProcessors: [spanProcessor],
        });
        provider.register();

        console.log("[Langfuse] v5 OTel span processor registered");
      } catch (err) {
        console.warn("[Langfuse] Failed to register OTel instrumentation:", err);
      }
    } else {
      console.log("[Langfuse] No credentials — telemetry disabled");
    }
  }
}
