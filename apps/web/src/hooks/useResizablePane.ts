"use client";

/**
 * useResizablePane.ts — Custom drag-to-resize hook for split panes
 *
 * Provides resize state and drag handlers for a two-pane layout.
 * Supports both horizontal (left/right) and vertical (top/bottom) splits.
 * Uses mouse events on a drag handle divider element.
 *
 * Returns:
 * - topPercent: current top pane size as a percentage (0–100)
 * - isDragging: whether a drag is in progress
 * - handleMouseDown: attach to the drag handle element's onMouseDown
 */

import { useState, useCallback, useRef, useEffect } from "react";

export interface UseResizablePaneOptions {
  /** Initial top (or left) pane size percentage (default: 60) */
  defaultTopPercent?: number;
  /** Minimum top pane percentage (default: 20) */
  minTopPercent?: number;
  /** Maximum top pane percentage (default: 80) */
  maxTopPercent?: number;
}

export interface UseResizablePaneResult {
  topPercent: number;
  isDragging: boolean;
  handleMouseDown: (e: React.MouseEvent) => void;
}

export function useResizablePane({
  defaultTopPercent = 60,
  minTopPercent = 20,
  maxTopPercent = 80,
}: UseResizablePaneOptions = {}): UseResizablePaneResult {
  const [topPercent, setTopPercent] = useState(defaultTopPercent);
  const [isDragging, setIsDragging] = useState(false);

  // Track the container element for computing relative positions
  const containerRef = useRef<HTMLElement | null>(null);
  const startYRef = useRef<number>(0);
  const startPercentRef = useRef<number>(defaultTopPercent);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      startYRef.current = e.clientY;
      startPercentRef.current = topPercent;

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
    [topPercent]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;

      const containerRect = containerRef.current.getBoundingClientRect();
      const containerHeight = containerRect.height;
      if (containerHeight === 0) return;

      const deltaY = e.clientY - startYRef.current;
      const deltaPercent = (deltaY / containerHeight) * 100;
      const newPercent = startPercentRef.current + deltaPercent;

      setTopPercent(Math.min(maxTopPercent, Math.max(minTopPercent, newPercent)));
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
  }, [isDragging, minTopPercent, maxTopPercent]);

  return { topPercent, isDragging, handleMouseDown };
}
