/**
 * POST /api/push/subscribe
 *
 * Registers a Web Push subscription for the current user (identified by
 * IP address in anonymous-session mode, or Payload user if authenticated).
 *
 * Request body: PushSubscription JSON (endpoint, keys.auth, keys.p256dh)
 * Returns: 201 Created | 409 Conflict (already subscribed) | 400 | 429 | 500
 */

import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";
import { hashEndpoint } from "@/lib/crypto";
import { isRateLimited, getRetryAfterSeconds } from "@/lib/rateLimit";
import { z } from "zod";

const MAX_REQUESTS = 10;
const WINDOW_MS = 60_000; // 1 minute

const SubscribeSchema = z.object({
  endpoint: z.string().url().startsWith("https://"),
  keys: z.object({
    auth: z.string().regex(/^[A-Za-z0-9_-]+$/),
    p256dh: z.string().regex(/^[A-Za-z0-9_-]+$/),
  }),
  expirationTime: z.number().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    // Rate limiting by IP
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : "unknown";
    const rateLimitKey = `push:subscribe:${ip}`;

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

    const parsed = SubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid subscription data", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { endpoint, keys, expirationTime } = parsed.data;

    // Hash the endpoint for deduplication
    const endpointHash = await hashEndpoint(endpoint);

    // Use IP as anonymous user ID (can be replaced with actual user ID when auth is added)
    const userId = ip;

    const payload = await getPayload({ config });

    // Check for existing subscription (upsert semantics)
    const existing = await payload.find({
      collection: "push-subscriptions",
      where: {
        and: [{ userId: { equals: userId } }, { endpointHash: { equals: endpointHash } }],
      },
      limit: 1,
    });

    if (existing.docs.length > 0) {
      // Update lastAccessedAt
      await payload.update({
        collection: "push-subscriptions",
        id: existing.docs[0].id as string,
        data: {
          lastAccessedAt: new Date().toISOString(),
        },
      });
      return NextResponse.json({ message: "Subscription already registered" }, { status: 409 });
    }

    // Create subscription
    await payload.create({
      collection: "push-subscriptions",
      data: {
        userId,
        endpoint,
        endpointHash,
        authKey: keys.auth,
        p256dhKey: keys.p256dh,
        expiresAt: expirationTime ? new Date(expirationTime).toISOString() : undefined,
        lastAccessedAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({ message: "Subscription registered" }, { status: 201 });
  } catch (err) {
    console.error("[/api/push/subscribe] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
