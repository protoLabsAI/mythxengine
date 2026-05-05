/**
 * Runtime telemetry flag.
 *
 * The Settings → Dev → Telemetry toggle posts here whenever the user
 * flips the switch. The Langfuse OTel span filter consults the flag
 * on every export, so opting out takes effect immediately without
 * restarting the Bun sidecar.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  setTelemetryEnabled,
  isTelemetryEnabled,
  isTelemetryForced,
} from "@/server/runtime-telemetry";

const Body = z.object({ enabled: z.boolean() });

export async function POST(req: Request) {
  // The demo build forces telemetry on regardless of the flag (testers
  // are using free inference through the gateway, we need traces to
  // audit usage). Reject toggle attempts loudly instead of silently
  // accepting them so the UI can't lie about the effective state.
  if (isTelemetryForced()) {
    return NextResponse.json(
      {
        error: "Telemetry is force-enabled for the demo build and cannot be toggled off.",
        enabled: true,
        forced: true,
      },
      { status: 409 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  setTelemetryEnabled(parsed.data.enabled);
  return NextResponse.json({ ok: true, enabled: parsed.data.enabled, forced: false });
}

export async function GET() {
  return NextResponse.json({
    enabled: isTelemetryEnabled(),
    forced: isTelemetryForced(),
  });
}
