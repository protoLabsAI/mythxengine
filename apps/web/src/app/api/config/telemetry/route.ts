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
import { setTelemetryEnabled, isTelemetryEnabled } from "@/server/runtime-telemetry";

const Body = z.object({ enabled: z.boolean() });

export async function POST(req: Request) {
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
  return NextResponse.json({ ok: true, enabled: parsed.data.enabled });
}

export async function GET() {
  return NextResponse.json({ enabled: isTelemetryEnabled() });
}
