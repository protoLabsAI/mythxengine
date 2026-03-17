"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { ImageGenTestConnected, ImageGenErrorBoundary } from "@/components/imagegen";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { GameSessionLayout } from "@/components/layouts";

function LoadingFallback() {
  return (
    <div className="h-full flex items-center justify-center">
      <PixelWindow title="LOADING" className="w-64">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative w-8 h-8">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
          </div>
          <p className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground-muted)]">
            Loading...
          </p>
        </div>
      </PixelWindow>
    </div>
  );
}

function InitializingSession() {
  return (
    <div className="h-full flex items-center justify-center">
      <PixelWindow title="CONNECTING" className="w-64">
        <div className="flex flex-col items-center gap-3 py-3">
          <div className="relative w-8 h-8">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
          </div>
          <p className="font-pixel text-[8px] uppercase tracking-wider text-[var(--foreground)]">
            Preparing Image Gen...
          </p>
        </div>
      </PixelWindow>
    </div>
  );
}

export function ImageGenClient() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [errorBoundaryKey, setErrorBoundaryKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const storedSessionId = localStorage.getItem("imagegen-session");
      if (storedSessionId) {
        setSessionId(storedSessionId);
      } else {
        const newSessionId = `imagegen-${Date.now()}`;
        localStorage.setItem("imagegen-session", newSessionId);
        setSessionId(newSessionId);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, []);

  const handleResetSession = useCallback(() => {
    const newSessionId = `imagegen-${Date.now()}`;
    localStorage.setItem("imagegen-session", newSessionId);
    setSessionId(newSessionId);
    setErrorBoundaryKey((k) => k + 1);
  }, []);

  const handleErrorReset = useCallback(() => {
    setErrorBoundaryKey((k) => k + 1);
  }, []);

  if (!sessionId) {
    return (
      <GameSessionLayout preset="retro" frameVariant="simple">
        <InitializingSession />
      </GameSessionLayout>
    );
  }

  return (
    <GameSessionLayout preset="retro" frameVariant="simple">
      <div className="h-full flex flex-col bg-[var(--background)]">
        {/* Compact header with back nav */}
        <div
          className="px-4 py-2 border-b-4 flex items-center justify-between flex-shrink-0"
          style={{ background: "var(--primary)", borderColor: "var(--accent)" }}
        >
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="font-pixel text-[10px] text-[var(--primary-foreground)]/60 hover:text-[var(--primary-foreground)] transition-none"
              title="Back to menu"
            >
              &larr;
            </Link>
            <h1
              className="font-pixel text-[10px] uppercase tracking-wider"
              style={{ color: "var(--primary-foreground)" }}
            >
              Image Gen
            </h1>
          </div>
          <Button variant="secondary" pixelFont size="sm" onClick={handleResetSession}>
            Reset
          </Button>
        </div>

        {/* Content — fills viewport, no max-width constraint */}
        <div className="flex-1 overflow-auto min-h-0">
          <ImageGenErrorBoundary key={errorBoundaryKey} onReset={handleErrorReset}>
            <Suspense fallback={<LoadingFallback />}>
              <ImageGenTestConnected sessionId={sessionId} connectionTimeout={15000} />
            </Suspense>
          </ImageGenErrorBoundary>
        </div>
      </div>
    </GameSessionLayout>
  );
}
