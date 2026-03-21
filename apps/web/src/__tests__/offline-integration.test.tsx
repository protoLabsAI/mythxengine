/**
 * Integration tests: useOnlineStatus + OfflineBanner working together
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { renderHook } from '@testing-library/react'
import { useState } from 'react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { OfflineBanner } from '@/components/ui/offline-banner'

/**
 * Composite component that wires useOnlineStatus into OfflineBanner
 */
function OfflineDetectionWidget() {
  const isOnline = useOnlineStatus()
  const [dismissed, setDismissed] = useState(false)
  const isOffline = !isOnline && !dismissed

  return (
    <div>
      <OfflineBanner isOffline={isOffline} onDismiss={() => setDismissed(true)} />
      <span data-testid="status">{isOnline ? 'online' : 'offline'}</span>
    </div>
  )
}

describe('Offline detection integration', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
  })

  it('shows no banner when navigator is online', () => {
    render(<OfflineDetectionWidget />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows banner when navigator goes offline', () => {
    render(<OfflineDetectionWidget />)

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })

    expect(screen.getByRole('alert')).toBeDefined()
  })

  it('hides banner when navigator comes back online', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    render(<OfflineDetectionWidget />)

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('status indicator reflects current online state', () => {
    render(<OfflineDetectionWidget />)
    expect(screen.getByTestId('status').textContent).toBe('online')

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })

    expect(screen.getByTestId('status').textContent).toBe('offline')
  })

  it('banner can be dismissed by clicking the dismiss button', () => {
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })

    render(<OfflineDetectionWidget />)
    expect(screen.getByRole('alert')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('banner can be dismissed with Escape key', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    render(<OfflineDetectionWidget />)

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('useOnlineStatus hook returns true initially when online', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(true)
  })

  it('useOnlineStatus hook returns false initially when offline', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    const { result } = renderHook(() => useOnlineStatus())
    expect(result.current).toBe(false)
  })

  it('OfflineBanner renders null when isOffline=false and has no DOM cost', () => {
    const { container } = render(<OfflineBanner isOffline={false} />)
    expect(container.firstChild).toBeNull()
  })

  it('multiple offline/online cycles work correctly', () => {
    render(<OfflineDetectionWidget />)

    // Go offline
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('alert')).toBeDefined()

    // Go back online
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('alert')).toBeNull()

    // Go offline again
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('alert')).toBeDefined()
  })
})
