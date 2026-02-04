"use client";

import * as React from "react";
import { useImageGen } from "@/hooks/useImageGen";
import { ImageGenTest } from "./ImageGenTest";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ImageGenTestConnectedProps {
  /** Session ID for WebSocket connection */
  sessionId: string;
  /** Additional class names */
  className?: string;
  /** Connection timeout in ms (default: 10000) */
  connectionTimeout?: number;
}

type LoadingPhase = "initializing" | "connecting" | "ready" | "timeout" | "error";

/**
 * Connection loading overlay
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
    connecting: "CONNECTING TO SERVER...",
    ready: "CONNECTED",
    timeout: "CONNECTION TIMEOUT",
    error: "CONNECTION FAILED",
  };

  const isError = phase === "timeout" || phase === "error";

  return (
    <div className="min-h-[400px] flex items-center justify-center">
      <PixelWindow
        title={isError ? "CONNECTION ERROR" : "CONNECTING"}
        variant={isError ? "simple" : "default"}
        className={cn("w-80", isError && "border-[var(--error)]")}
      >
        <div className="flex flex-col items-center gap-4 py-4">
          {/* Spinner or error icon */}
          {isError ? (
            <div
              className="w-12 h-12 flex items-center justify-center text-2xl border-2 border-[var(--error)]"
              style={{ color: "var(--error)" }}
            >
              !
            </div>
          ) : (
            <div className="relative w-12 h-12">
              <div className="absolute inset-0 border-4 border-[var(--primary)] border-t-transparent animate-spin" />
              <div
                className="absolute inset-2 border-2 border-[var(--accent)] border-b-transparent animate-spin"
                style={{ animationDirection: "reverse", animationDuration: "0.75s" }}
              />
            </div>
          )}

          {/* Status message */}
          <div className="text-center">
            <p
              className="font-pixel text-xs uppercase tracking-wider"
              style={{ color: isError ? "var(--error)" : "var(--foreground)" }}
            >
              {messages[phase]}
            </p>
            <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mt-2 uppercase">
              STATE: {connectionState.toUpperCase()}
            </p>
          </div>

          {/* Retry button for errors */}
          {isError && (
            <Button
              variant="pixel"
              pixelFont
              size="sm"
              onClick={onRetry}
              className="mt-2"
            >
              RETRY CONNECTION
            </Button>
          )}

          {/* Help text */}
          {isError && (
            <p className="text-[10px] text-[var(--foreground-muted)] text-center max-w-[200px] mt-2">
              Ensure the web server is running with WebSocket support (pnpm dev)
            </p>
          )}
        </div>
      </PixelWindow>
    </div>
  );
}

/**
 * ImageGenTestConnected - Connected version using real WebSocket
 *
 * Wraps ImageGenTest with the useImageGen hook for live image generation.
 * Includes connection state management with loading and error states.
 */
export function ImageGenTestConnected({
  sessionId,
  className,
  connectionTimeout = 10000,
}: ImageGenTestConnectedProps) {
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
    // Force reconnection by remounting - increment key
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
    <ImageGenTest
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
    />
  );
}

export default ImageGenTestConnected;
