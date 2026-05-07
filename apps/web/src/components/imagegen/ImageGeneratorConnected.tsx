"use client";

import * as React from "react";
import { useImageGen } from "@/hooks/useImageGen";
import { ImageGenerator } from "./ImageGenerator";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { EntityContext, ImageGenResult } from "@/hooks/useImageGen";

export interface ImageGeneratorConnectedProps {
  /** Session ID for WebSocket connection */
  sessionId: string;
  /** Additional class names */
  className?: string;
  /** Connection timeout in ms (default: 10000) */
  connectionTimeout?: number;
  /** Pre-filled entity context (for entity-linked use) */
  entityContext?: EntityContext;
  /** Callback when image generation completes */
  onImageGenerated?: (result: ImageGenResult) => void;
}

type LoadingPhase = "initializing" | "connecting" | "ready" | "timeout" | "error";

/**
 * Connection loading overlay (compact version)
 */
function ConnectionOverlay({
  phase,
  connectionState,
  onRetry,
}: {
  phase: LoadingPhase;
  connectionState: string;
  onRetry: () => void;
}) {
  const messages: Record<LoadingPhase, string> = {
    initializing: "INITIALIZING...",
    connecting: "CONNECTING...",
    ready: "CONNECTED",
    timeout: "TIMEOUT",
    error: "FAILED",
  };

  const isError = phase === "timeout" || phase === "error";

  return (
    <div className="min-h-[300px] flex items-center justify-center">
      <PixelWindow
        title={isError ? "ERROR" : "CONNECTING"}
        variant={isError ? "simple" : "default"}
        className={cn("w-64", isError && "border-[var(--error)]")}
      >
        <div className="flex flex-col items-center gap-3 py-3">
          {/* Spinner or error icon */}
          {isError ? (
            <div
              className="w-10 h-10 flex items-center justify-center text-[length:var(--typo-title)] border-2 border-[var(--error)]"
              style={{ color: "var(--error)" }}
            >
              !
            </div>
          ) : (
            <div className="relative w-10 h-10">
              <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
            </div>
          )}

          {/* Status message */}
          <div className="text-center">
            <p
              className="font-pixel text-[10px] uppercase tracking-wider"
              style={{ color: isError ? "var(--error)" : "var(--foreground)" }}
            >
              {messages[phase]}
            </p>
            <p className="font-pixel text-[8px] text-[var(--foreground-muted)] mt-1 uppercase">
              {connectionState.toUpperCase()}
            </p>
          </div>

          {/* Retry button for errors */}
          {isError && (
            <Button variant="pixel" pixelFont size="sm" onClick={onRetry}>
              RETRY
            </Button>
          )}
        </div>
      </PixelWindow>
    </div>
  );
}

/**
 * ImageGeneratorConnected - Connected version using real WebSocket
 *
 * Wraps ImageGenerator with the useImageGen hook for live image generation.
 * Includes connection state management with loading and error states.
 *
 * @example
 * ```tsx
 * <ImageGeneratorConnected
 *   sessionId="session-123"
 *   entityContext={{
 *     worldPackId: "world-abc",
 *     entityType: "npc",
 *     entityId: "npc-456",
 *     imageRole: "portrait",
 *   }}
 *   onImageGenerated={(result) => console.log("Generated:", result)}
 * />
 * ```
 */
export function ImageGeneratorConnected({
  sessionId,
  className,
  connectionTimeout = 10000,
  entityContext,
  onImageGenerated,
}: ImageGeneratorConnectedProps) {
  const [loadingPhase, setLoadingPhase] = React.useState<LoadingPhase>("initializing");
  const [retryCount, setRetryCount] = React.useState(0);
  const timeoutRef = React.useRef<NodeJS.Timeout | null>(null);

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

  // Handle connection state changes
  React.useEffect(() => {
    if (isConnected) {
      setLoadingPhase("ready");
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    } else if (connectionState === "connecting") {
      setLoadingPhase("connecting");
    } else if (connectionState === "error") {
      setLoadingPhase("error");
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    } else if (connectionState === "disconnected" && loadingPhase !== "initializing") {
      // Only set error if we were previously connected or connecting
      if (loadingPhase === "ready" || loadingPhase === "connecting") {
        setLoadingPhase("error");
      }
    }
  }, [isConnected, connectionState, loadingPhase]);

  // Set up connection timeout
  React.useEffect(() => {
    if (loadingPhase === "initializing" || loadingPhase === "connecting") {
      timeoutRef.current = setTimeout(() => {
        if (!isConnected) {
          setLoadingPhase("timeout");
        }
      }, connectionTimeout);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [loadingPhase, isConnected, connectionTimeout, retryCount]);

  // Handle retry
  const handleRetry = React.useCallback(() => {
    setLoadingPhase("initializing");
    setRetryCount((c) => c + 1);
  }, []);

  // Show loading overlay if not ready
  if (loadingPhase !== "ready") {
    return (
      <div className={className} key={retryCount}>
        <ConnectionOverlay
          phase={loadingPhase}
          connectionState={connectionState}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  return (
    <ImageGenerator
      progress={progress}
      result={result}
      error={error}
      isGenerating={isGenerating}
      isConnected={isConnected}
      connectionState={connectionState}
      onGenerate={generate}
      onCancel={cancel}
      onReset={reset}
      className={className}
      entityContext={entityContext}
      onImageGenerated={onImageGenerated}
    />
  );
}

export default ImageGeneratorConnected;
