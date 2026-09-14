"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { ImageGenTestConnected, ImageGenErrorBoundary } from "@/components/imagegen";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import {
  createStandaloneImageGenSessionId,
  isStandaloneImageGenSessionId,
} from "@/lib/imagegen-session";

/**
 * Loading fallback for Suspense
 */
function LoadingFallback() {
  return (
    <div className="min-h-[400px] flex items-center justify-center">
      <PixelWindow title="LOADING" className="w-64">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative w-12 h-12">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
          </div>
          <p className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-muted)]">
            LOADING COMPONENT...
          </p>
        </div>
      </PixelWindow>
    </div>
  );
}

/**
 * Session initializing state
 */
function InitializingSession() {
  return (
    <div className="min-h-screen bg-[var(--background)] flex items-center justify-center">
      <PixelWindow title="INITIALIZING" className="w-72">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative w-12 h-12">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
            <div
              className="absolute inset-2 border-2 border-[var(--accent)] border-b-transparent animate-spin"
              style={{ animationDirection: "reverse", animationDuration: "0.75s" }}
            />
          </div>
          <p className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground)]">
            CREATING TEST SESSION...
          </p>
          <p className="text-[10px] text-[var(--foreground-muted)] text-center">
            Preparing WebSocket connection
          </p>
        </div>
      </PixelWindow>
    </div>
  );
}

/**
 * ImageGen Test Page
 *
 * A standalone test page for the image generation service.
 * Creates a test session ID for WebSocket connection.
 */
export default function ImageGenTestPage() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [errorBoundaryKey, setErrorBoundaryKey] = useState(0);

  useEffect(() => {
    // Small delay to show initialization state
    const timer = setTimeout(() => {
      // Generate a test session ID or use a stored one
      const storedSessionId = localStorage.getItem("imagegen-test-session");
      if (storedSessionId && isStandaloneImageGenSessionId(storedSessionId)) {
        setSessionId(storedSessionId);
      } else {
        const newSessionId = createStandaloneImageGenSessionId();
        localStorage.setItem("imagegen-test-session", newSessionId);
        setSessionId(newSessionId);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, []);

  const handleResetSession = useCallback(() => {
    const newSessionId = createStandaloneImageGenSessionId();
    localStorage.setItem("imagegen-test-session", newSessionId);
    setSessionId(newSessionId);
    setErrorBoundaryKey((k) => k + 1);
  }, []);

  const handleErrorReset = useCallback(() => {
    setErrorBoundaryKey((k) => k + 1);
  }, []);

  if (!sessionId) {
    return <InitializingSession />;
  }

  return (
    <div className="min-h-screen bg-[var(--background)] p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-pixel text-[length:var(--typo-heading)] md:text-[length:var(--typo-title)] text-[var(--foreground)] uppercase tracking-wider">
              IMAGE GENERATION TEST
            </h1>
            <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mt-1 break-all">
              Session: <code className="text-[var(--accent)] text-[10px]">{sessionId}</code>
            </p>
          </div>
          <Button variant="secondary" pixelFont size="sm" onClick={handleResetSession}>
            NEW SESSION
          </Button>
        </div>

        {/* Error Boundary wrapped component */}
        <ImageGenErrorBoundary key={errorBoundaryKey} onReset={handleErrorReset}>
          <Suspense fallback={<LoadingFallback />}>
            <ImageGenTestConnected sessionId={sessionId} connectionTimeout={15000} />
          </Suspense>
        </ImageGenErrorBoundary>

        {/* Instructions */}
        <div className="mt-8 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <h2 className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)] mb-3">
            SETUP INSTRUCTIONS
          </h2>
          <ol className="text-[length:var(--typo-body)] text-[var(--foreground-muted)] space-y-3 list-decimal list-inside">
            <li>
              Start the imagegen Docker service:
              <code className="block mt-1 ml-4 text-[var(--accent)] text-[length:var(--typo-label)] bg-[var(--background)] p-2 border border-[var(--foreground-muted)]/20">
                docker compose up imagegen
              </code>
            </li>
            <li>
              Ensure the web server is running with WebSocket support:
              <code className="block mt-1 ml-4 text-[var(--accent)] text-[length:var(--typo-label)] bg-[var(--background)] p-2 border border-[var(--foreground-muted)]/20">
                pnpm dev
              </code>
            </li>
            <li>
              Wait for the connection status to show{" "}
              <span className="text-[var(--success)]">CONNECTED</span>
            </li>
            <li>Enter a prompt and click GENERATE</li>
          </ol>
        </div>

        {/* Service status */}
        <div className="mt-4 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <h2 className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground-secondary)] mb-3">
            SERVICE STATUS CHECK
          </h2>
          <code className="block text-[var(--accent)] text-[length:var(--typo-label)] bg-[var(--background)] p-2 border border-[var(--foreground-muted)]/20">
            docker compose ps
          </code>
          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mt-2">
            The <code>imagegen</code> service should show as{" "}
            <span className="text-[var(--success)]">running</span>
          </p>
        </div>
      </div>
    </div>
  );
}
