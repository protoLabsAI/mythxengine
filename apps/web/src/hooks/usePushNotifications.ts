"use client";

import { useState, useEffect, useCallback } from "react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  if (!base64String) throw new Error("VAPID public key is empty");
  let str = base64String.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4 !== 0) str += "=";
  let decoded: string;
  try {
    decoded = window.atob(str);
  } catch (e) {
    throw new Error("Failed to decode base64url VAPID key: " + (e as Error).message);
  }
  const array = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) array[i] = decoded.charCodeAt(i);
  return array;
}

interface PushSubscriptionState {
  subscribed: boolean;
  loading: boolean;
  error: string | null;
  permission?: NotificationPermission;
  subscribe: () => Promise<void>;
  unsubscribe: () => Promise<void>;
}

export function usePushNotifications(): PushSubscriptionState {
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | undefined>(undefined);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    // Feature detection
    if (!navigator.serviceWorker || !window.PushManager || !window.Notification) {
      setSupported(false);
      setPermission("denied");
      return;
    }

    // iOS Safari detection
    const ua = window.navigator.userAgent;
    if (/iphone|ipad|ipod/i.test(ua)) {
      setSupported(false);
      setPermission("denied");
      return;
    }

    setPermission(Notification.permission);

    // Restore from localStorage
    try {
      const json = localStorage.getItem("push_subscription_v1_json");
      const timestamp = localStorage.getItem("push_subscription_v1_timestamp");
      if (json && timestamp) {
        const parsed = JSON.parse(json);
        const endpoint = parsed?.endpoint;
        if (endpoint && /^https:\/\/.+/.test(endpoint)) {
          const age = Date.now() - new Date(timestamp).getTime();
          if (age < 2592000000) {
            setSubscribed(true);
            return;
          }
        }
        localStorage.removeItem("push_subscription_v1_json");
        localStorage.removeItem("push_subscription_v1_timestamp");
      }
    } catch (e) {
      console.error("Error restoring push subscription from localStorage:", e);
      localStorage.removeItem("push_subscription_v1_json");
      localStorage.removeItem("push_subscription_v1_timestamp");
    }
  }, []);

  const subscribe = useCallback(async () => {
    if (!supported) return;
    setLoading(true);
    setError(null);

    try {
      const perm = Notification.permission;
      if (perm === "denied") {
        setError(
          "Notifications are blocked. To enable: Settings → Privacy & security → Site settings → Notifications. Find this site and unblock it."
        );
        setSubscribed(false);
        setLoading(false);
        return;
      }
      if (perm === "default") {
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result === "denied") {
          setError("You declined the notification permission request.");
          setSubscribed(false);
          setLoading(false);
          return;
        }
        if (result === "default") {
          setError("Permission request timed out or was dismissed.");
          setSubscribed(false);
          setLoading(false);
          return;
        }
      }

      const registration = await navigator.serviceWorker.ready;

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setError(
          "NEXT_PUBLIC_VAPID_PUBLIC_KEY not configured in build. Check .env.example and rebuild."
        );
        setSubscribed(false);
        setLoading(false);
        return;
      }

      let applicationServerKey: Uint8Array;
      try {
        applicationServerKey = urlBase64ToUint8Array(vapidKey);
      } catch (e) {
        setError((e as Error).message);
        setSubscribed(false);
        setLoading(false);
        return;
      }

      let subscription: PushSubscription;
      try {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
        });
      } catch (e) {
        setError((e as Error).message);
        setSubscribed(false);
        setLoading(false);
        return;
      }

      // Persist to localStorage
      try {
        localStorage.setItem("push_subscription_v1_json", JSON.stringify(subscription.toJSON()));
        localStorage.setItem("push_subscription_v1_timestamp", new Date().toISOString());
      } catch (e) {
        console.warn("Could not save push subscription to localStorage:", e);
      }

      // Send to backend
      try {
        const sub = subscription.toJSON();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const response = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sub),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (response.status === 200 || response.status === 201 || response.status === 409) {
          setSubscribed(true);
          setError(null);
        } else {
          setSubscribed(true);
          setError(
            `Backend sync failed (HTTP ${response.status}). Local subscription saved; will retry on next login.`
          );
        }
      } catch (e) {
        setSubscribed(false);
        setError((e as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, [supported]);

  const unsubscribe = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const json = localStorage.getItem("push_subscription_v1_json");
      if (!json) {
        setSubscribed(false);
        return;
      }

      let endpoint: string;
      try {
        endpoint = JSON.parse(json).endpoint;
      } catch {
        localStorage.removeItem("push_subscription_v1_json");
        localStorage.removeItem("push_subscription_v1_timestamp");
        setSubscribed(false);
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          try {
            await sub.unsubscribe();
          } catch (e) {
            console.warn("Error unsubscribing from push manager:", e);
          }
        }
      } catch (e) {
        console.warn("Error getting service worker registration:", e);
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        await fetch("/api/push/unsubscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
      } catch (e) {
        console.warn("Error calling unsubscribe API:", e);
      }

      localStorage.removeItem("push_subscription_v1_json");
      localStorage.removeItem("push_subscription_v1_timestamp");
      setSubscribed(false);
    } finally {
      setLoading(false);
    }
  }, []);

  return { subscribed, loading, error, permission, subscribe, unsubscribe };
}
