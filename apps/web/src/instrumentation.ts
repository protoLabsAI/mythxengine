/**
 * Next.js Instrumentation — registers Langfuse OTel span processor
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
    const secretKey = process.env.LANGFUSE_SECRET_KEY;

    if (publicKey && secretKey) {
      try {
        const { LangfuseSpanProcessor } = await import("@langfuse/otel");
        const { NodeTracerProvider } = await import("@opentelemetry/sdk-trace-node");

        const spanProcessor = new LangfuseSpanProcessor({
          publicKey,
          secretKey,
          baseUrl: process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_URL,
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
