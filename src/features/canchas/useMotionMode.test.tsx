import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMotionMode, useViewportWidth } from './useMotionMode'

const wrapper =
  (path = '/venues') =>
  ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>

function stubMatchMedia(matches: (q: string) => boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

/** rAF manual: cada paso avanza el reloj `step` ms. */
function stubFrames(step: number) {
  const queue: FrameRequestCallback[] = []
  let now = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  return {
    run(frames: number) {
      for (let i = 0; i < frames && queue.length; i++) {
        now += step
        const cb = queue.shift() as FrameRequestCallback
        act(() => cb(now))
      }
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SCRUM-76 · useMotionMode (SPEC SCRUM-74 §7)', () => {
  it('3D por defecto', () => {
    const { result } = renderHook(() => useMotionMode(), { wrapper: wrapper() })
    expect(result.current).toBe('3d')
  })

  it('2D con ?reduced=1', () => {
    const { result } = renderHook(() => useMotionMode(), { wrapper: wrapper('/venues?reduced=1') })
    expect(result.current).toBe('2d')
  })

  it('2D con "reducir movimiento" o con alto < 480 px', () => {
    stubMatchMedia((q) => q.includes('prefers-reduced-motion'))
    expect(renderHook(() => useMotionMode(), { wrapper: wrapper() }).result.current).toBe('2d')
    stubMatchMedia((q) => q.includes('max-height'))
    expect(renderHook(() => useMotionMode(), { wrapper: wrapper() }).result.current).toBe('2d')
  })

  it('2D si el equipo es lento (< 40 fps en los primeros 2 s); 3D si va a 60 fps', () => {
    const slow = stubFrames(50) // 20 fps
    const { result } = renderHook(() => useMotionMode(), { wrapper: wrapper() })
    slow.run(60)
    expect(result.current).toBe('2d')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()

    const fast = stubFrames(16) // ~60 fps
    const r2 = renderHook(() => useMotionMode(), { wrapper: wrapper() })
    fast.run(200)
    expect(r2.result.current).toBe('3d')
  })

  it('useViewportWidth sigue el resize', () => {
    const { result } = renderHook(() => useViewportWidth())
    act(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
      window.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toBe(390)
  })
})

describe('SCRUM-76 · medición de fps con la pestaña oculta', () => {
  it('si la pestaña se oculta a mitad de la medición, se descarta y se vuelve a medir (sin falso "lento")', () => {
    const queue: FrameRequestCallback[] = []
    let now = 0
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => queue.splice(0, queue.length))
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    let visibility: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    const step = (ms: number, n: number) => {
      for (let i = 0; i < n && queue.length; i++) {
        now += ms
        const cb = queue.shift() as FrameRequestCallback
        act(() => cb(now))
      }
    }
    const { result } = renderHook(() => useMotionMode(), { wrapper: wrapper() })
    step(16, 20)
    // Oculta 30 s y vuelve: la medición vieja se descarta.
    act(() => {
      visibility = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    })
    now += 30_000
    act(() => {
      visibility = 'visible'
      document.dispatchEvent(new Event('visibilitychange'))
    })
    step(16, 200)
    expect(result.current).toBe('3d')
  })
})
