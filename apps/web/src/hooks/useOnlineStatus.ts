'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Hook returning a boolean tracking navigator.onLine state.
 * Returns true when online or in SSR context (navigator undefined).
 * Returns false when navigator.onLine is false.
 */
export function useOnlineStatus(): boolean {
  // SSR safety: default to true if navigator is undefined
  let initialOnline = true
  try {
    if (typeof navigator !== 'undefined') {
      initialOnline = navigator.onLine
    }
  } catch {
    // navigator access failed, default to true
  }

  const [isOnline, setIsOnline] = useState(initialOnline)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true

    // Re-read navigator.onLine inside effect to catch race conditions
    try {
      if (typeof navigator !== 'undefined') {
        const currentOnline = navigator.onLine
        if (currentOnline !== isOnline) {
          setIsOnline(currentOnline)
        }
      }
    } catch {
      // navigator access failed, keep current state
    }

    const handler = () => {
      if (mountedRef.current) {
        try {
          setIsOnline(navigator.onLine)
        } catch {
          // navigator access failed
        }
      }
    }

    window.addEventListener('online', handler)
    window.addEventListener('offline', handler)

    return () => {
      mountedRef.current = false
      window.removeEventListener('online', handler)
      window.removeEventListener('offline', handler)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return isOnline
}
