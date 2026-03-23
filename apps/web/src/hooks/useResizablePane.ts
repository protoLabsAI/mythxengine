"use client";

/**
 * useResizablePane.ts — Custom drag-to-resize hook for split panes
 *
 * Provides resize state and drag handlers for a two-pane layout.
 * Supports both horizontal (left/right) and vertical (top/bottom) splits.
 */

import { useState, useCallback, useRef, useEffect } from "react";

export interface UseResizablePaneOptions {
  /** Initial left (or top) pane size percentage (default: 60) */
  defaultPercent?: number;
  /** Minimum pane percentage (default: 20) */
  minPercent?: number;
  /** Maximum pane percentage (default: 80) */
  maxPercent?: number;
  /** Split direction (default: "horizontal" = left/right) */
  direction?: "horizontal" | "vertical";
}

export interface UseResizablePaneResult {
  /** Renamed for clarity — works as left% or top% depending on direction */
  splitPercent: number;
  /** Also export as topPercent for backwards compat */
  topPercent: number;
  isDragging: boolean;
  handleMouseDown: (e: React.MouseEvent) => void;
}

export function useResizablePane({
  defaultPercent = 60,
  minPercent = 20,
  maxPercent = 80,
  direction = "horizontal",
}: UseResizablePaneOptions = {}): UseResizablePaneResult {
  const [splitPercent, setSplitPercent] = useState(defaultPercent);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLElement | null>(null);
  const startPosRef = useRef<number>(0);
  const startPercentRef = useRef<number>(defaultPercent);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      startPosRef.current = direction === "horizontal" ? e.clientX : e.clientY;
      startPercentRef.current = splitPercent;

      let el: HTMLElement | null = e.currentTarget as HTMLElement;
      while (el && el.parentElement) {
        el = el.parentElement;
        if (el.dataset.splitContainer === "true") {
          containerRef.current = el;
          break;
        }
      }
    },
    [splitPercent, direction]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const size = direction === "horizontal" ? rect.width : rect.height;
      if (size === 0) return;

      const pos = direction === "horizontal" ? e.clientX : e.clientY;
      const delta = pos - startPosRef.current;
      const deltaPercent = (delta / size) * 100;
      const newPercent = startPercentRef.current + deltaPercent;

      setSplitPercent(Math.min(maxPercent, Math.max(minPercent, newPercent)));
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, minPercent, maxPercent, direction]);

  return { splitPercent, topPercent: splitPercent, isDragging, handleMouseDown };
}
