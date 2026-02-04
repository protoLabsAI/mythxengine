"use client";

import { useState, useEffect } from "react";
import { ImageGenTestConnected } from "@/components/imagegen";

/**
 * ImageGen Test Page
 *
 * A standalone test page for the image generation service.
 * Creates a test session ID for WebSocket connection.
 */
export default function ImageGenTestPage() {
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    // Generate a test session ID or use a stored one
    const storedSessionId = localStorage.getItem("imagegen-test-session");
    if (storedSessionId) {
      setSessionId(storedSessionId);
    } else {
      const newSessionId = `test-imagegen-${Date.now()}`;
      localStorage.setItem("imagegen-test-session", newSessionId);
      setSessionId(newSessionId);
    }
  }, []);

  const handleResetSession = () => {
    const newSessionId = `test-imagegen-${Date.now()}`;
    localStorage.setItem("imagegen-test-session", newSessionId);
    setSessionId(newSessionId);
  };

  if (!sessionId) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
          <span className="font-pixel text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            INITIALIZING...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="font-pixel text-lg text-[var(--foreground)] uppercase tracking-wider">
              IMAGE GENERATION TEST
            </h1>
            <p className="text-sm text-[var(--foreground-muted)] mt-1">
              Session: <code className="text-[var(--accent)]">{sessionId}</code>
            </p>
          </div>
          <button
            onClick={handleResetSession}
            className="px-4 py-2 bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30 text-[var(--foreground)] font-pixel text-xs uppercase tracking-wider hover:border-[var(--primary)] transition-colors"
          >
            NEW SESSION
          </button>
        </div>

        {/* Connected ImageGen Test Component */}
        <ImageGenTestConnected sessionId={sessionId} />

        {/* Instructions */}
        <div className="mt-8 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <h2 className="font-pixel text-xs uppercase tracking-wider text-[var(--foreground-secondary)] mb-3">
            INSTRUCTIONS
          </h2>
          <ul className="text-sm text-[var(--foreground-muted)] space-y-2">
            <li>
              1. Ensure the <code>imagegen</code> Docker service is running:{" "}
              <code className="text-[var(--accent)]">docker compose up imagegen</code>
            </li>
            <li>
              2. Ensure the web server is running with WebSocket support:{" "}
              <code className="text-[var(--accent)]">pnpm dev</code>
            </li>
            <li>
              3. Check the connection status indicator above
            </li>
            <li>
              4. Enter a prompt and click GENERATE
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
