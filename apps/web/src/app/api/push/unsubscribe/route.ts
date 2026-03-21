/**
 * DELETE /api/push/unsubscribe
 *
 * Removes a Web Push subscription by endpoint.
 *
 * Request body: { endpoint: string }
 * Returns: 200 | 400 | 404 | 429 | 500
 */

import { NextResponse } from "next/server";
import { getDb, findPushSubscription, deletePushSubscription } from "@rpg-mcp/storage";
import { hashEndpoint } from "@/lib/crypto";
import { isRateLimited, getRetryAfterSeconds } from "@/lib/rateLimit";
import { z } from "zod";
import { join } from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

const MAX_REQUESTS = 10;
const WINDOW_MS = 60_000; // 1 minute

const UnsubscribeSchema = z.object({
  endpoint: z.string().url().startsWith("https://"),
});

export async function DELETE(request: Request) {
  try {
    // Rate limiting by IP
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : "unknown";
    const rateLimitKey = `push:unsubscribe:${ip}`;

    if (isRateLimited(rateLimitKey, MAX_REQUESTS, WINDOW_MS)) {
      const retryAfter = getRetryAfterSeconds(rateLimitKey, MAX_REQUESTS, WINDOW_MS);
      return NextResponse.json(
        { error: "Too many requests" },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    }

    // Parse and validate body
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = UnsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { endpoint } = parsed.data;
    const endpointHash = await hashEndpoint(endpoint);

    const db = getDb(DB_PATH);

    // Find matching subscription
    const existing = findPushSubscription(db, endpointHash);

    if (!existing) {
      return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
    }

    deletePushSubscription(db, endpointHash);

    return NextResponse.json({ message: "Subscription removed" }, { status: 200 });
  } catch (err) {
    console.error("[/api/push/unsubscribe] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
