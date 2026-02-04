"use client";

import * as React from "react";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ImageGenErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

/**
 * Error boundary for ImageGen components
 * Catches React errors and displays a pixel-styled error UI
 */
export class ImageGenErrorBoundary extends React.Component<
  ImageGenErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ImageGenErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ImageGenErrorBoundary] Caught error:", error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[400px] flex items-center justify-center p-4">
          <PixelWindow
            title="RUNTIME ERROR"
            variant="simple"
            className="w-full max-w-md border-[var(--error)]"
          >
            <div className="flex flex-col gap-4">
              {/* Error icon */}
              <div className="flex justify-center">
                <div
                  className="w-16 h-16 flex items-center justify-center text-3xl border-4 border-[var(--error)]"
                  style={{ color: "var(--error)" }}
                >
                  X
                </div>
              </div>

              {/* Error message */}
              <div className="text-center">
                <p className="font-pixel text-xs uppercase tracking-wider text-[var(--error)]">
                  COMPONENT CRASHED
                </p>
                <p className="text-sm text-[var(--foreground-muted)] mt-2">
                  {this.state.error?.message || "An unexpected error occurred"}
                </p>
              </div>

              {/* Stack trace (collapsible) */}
              {this.state.error?.stack && (
                <details className="mt-2">
                  <summary className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-muted)] cursor-pointer">
                    STACK TRACE
                  </summary>
                  <pre className="mt-2 p-2 bg-[var(--background)] border border-[var(--foreground-muted)]/30 text-[10px] text-[var(--foreground-muted)] overflow-auto max-h-32">
                    {this.state.error.stack}
                  </pre>
                </details>
              )}

              {/* Reset button */}
              <Button
                variant="pixel"
                pixelFont
                onClick={this.handleReset}
                className="w-full"
              >
                TRY AGAIN
              </Button>
            </div>
          </PixelWindow>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ImageGenErrorBoundary;
