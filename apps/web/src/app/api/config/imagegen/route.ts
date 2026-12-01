/**
 * GET/POST /api/config/imagegen — the server-side mirror of Settings → Image
 * Gen. POST validates the tab's slice and persists it to disk, where every
 * image path reads it per generation (see server/imagegen-config.ts).
 * Invalid input is a 400 and changes nothing.
 *
 * Saving a pixelgen URL also starts (without awaiting) the background bake of
 * missing location scene art for the bundled worlds, so setting a provider
 * after first run fills their art in. Only one bake runs at a time.
 */

import { NextResponse } from "next/server";
import {
  ImageGenSettingsSchema,
  getRuntimeImageGenCapabilities,
  readImageGenSettings,
  saveImageGenSettings,
} from "@/server/imagegen-config";
import { startBundledSceneBake } from "@/lib/bundled-scene-bake";

export async function POST(req: Request) {
  const parsed = ImageGenSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid image generation settings", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  await saveImageGenSettings(parsed.data);
  if (parsed.data.pixelgenUrl.trim()) {
    try {
      void startBundledSceneBake();
    } catch (err) {
      console.error(
        "[config/imagegen] could not start the scene-art bake:",
        err instanceof Error ? err.message : err
      );
    }
  }
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  const settings = readImageGenSettings();
  const requestedPixelgenUrl = new URL(req.url).searchParams.get("pixelgenUrl");
  const effectiveSettings =
    requestedPixelgenUrl === null
      ? settings
      : { ...settings, pixelgenUrl: requestedPixelgenUrl.trim() };
  return NextResponse.json({
    ...settings,
    runtime: getRuntimeImageGenCapabilities(effectiveSettings),
  });
}
