/**
 * GET/POST /api/config/imagegen — the server-side mirror of Settings → Image
 * Gen. POST validates the tab's slice and persists it to disk, where every
 * image path reads it per generation (see server/imagegen-config.ts).
 * Invalid input is a 400 and changes nothing.
 */

import { NextResponse } from "next/server";
import {
  ImageGenSettingsSchema,
  readImageGenSettings,
  saveImageGenSettings,
} from "@/server/imagegen-config";

export async function POST(req: Request) {
  const parsed = ImageGenSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid image generation settings", issues: parsed.error.issues },
      { status: 400 }
    );
  }
  await saveImageGenSettings(parsed.data);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json(readImageGenSettings());
}
