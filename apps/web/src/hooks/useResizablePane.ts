"use client";

/**
 * useResizablePane.ts — Custom drag-to-resize hook for split panes
 *
 * Provides resize state and drag handlers for a two-panel layout.
 * Supports both horizontal (left/right) and vertical (top/bottom) splitting.
 * Uses mouse events on a drag handle divider element.
 *
 * Returns:
 * - leftPercent: current top/left pane size as a percentage (0–100)
 * - isDragging: whether a drag is in progress
 * - handleMouseDown: attach to the drag handle element's onMouseDown
 */

import { useState, useCallback, useRef, useEffect } from "react";

export interface UseResizablePaneOptions {
  /** Initial top/left pane size percentage (default: 60) */
  defaultLeftPercent?: number;
  /** Minimum top/left pane percentage (default: 30) */
  minLeftPercent?: number;
  /** Maximum top/left pane percentage (default: 75) */
  maxLeftPercent?: number;
  /** Split direction: 'horizontal' (left/right) or 'vertical' (top/bottom). Default: 'horizontal' */
  direction?: "horizontal" | "vertical";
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
  direction = "horizontal",
}: UseResizablePaneOptions = {}): UseResizablePaneResult {
  const [leftPercent, setLeftPercent] = useState(defaultLeftPercent);
  const [isDragging, setIsDragging] = useState(false);

  // Track the container element for computing relative positions
  const containerRef = useRef<HTMLElement | null>(null);
  const startPosRef = useRef<number>(0);
  const startPercentRef = useRef<number>(defaultLeftPercent);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      startPosRef.current = direction === "vertical" ? e.clientY : e.clientX;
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
    [leftPercent, direction]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const containerRect = containerRef.current.getBoundingClientRect();

      if (direction === "vertical") {
        const containerHeight = containerRect.height;
        if (containerHeight === 0) return;
        const deltaY = e.clientY - startPosRef.current;
        const deltaPercent = (deltaY / containerHeight) * 100;
        const newPercent = startPercentRef.current + deltaPercent;
        setLeftPercent(Math.min(maxLeftPercent, Math.max(minLeftPercent, newPercent)));
      } else {
        const containerWidth = containerRect.width;
        if (containerWidth === 0) return;
        const deltaX = e.clientX - startPosRef.current;
        const deltaPercent = (deltaX / containerWidth) * 100;
        const newPercent = startPercentRef.current + deltaPercent;
        setLeftPercent(Math.min(maxLeftPercent, Math.max(minLeftPercent, newPercent)));
      }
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
  }, [isDragging, minLeftPercent, maxLeftPercent, direction]);

  return { leftPercent, isDragging, handleMouseDown };
}
