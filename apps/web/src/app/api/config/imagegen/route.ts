import { NextResponse } from "next/server";
import { setRuntimeImageGenConfig, getRuntimeImageGenConfig } from "@/server/imagegen-config";

export async function POST(req: Request) {
  const body = await req.json();
  setRuntimeImageGenConfig({
    pixelgenUrl: body.pixelgenUrl,
    steps: typeof body.steps === "number" ? body.steps : undefined,
    cfgScale: typeof body.cfgScale === "number" ? body.cfgScale : undefined,
    quality: body.quality,
    pixelCleanup: typeof body.pixelCleanup === "boolean" ? body.pixelCleanup : undefined,
    upscaleFactor: typeof body.upscaleFactor === "number" ? body.upscaleFactor : undefined,
  });
  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json(getRuntimeImageGenConfig());
}
