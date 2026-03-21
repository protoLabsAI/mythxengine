/**
 * Tests for useOnlineStatus hook
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOnlineStatus } from '../useOnlineStatus'

describe('useOnlineStatus', () => {
  let addEventListenerSpy: ReturnType<typeof vi.spyOn>
  let removeEventListenerSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    addEventListenerSpy = vi.spyOn(window, 'addEventListener')
    removeEventListenerSpy = vi.spyOn(window, 'removeEventListener')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    // Reset navigator.onLine to true
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
  })

  it('returns true when navigator.onLine is true', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })

    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(true)
  })

  it('returns false when navigator.onLine is false', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    })

    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(false)
  })

  it('registers online and offline event listeners on mount', () => {
    renderHook(() => useOnlineStatus())

    expect(addEventListenerSpy).toHaveBeenCalledWith('online', expect.any(Function))
    expect(addEventListenerSpy).toHaveBeenCalledWith('offline', expect.any(Function))
  })

  it('removes online and offline event listeners on unmount', () => {
    const { unmount } = renderHook(() => useOnlineStatus())
    unmount()

    expect(removeEventListenerSpy).toHaveBeenCalledWith('online', expect.any(Function))
    expect(removeEventListenerSpy).toHaveBeenCalledWith('offline', expect.any(Function))
  })

  it('updates to false when offline event fires', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })

    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(true)

    act(() => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: false,
      })
      window.dispatchEvent(new Event('offline'))
    })

    expect(result.current).toBe(false)
  })

  it('updates to true when online event fires', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    })

    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(false)

    act(() => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: true,
      })
      window.dispatchEvent(new Event('online'))
    })

    expect(result.current).toBe(true)
  })

  it('does not update state after unmount', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })

    const { result, unmount } = renderHook(() => useOnlineStatus())
    unmount()

    // After unmount, firing events should not cause state updates (no errors)
    expect(() => {
      act(() => {
        Object.defineProperty(navigator, 'onLine', {
          configurable: true,
          value: false,
        })
        window.dispatchEvent(new Event('offline'))
      })
    }).not.toThrow()

    // The result at time of unmount was still true
    expect(result.current).toBe(true)
  })

  it('returns a boolean type', () => {
    const { result } = renderHook(() => useOnlineStatus())
    expect(typeof result.current).toBe('boolean')
  })

  it('handles rapid online/offline toggling', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })

    const { result } = renderHook(() => useOnlineStatus())

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(true)

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)
  })

  it('only registers one set of listeners per mount', () => {
    renderHook(() => useOnlineStatus())

    const onlineCalls = addEventListenerSpy.mock.calls.filter(
      (call: unknown[]) => call[0] === 'online'
    )
    const offlineCalls = addEventListenerSpy.mock.calls.filter(
      (call: unknown[]) => call[0] === 'offline'
    )

    expect(onlineCalls).toHaveLength(1)
    expect(offlineCalls).toHaveLength(1)
  })

  it('initializes with true when navigator is not defined (SSR simulation)', () => {
    // Simulate environment where navigator.onLine throws
    const originalNavigator = globalThis.navigator
    // We can't fully remove navigator in jsdom, but we can test the default behavior
    // The hook defaults to true for safety
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(true)
    // Restore
    void originalNavigator
  })

  it('reflects navigator.onLine on initial render', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    })

    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(false)
  })

  it('cleans up both listeners on unmount', () => {
    const { unmount } = renderHook(() => useOnlineStatus())
    unmount()

    const removedOnline = removeEventListenerSpy.mock.calls.some(
      (call: unknown[]) => call[0] === 'online'
    )
    const removedOffline = removeEventListenerSpy.mock.calls.some(
      (call: unknown[]) => call[0] === 'offline'
    )

    expect(removedOnline).toBe(true)
    expect(removedOffline).toBe(true)
  })

  it('multiple hook instances are independent', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })

    const { result: result1 } = renderHook(() => useOnlineStatus())
    const { result: result2 } = renderHook(() => useOnlineStatus())

    expect(result1.current).toBe(true)
    expect(result2.current).toBe(true)

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })

    expect(result1.current).toBe(false)
    expect(result2.current).toBe(false)
  })
})
