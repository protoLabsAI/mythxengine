"use client";

import React, { useState, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface TerminalWindowProps {
  /** Window title */
  title?: string;
  /** Terminal output lines */
  lines?: string[];
  /** Show scanline effect */
  scanlines?: boolean;
  /** Show blinking cursor */
  showCursor?: boolean;
  /** Enable typing animation for lines */
  animated?: boolean;
  /** Typing speed (ms per character) */
  typingSpeed?: number;
  /** Additional class names */
  className?: string;
  /** Child content (alternative to lines) */
  children?: React.ReactNode;
}

/**
 * TerminalWindow - CRT-style terminal display
 *
 * Sci-fi themed terminal with scanline overlay, CRT glow effects,
 * and optional typing animation. Perfect for system messages,
 * logs, and tech interfaces.
 *
 * @example
 * ```tsx
 * <TerminalWindow
 *   title="SYSTEM TERMINAL"
 *   lines={[
 *     "> Initializing neural interface...",
 *     "> Connection established.",
 *     "> Welcome, Operator."
 *   ]}
 *   animated
 *   scanlines
 * />
 * ```
 */
export function TerminalWindow({
  title = "TERMINAL",
  lines = [],
  scanlines = true,
  showCursor = true,
  animated = false,
  typingSpeed = 20,
  className,
  children,
}: TerminalWindowProps) {
  const [displayedLines, setDisplayedLines] = useState<string[]>(
    animated ? [] : lines
  );
  const [currentLineIndex, setCurrentLineIndex] = useState(0);
  const [currentCharIndex, setCurrentCharIndex] = useState(0);
  const [isTyping, setIsTyping] = useState(animated);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!animated || lines.length === 0) return;

    if (currentLineIndex >= lines.length) {
      setIsTyping(false);
      return;
    }

    const currentLine = lines[currentLineIndex];

    if (currentCharIndex < currentLine.length) {
      const timeoutId = setTimeout(() => {
        setDisplayedLines((prev) => {
          const newLines = [...prev];
          newLines[currentLineIndex] = currentLine.slice(0, currentCharIndex + 1);
          return newLines;
        });
        setCurrentCharIndex((prev) => prev + 1);
      }, typingSpeed);

      return () => clearTimeout(timeoutId);
    } else {
      // Move to next line
      const timeoutId = setTimeout(() => {
        setCurrentLineIndex((prev) => prev + 1);
        setCurrentCharIndex(0);
        setDisplayedLines((prev) => [...prev, ""]);
      }, 200);

      return () => clearTimeout(timeoutId);
    }
  }, [animated, lines, currentLineIndex, currentCharIndex, typingSpeed]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [displayedLines]);

  return (
    <div
      className={cn(
        "border-2 shadow-pixel-glow overflow-hidden",
        scanlines && "effect-scanlines",
        className
      )}
      style={{
        background: "var(--surface)",
        borderColor: "var(--primary)",
        color: "var(--primary)",
      }}
    >
      {/* Title bar */}
      <div
        className="flex items-center justify-between px-3 py-1 border-b"
        style={{
          background: "var(--primary)",
          borderColor: "var(--primary)",
        }}
      >
        <span
          className="font-terminal text-sm effect-crt"
          style={{ color: "var(--background)" }}
        >
          {title}
        </span>
        <div className="flex gap-1">
          <div
            className="w-2 h-2"
            style={{ background: "var(--error)" }}
          />
          <div
            className="w-2 h-2"
            style={{ background: "var(--warning)" }}
          />
          <div
            className="w-2 h-2"
            style={{ background: "var(--success)" }}
          />
        </div>
      </div>

      {/* Terminal content */}
      <div
        ref={containerRef}
        className="p-4 font-terminal text-base overflow-auto max-h-80 effect-crt"
        style={{ minHeight: "120px" }}
      >
        {children || (
          <>
            {displayedLines.map((line, index) => (
              <div key={index} className="whitespace-pre-wrap">
                {line}
                {index === displayedLines.length - 1 && isTyping && showCursor && (
                  <span
                    className="inline-block w-2 h-4 ml-0.5 animate-pixel-blink"
                    style={{ background: "var(--primary)" }}
                  />
                )}
              </div>
            ))}
            {!isTyping && showCursor && (
              <div>
                <span className="mr-1">&gt;</span>
                <span
                  className="inline-block w-2 h-4 animate-pixel-blink"
                  style={{ background: "var(--primary)" }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default TerminalWindow;
