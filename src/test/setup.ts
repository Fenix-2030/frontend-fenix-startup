import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeAll } from 'vitest'

afterEach(() => {
  cleanup()
})

/*
 * SCRUM-190: las páginas del router son chunks diferidos (lazyPage). Se bajan antes de los tests
 * para que una ruta pinte en el primer render, como antes del code-splitting. Va en `beforeAll` (no
 * en el tope del archivo) para importar el router DESPUÉS de los `vi.mock` de cada test.
 */
beforeAll(async () => {
  const { preloadAllRoutes } = await import('../router')
  await preloadAllRoutes()
})

/*
 * SCRUM-53: jsdom no trae IntersectionObserver (todos los navegadores sí) y
 * Motion lo usa para `whileInView`/`useInView`. Este doble da cada elemento por
 * visible apenas se observa, como si la página estuviera scrolleada.
 */
if (typeof globalThis.IntersectionObserver === 'undefined') {
  class IntersectionObserverMock {
    readonly root = null
    readonly rootMargin = '0px'
    readonly thresholds = [0]
    private readonly callback: IntersectionObserverCallback
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback
    }
    observe(target: Element) {
      const entry = { isIntersecting: true, intersectionRatio: 1, target } as IntersectionObserverEntry
      this.callback([entry], this as unknown as IntersectionObserver)
    }
    unobserve() {}
    disconnect() {}
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  }
  globalThis.IntersectionObserver = IntersectionObserverMock as unknown as typeof IntersectionObserver
}

/*
 * SCRUM-118: jsdom no implementa window.scrollTo (avisa "Not implemented" en consola).
 * El detalle de cancha lo usa al abrir; en tests es un no-op.
 */
window.scrollTo = (() => undefined) as typeof window.scrollTo

/*
 * SCRUM-81: jsdom no implementa Canvas 2D (avisa "Not implemented" en consola) ni
 * URL.createObjectURL. Sin canvas, `getContext` devuelve null como un navegador sin 2D; los
 * tests del cartel usan un canvas falso (src/test/fakeCanvas.ts).
 */
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
if (typeof URL.createObjectURL !== 'function') {
  URL.createObjectURL = () => 'blob:test'
  URL.revokeObjectURL = () => undefined
}
