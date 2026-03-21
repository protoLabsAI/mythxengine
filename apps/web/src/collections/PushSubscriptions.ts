/**
 * PushSubscriptions Collection
 *
 * Stores Web Push API subscriptions per user.
 * Payload CMS manages the SQLite table via its ORM.
 */
import type { CollectionConfig } from "payload";

export const PushSubscriptions: CollectionConfig = {
  slug: "push-subscriptions",
  admin: {
    useAsTitle: "endpoint",
    defaultColumns: ["userId", "endpointHash", "createdAt", "expiresAt"],
  },
  // Only server-side (API routes) and admins can manage subscriptions
  access: {
    read: ({ req }) => Boolean(req.user?.roles?.includes("admin")),
    create: () => true, // API routes handle auth manually
    update: ({ req }) => Boolean(req.user?.roles?.includes("admin")),
    delete: () => true, // API routes handle auth manually
  },
  fields: [
    {
      name: "userId",
      type: "text",
      required: true,
      index: true,
    },
    {
      name: "endpoint",
      type: "text",
      required: true,
    },
    {
      name: "endpointHash",
      type: "text",
      required: true,
      index: true,
      // SHA-256 hex of endpoint — 64 hex chars
    },
    {
      name: "authKey",
      type: "text",
      required: true,
      // base64url-encoded auth key from PushSubscription.getKey('auth')
    },
    {
      name: "p256dhKey",
      type: "text",
      required: true,
      // base64url-encoded P-256 public key from PushSubscription.getKey('p256dh')
    },
    {
      name: "expiresAt",
      type: "date",
      required: false,
    },
    {
      name: "lastAccessedAt",
      type: "date",
      required: true,
      defaultValue: () => new Date().toISOString(),
    },
  ],
  timestamps: true,
};
