/**
 * Serve media files from the local filesystem.
 * Files stored at data/sessions/<sessionId>/media/<filename>
 */

import { readFile } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import { NextRequest, NextResponse } from "next/server";
import { DATA_DIR } from "@/lib/data-paths";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ sessionId: string; filename: string }> }
) {
  const { sessionId, filename } = await params;

  // Prevent path traversal — reject dangerous characters and encoded variants
  const UNSAFE = /\.\.|[/\\]|\0|%2e|%2f|%5c|%25|%00/i;
  if (UNSAFE.test(sessionId) || UNSAFE.test(filename)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const filePath = join(DATA_DIR, "sessions", sessionId, "media", filename);

  if (!existsSync(filePath)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ext = filename.substring(filename.lastIndexOf(".")).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  const data = await readFile(filePath);

  return new NextResponse(data, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
