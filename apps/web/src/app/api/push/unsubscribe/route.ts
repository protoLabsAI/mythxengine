/**
 * DELETE /api/push/unsubscribe
 *
 * Removes a Web Push subscription by endpoint.
 *
 * Request body: { endpoint: string }
 * Returns: 200 | 400 | 404 | 429 | 500
 */

import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";
import { hashEndpoint } from "@/lib/crypto";
import { isRateLimited, getRetryAfterSeconds } from "@/lib/rateLimit";
import { z } from "zod";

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

    const payload = await getPayload({ config });

    // Find matching subscription
    const result = await payload.find({
      collection: "push-subscriptions",
      where: {
        endpointHash: { equals: endpointHash },
      },
      limit: 1,
    });

    if (result.docs.length === 0) {
      return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
    }

    await payload.delete({
      collection: "push-subscriptions",
      id: result.docs[0].id as string,
    });

    return NextResponse.json({ message: "Subscription removed" }, { status: 200 });
  } catch (err) {
    console.error("[/api/push/unsubscribe] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
