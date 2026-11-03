import { vi } from 'vitest'

/**
 * Utilidades de test del hero "Pizarra": jsdom no hace layout ni anima, así que
 * se simulan la geometría (rects), el reloj y los frames de requestAnimationFrame.
 */
export interface Geometry {
  W: number
  H: number
  /** Progreso de scroll del track que verá el motor. */
  p: number
}

export function installHarness(geo: Geometry) {
  let clock = 1000
  let queue: FrameRequestCallback[] = []
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.push(cb)
    return queue.length
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: geo.H })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: geo.W })
  const rect = (x: number, y: number, w: number, h: number) =>
    ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const fx = this.dataset.fx
    const compact = geo.W < 760
    if (fx === 'track') {
      const height = geo.H * 4
      return rect(0, -geo.p * (height - geo.H), geo.W, height)
    }
    if (fx === 'stage') return rect(0, 0, geo.W, geo.H)
    if (fx === 'text') return compact ? rect(0, 56, geo.W, 300) : rect(0, 64, 540, 420)
    return rect(0, 0, 0, 0)
  })
  return {
    /** Avanza `n` frames de `ms` milisegundos. */
    step(n = 1, ms = 16) {
      for (let i = 0; i < n; i++) {
        clock += ms
        const cbs = queue
        queue = []
        cbs.forEach((cb) => cb(clock))
      }
    },
    /** Mueve el scroll del track a `p` y avisa como lo haría el navegador. */
    scroll(p: number) {
      geo.p = p
      window.dispatchEvent(new Event('scroll'))
    },
    pending: () => queue.length,
  }
}

/** `matchMedia` falso: responde true a las consultas que contengan alguno de los textos. */
export function stubMatchMedia(...matching: string[]) {
  const listeners = new Set<() => void>()
  const mm = vi.fn((query: string) => ({
    matches: matching.some((m) => query.includes(m)),
    media: query,
    onchange: null,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
  vi.stubGlobal('matchMedia', mm)
  return {
    set(...next: string[]) {
      matching = next
      listeners.forEach((cb) => cb())
    },
  }
}
