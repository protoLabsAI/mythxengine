"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface UseServiceWorkerReturn {
  updateAvailable: boolean;
  onUpdateClick: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  onDismiss: () => void;
}

/**
 * Hook managing the service worker lifecycle for update detection and activation.
 *
 * - Detects waiting workers immediately on mount (from prior deployments).
 * - Listens for new waiting workers via onupdatefound.
 * - Handles external controller changes (e.g., another tab triggered update).
 * - onUpdateClick posts SKIP_WAITING and waits for controllerchange with timeout.
 * - onDismiss is a no-op; dismissed state is managed in the toast component.
 */
export function useServiceWorker(): UseServiceWorkerReturn {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  // One-time controllerchange listener for the onUpdateClick flow
  const activationListenerRef = useRef<(() => void) | null>(null);
  const activationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tracks whether onUpdateClick activation is in-flight
  const activationInFlightRef = useRef(false);

  useEffect(() => {
    // Precondition: serviceWorker API must be available
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;

    // Continuous controllerchange listener (external changes — other tab triggered update)
    const onExternalControllerChange = () => {
      // Only act if we did NOT initiate the change (activation not in flight)
      if (!activationInFlightRef.current) {
        if (!cancelled) {
          setUpdateAvailable(false);
        }
      }
    };

    navigator.serviceWorker.addEventListener("controllerchange", onExternalControllerChange);

    navigator.serviceWorker.ready
      .then((registration) => {
        if (cancelled) return;

        registrationRef.current = registration;

        // Detect waiting workers already queued from prior deployments
        if (registration.waiting !== null) {
          setUpdateAvailable(true);
        }

        // Listen for newly installing workers
        registration.addEventListener("updatefound", () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;

          installingWorker.addEventListener("statechange", () => {
            if ((installingWorker.state as string) === "waiting") {
              // Only show update toast if there is already an active controller
              if ((registration as unknown as { controller: unknown }).controller !== null) {
                registrationRef.current = registration;
                if (!cancelled) {
                  setUpdateAvailable(true);
                }
              }
              // Cold-start (no active SW) — do nothing
            }
          });
        });
      })
      .catch(() => {
        // Silently fail: non-HTTPS, private mode, unsupported browser, etc.
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onExternalControllerChange);

      // Clean up any in-flight activation
      if (activationListenerRef.current) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          activationListenerRef.current
        );
        activationListenerRef.current = null;
      }
      if (activationTimeoutRef.current !== null) {
        clearTimeout(activationTimeoutRef.current);
        activationTimeoutRef.current = null;
      }
    };
  }, []);

  const onUpdateClick = useCallback((): Promise<void> => {
    // Guard: no concurrent calls
    if (isLoading) {
      return Promise.reject(new Error("Update already in progress"));
    }

    const registration = registrationRef.current;

    // Guard: waiting worker must exist
    if (!registration || registration.waiting === null) {
      setError("Update not available. Please refresh the page.");
      return Promise.reject(new Error("No waiting service worker"));
    }

    setIsLoading(true);
    setError(null);
    activationInFlightRef.current = true;

    return new Promise<void>((resolve, reject) => {
      // Clean up any previous activation listeners
      if (activationListenerRef.current) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          activationListenerRef.current
        );
        activationListenerRef.current = null;
      }
      if (activationTimeoutRef.current !== null) {
        clearTimeout(activationTimeoutRef.current);
        activationTimeoutRef.current = null;
      }

      // One-time controllerchange listener
      const onControllerChange = () => {
        // Clear timeout
        if (activationTimeoutRef.current !== null) {
          clearTimeout(activationTimeoutRef.current);
          activationTimeoutRef.current = null;
        }
        activationListenerRef.current = null;
        activationInFlightRef.current = false;
        // Reload — do NOT set isLoading = false (page is reloading)
        window.location.reload();
        resolve();
      };

      activationListenerRef.current = onControllerChange;
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange, {
        once: true,
      });

      // Post SKIP_WAITING (fire-and-forget)
      registration.waiting!.postMessage({ type: "SKIP_WAITING" });

      // 5-second timeout
      activationTimeoutRef.current = setTimeout(() => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
        activationListenerRef.current = null;
        activationInFlightRef.current = false;
        activationTimeoutRef.current = null;
        setIsLoading(false);
        setError(
          "Activation timeout. The update did not take effect within 5 seconds. Please refresh manually or try again."
        );
        reject(new Error("Activation timeout"));
      }, 5000);
    });
  }, [isLoading]);

  const onDismiss = useCallback((): void => {
    // No-op: dismissed state is managed inside the toast component
  }, []);

  return {
    updateAvailable,
    onUpdateClick,
    isLoading,
    error,
    onDismiss,
  };
}
