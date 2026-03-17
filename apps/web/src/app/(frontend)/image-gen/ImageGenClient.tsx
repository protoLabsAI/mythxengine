"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { ImageGenTestConnected, ImageGenErrorBoundary } from "@/components/imagegen";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { GameSessionLayout } from "@/components/layouts";

function LoadingFallback() {
  return (
    <div className="min-h-[400px] flex items-center justify-center">
      <PixelWindow title="LOADING" className="w-64">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative w-12 h-12">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
          </div>
          <p className="font-pixel text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            LOADING...
          </p>
        </div>
      </PixelWindow>
    </div>
  );
}

function InitializingSession() {
  return (
    <div className="h-full flex items-center justify-center">
      <PixelWindow title="INITIALIZING" className="w-72">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="relative w-12 h-12">
            <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
          </div>
          <p className="font-pixel text-xs uppercase tracking-wider text-[var(--foreground)]">
            PREPARING IMAGE GEN...
          </p>
          <p className="text-[10px] text-[var(--foreground-muted)] text-center">
            Connecting to service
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
    }, 300);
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
        {/* Header */}
        <div
          className="px-4 py-2 border-b-4 flex items-center justify-between flex-shrink-0"
          style={{ background: "var(--primary)", borderColor: "var(--accent)" }}
        >
          <h1
            className="font-pixel text-[10px] uppercase tracking-wider"
            style={{ color: "var(--primary-foreground)" }}
          >
            Image Generation
          </h1>
          <div className="flex items-center gap-2">
            <span className="text-[8px] font-pixel text-[var(--primary-foreground)]/60">
              {sessionId.slice(0, 16)}...
            </span>
            <Button variant="secondary" pixelFont size="sm" onClick={handleResetSession}>
              New Session
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4">
          <div className="max-w-4xl mx-auto">
            <ImageGenErrorBoundary key={errorBoundaryKey} onReset={handleErrorReset}>
              <Suspense fallback={<LoadingFallback />}>
                <ImageGenTestConnected sessionId={sessionId} connectionTimeout={15000} />
              </Suspense>
            </ImageGenErrorBoundary>
          </div>
        </div>
      </div>
    </GameSessionLayout>
  );
}
