/**
 * Next.js Instrumentation
 *
 * Registers the Langfuse OpenTelemetry exporter so AI SDK's
 * experimental_telemetry traces are sent to Langfuse automatically.
 *
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */

export async function register() {
  // Only register on the server
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerOTel } = await import("@vercel/otel");
    const { LangfuseExporter } = await import("langfuse-vercel");

    const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
    const secretKey = process.env.LANGFUSE_SECRET_KEY;

    if (publicKey && secretKey) {
      registerOTel({
        serviceName: "mythxengine",
        traceExporter: new LangfuseExporter({
          publicKey,
          secretKey,
          baseUrl: process.env.LANGFUSE_BASE_URL,
        }),
      });
      console.log("[Langfuse] OpenTelemetry exporter registered");
    } else {
      console.log("[Langfuse] No credentials — telemetry disabled");
    }
  }
}
