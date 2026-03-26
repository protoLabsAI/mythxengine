"use client";

import { useState, useEffect, useCallback } from "react";
import { useImageGen } from "@/hooks/useImageGen";
import { ImageGenCompact } from "@/components/imagegen";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { GameSessionLayout, PageHeader } from "@/components/layouts";

export function ImageGenClient() {
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem("imagegen-session");
    if (stored) {
      setSessionId(stored);
    } else {
      const id = `imagegen-${Date.now()}`;
      localStorage.setItem("imagegen-session", id);
      setSessionId(id);
    }
  }, []);

  const handleResetSession = useCallback(() => {
    const id = `imagegen-${Date.now()}`;
    localStorage.setItem("imagegen-session", id);
    setSessionId(id);
  }, []);

  if (!sessionId) {
    return (
      <GameSessionLayout preset="retro" frameVariant="simple">
        <div className="h-full flex items-center justify-center bg-[var(--background)]">
          <PixelWindow title="CONNECTING" className="w-56">
            <div className="flex flex-col items-center gap-2 py-2">
              <div className="w-6 h-6 border-4 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
              <p className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                Preparing...
              </p>
            </div>
          </PixelWindow>
        </div>
      </GameSessionLayout>
    );
  }

  return (
    <GameSessionLayout preset="retro" frameVariant="simple">
      <div className="h-full flex flex-col bg-[var(--background)]">
        <PageHeader
          title="PIXEL GEN"
          borderColor="var(--accent)"
          nav={[{ label: "← MENU", href: "/" }]}
          actions={
            <Button
              variant="secondary"
              pixelFont
              size="sm"
              onClick={handleResetSession}
              className="h-6 text-[8px]"
            >
              Reset
            </Button>
          }
        />

        {/* Image gen fills remaining space */}
        <div className="flex-1 min-h-0">
          <ImageGenInner key={sessionId} sessionId={sessionId} />
        </div>
      </div>
    </GameSessionLayout>
  );
}

/** Inner component that uses the hook — keyed by sessionId for reset */
function ImageGenInner({ sessionId }: { sessionId: string }) {
  const {
    progress,
    result,
    error,
    isGenerating,
    isConnected,
    connectionState,
    generate,
    cancel,
    reset,
  } = useImageGen(sessionId);

  return (
    <ImageGenCompact
      progress={progress}
      result={result}
      error={error}
      isGenerating={isGenerating}
      isConnected={isConnected}
      connectionState={connectionState}
      onGenerate={generate}
      onCancel={cancel}
      onReset={reset}
      className="h-full"
    />
  );
}
