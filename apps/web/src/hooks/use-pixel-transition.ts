"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";

type TransitionStyle = "scanline" | "fade" | "wipe";

interface PixelTransitionOptions {
  style?: TransitionStyle;
}

export function usePixelTransition() {
  const router = useRouter();
  const isTransitioning = useRef(false);

  const navigate = useCallback(
    async (href: string, options: PixelTransitionOptions = {}) => {
      if (isTransitioning.current) return;

      // Check for View Transition API support and reduced motion preference
      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;

      if (!document.startViewTransition || prefersReducedMotion) {
        router.push(href);
        return;
      }

      isTransitioning.current = true;

      // Set transition style as CSS variable for pseudo-element targeting
      document.documentElement.dataset.transitionStyle =
        options.style ?? "scanline";

      const transition = document.startViewTransition(() => {
        router.push(href);
      });

      try {
        await transition.finished;
      } finally {
        isTransitioning.current = false;
        delete document.documentElement.dataset.transitionStyle;
      }
    },
    [router]
  );

  return { navigate, isTransitioning: isTransitioning.current };
}
