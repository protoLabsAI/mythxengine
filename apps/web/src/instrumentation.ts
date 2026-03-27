/**
 * Next.js Instrumentation
 *
 * Registers the Langfuse v5 OpenTelemetry span processor so AI SDK's
 * experimental_telemetry traces are sent to Langfuse automatically.
 *
 * Uses @langfuse/otel (v5) + @opentelemetry/sdk-trace-node directly
 * (not @vercel/otel which doesn't support OTel JS SDK v2).
 *
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
    const secretKey = process.env.LANGFUSE_SECRET_KEY;

    if (publicKey && secretKey) {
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
    } else {
      console.log("[Langfuse] No credentials — telemetry disabled");
    }
  }
}
