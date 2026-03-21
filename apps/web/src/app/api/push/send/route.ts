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

import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";
import webpush from "web-push";
import { z } from "zod";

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

const SendSchema = z.object({
  userId: z.string().min(1),
  title: z.string().min(1).max(100),
  body: z.string().min(1).max(500),
  icon: z.string().optional(),
  badge: z.string().optional(),
  tag: z.string().optional(),
  data: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    // API key authentication
    const apiKey = request.headers.get("x-api-key");
    const expectedKey = process.env.PUSH_API_KEY;

    if (!expectedKey || !apiKey || apiKey !== expectedKey) {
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

    // Configure VAPID
    const vapid = getVapidConfig();
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    // Fetch subscriptions for userId
    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "push-subscriptions",
      where: {
        and: [
          { userId: { equals: userId } },
          {
            or: [
              { expiresAt: { exists: false } },
              { expiresAt: { greater_than: new Date().toISOString() } },
            ],
          },
        ],
      },
      limit: 100,
    });

    if (result.docs.length === 0) {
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
    const expiredIds: string[] = [];

    await Promise.all(
      result.docs.map(async (sub) => {
        const subscription: webpush.PushSubscription = {
          endpoint: sub.endpoint as string,
          keys: {
            auth: sub.authKey as string,
            p256dh: sub.p256dhKey as string,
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
              expiredIds.push(sub.id as string);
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
            `[/api/push/send] Failed to send to ${(sub.endpoint as string).slice(0, 50)}:`,
            lastErr.message
          );
        }
      })
    );

    // Clean up expired subscriptions (fire-and-forget)
    if (expiredIds.length > 0) {
      Promise.all(
        expiredIds.map((id) =>
          payload
            .delete({ collection: "push-subscriptions", id })
            .catch((e) =>
              console.warn("[/api/push/send] Failed to delete expired subscription:", e.message)
            )
        )
      ).catch(() => {});
    }

    return NextResponse.json({ sent, failed });
  } catch (err) {
    console.error("[/api/push/send] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
