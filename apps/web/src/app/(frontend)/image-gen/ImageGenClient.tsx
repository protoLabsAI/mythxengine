"use client";

import { useState, useEffect, useCallback } from "react";
import { Spinner } from "@mythxengine/glyphkit";
import { useImageGen } from "@/hooks/useImageGen";
import { ImageGenCompact } from "@/components/imagegen";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { AppShell, AppBar } from "@/components/layouts";
import { ConfigSetupGate } from "@/components/settings";
import {
  createStandaloneImageGenSessionId,
  isStandaloneImageGenSessionId,
} from "@/lib/imagegen-session";

export function ImageGenClient() {
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem("imagegen-session");
    if (stored && isStandaloneImageGenSessionId(stored)) {
      setSessionId(stored);
    } else {
      const id = createStandaloneImageGenSessionId();
      localStorage.setItem("imagegen-session", id);
      setSessionId(id);
    }
  }, []);

  const handleResetSession = useCallback(() => {
    const id = createStandaloneImageGenSessionId();
    localStorage.setItem("imagegen-session", id);
    setSessionId(id);
  }, []);

  if (!sessionId) {
    return (
      <AppShell withSettings>
        <AppBar breadcrumbs={[{ label: "Home", href: "/" }, { label: "Pixel Gen" }]} />
        <main className="flex-1 min-h-0 flex items-center justify-center bg-[var(--background)]">
          <PixelWindow title="CONNECTING" className="w-56">
            <div className="flex flex-col items-center gap-2 py-2">
              <Spinner />
              <p className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
                Preparing...
              </p>
            </div>
          </PixelWindow>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell withSettings>
      <AppBar
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Pixel Gen" }]}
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
      <ConfigSetupGate requires="imagegen">
        {/* Image gen fills remaining space */}
        <main className="flex-1 min-h-0 bg-[var(--background)]">
          <ImageGenInner key={sessionId} sessionId={sessionId} />
        </main>
      </ConfigSetupGate>
    </AppShell>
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
