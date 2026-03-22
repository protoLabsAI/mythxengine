"use client";

/**
 * useResizablePane.ts — Custom drag-to-resize hook for split panes
 *
 * Provides resize state and drag handlers for a two-column layout.
 * Uses mouse events on a drag handle divider element.
 *
 * Returns:
 * - leftPercent: current left pane width as a percentage (0–100)
 * - isDragging: whether a drag is in progress
 * - handleMouseDown: attach to the drag handle element's onMouseDown
 */

import { useState, useCallback, useRef, useEffect } from "react";

export interface UseResizablePaneOptions {
  /** Initial left pane width percentage (default: 60) */
  defaultLeftPercent?: number;
  /** Minimum left pane percentage (default: 30) */
  minLeftPercent?: number;
  /** Maximum left pane percentage (default: 75) */
  maxLeftPercent?: number;
}

export interface UseResizablePaneResult {
  leftPercent: number;
  isDragging: boolean;
  handleMouseDown: (e: React.MouseEvent) => void;
}

export function useResizablePane({
  defaultLeftPercent = 60,
  minLeftPercent = 30,
  maxLeftPercent = 75,
}: UseResizablePaneOptions = {}): UseResizablePaneResult {
  const [leftPercent, setLeftPercent] = useState(defaultLeftPercent);
  const [isDragging, setIsDragging] = useState(false);

  // Track the container element for computing relative positions
  const containerRef = useRef<HTMLElement | null>(null);
  const startXRef = useRef<number>(0);
  const startPercentRef = useRef<number>(defaultLeftPercent);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      startXRef.current = e.clientX;
      startPercentRef.current = leftPercent;

      // Find container: walk up from the drag handle to the flex container
      let el: HTMLElement | null = e.currentTarget as HTMLElement;
      while (el && el.parentElement) {
        el = el.parentElement;
        if (el.dataset.splitContainer === "true") {
          containerRef.current = el;
          break;
        }
      }
    },
    [leftPercent]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const containerRect = containerRef.current.getBoundingClientRect();
      const containerWidth = containerRect.width;
      if (containerWidth === 0) return;

      const deltaX = e.clientX - startXRef.current;
      const deltaPercent = (deltaX / containerWidth) * 100;
      const newPercent = startPercentRef.current + deltaPercent;

      setLeftPercent(Math.min(maxLeftPercent, Math.max(minLeftPercent, newPercent)));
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
  }, [isDragging, minLeftPercent, maxLeftPercent]);

  return { leftPercent, isDragging, handleMouseDown };
}
