/**
 * POST /api/push/send
 *
 * Internal server-to-server endpoint to send a push notification to
 * all subscriptions for a given userId (or a specific endpoint).
 *
 * Authentication: X-API-Key header must match PUSH_API_KEY env var.
 *
 * Request body:
 *   { userId: string, title: string, body: string, icon?: string,
 *     badge?: string, tag?: string, data?: object }
 *
 * Returns: 200 with { sent, failed } counts | 400 | 401 | 500
 */

import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";
import {
  getDb,
  findPushSubscriptionsByUser,
  deletePushSubscriptionById,
} from "@mythxengine/storage";
import webpush from "web-push";
import { z } from "zod";

import { DB_PATH } from "@/lib/data-paths";

/**
 * Constant-time comparison of the received API key against the configured
 * one. Both are hashed to a fixed-length sha256 digest first so
 * `timingSafeEqual` always gets equal-length buffers — it never throws and
 * the comparison leaks neither the key contents nor its length through
 * response timing (a plain `!==` short-circuits on the first differing byte).
 */
function apiKeyMatches(apiKey: string, expectedKey: string): boolean {
  const received = createHash("sha256").update(apiKey).digest();
  const expected = createHash("sha256").update(expectedKey).digest();
  return timingSafeEqual(received, expected);
}

// Configure VAPID details lazily (only when env vars are available)
function getVapidConfig() {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!subject || !publicKey || !privateKey) {
    throw new Error(
      "VAPID environment variables not configured. Set VAPID_SUBJECT, NEXT_PUBLIC_VAPID_PUBLIC_KEY, and VAPID_PRIVATE_KEY."
    );
  }

  return { subject, publicKey, privateKey };
}

/**
 * Whether `webpush.setVapidDetails` has already run in this process.
 * `setVapidDetails` mutates web-push's module-global state, so it is set
 * once rather than on every request. Only a successful configuration is
 * remembered: if the env vars are missing, `getVapidConfig()` throws on
 * that request and a later request (with the vars set) configures it then.
 */
let vapidConfigured = false;

function ensureVapidConfigured(): void {
  if (vapidConfigured) return;
  const vapid = getVapidConfig();
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  vapidConfigured = true;
}

const SendSchema = z.object({
  userId: z.string().min(1),
  title: z.string().min(1).max(100),
  body: z.string().min(1).max(500),
  icon: z.string().optional(),
  badge: z.string().optional(),
  tag: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    // API key authentication
    const apiKey = request.headers.get("x-api-key");
    const expectedKey = process.env.PUSH_API_KEY;

    if (!expectedKey || !apiKey || !apiKeyMatches(apiKey, expectedKey)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Parse and validate body
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = SendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { userId, title, body: notifBody, icon, badge, tag, data } = parsed.data;

    // Configure VAPID (once per process)
    ensureVapidConfigured();

    // Fetch subscriptions for userId (already filters expired)
    const db = getDb(DB_PATH);
    const subs = findPushSubscriptionsByUser(db, userId);

    if (subs.length === 0) {
      return NextResponse.json({ message: "No active subscriptions found", sent: 0, failed: 0 });
    }

    const payload_json = JSON.stringify({
      title,
      body: notifBody,
      icon,
      badge,
      tag,
      data: data ?? {},
    });

    let sent = 0;
    let failed = 0;
    const expiredIds: number[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        const subscription: webpush.PushSubscription = {
          endpoint: sub.endpoint,
          keys: {
            auth: sub.auth_key,
            p256dh: sub.p256dh_key,
          },
        };

        // Retry logic: up to 2 attempts
        let lastErr: Error | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            await webpush.sendNotification(subscription, payload_json, {
              TTL: 86400,
            });
            sent++;
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err as Error;
            // 410 Gone or 404 = subscription expired
            if (
              (err as { statusCode?: number }).statusCode === 410 ||
              (err as { statusCode?: number }).statusCode === 404
            ) {
              expiredIds.push(sub.id);
              break;
            }
            // For other errors, retry once
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 500));
            }
          }
        }

        if (lastErr) {
          failed++;
          console.error(
            `[/api/push/send] Failed to send to ${sub.endpoint.slice(0, 50)}:`,
            lastErr.message
          );
        }
      })
    );

    // Clean up expired subscriptions
    if (expiredIds.length > 0) {
      for (const id of expiredIds) {
        try {
          deletePushSubscriptionById(db, id);
        } catch (e) {
          console.warn(
            "[/api/push/send] Failed to delete expired subscription:",
            (e as Error).message
          );
        }
      }
    }

    return NextResponse.json({ sent, failed });
  } catch (err) {
    console.error("[/api/push/send] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
