"use client";

import * as React from "react";
import { useImageGen } from "@/hooks/useImageGen";
import { ImageGenTest } from "./ImageGenTest";

export interface ImageGenTestConnectedProps {
  /** Session ID for WebSocket connection */
  sessionId: string;
  /** Additional class names */
  className?: string;
}

/**
 * ImageGenTestConnected - Connected version using real WebSocket
 *
 * Wraps ImageGenTest with the useImageGen hook for live image generation.
 * Requires a valid session ID and running imagegen service.
 */
export function ImageGenTestConnected({
  sessionId,
  className,
}: ImageGenTestConnectedProps) {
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
