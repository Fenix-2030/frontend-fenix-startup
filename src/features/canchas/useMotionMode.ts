import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMediaQuery } from '../../landing/pizarra/useMediaQuery'

/** Con menos alto que esto (teléfono en horizontal) la escena 3D no cabe: versión 2D. */
export const MIN_3D_HEIGHT = 480
/** Bajo estos fps medidos al montar, versión 2D (SPEC SCRUM-74 §7). */
export const MIN_FPS = 40
const PROBE_MS = 2000

/**
 * SCRUM-76 · '3d' o '2d' según "reducir movimiento" (en vivo), alto < 480 px, `?reduced=1`
 * (convención del hero, SCRUM-98) o equipo lento: si en 2 s seguidos con la pestaña visible
 * hay más de 10 frames y menos de 40 fps, queda en 2D para toda la visita.
 */
export function useMotionMode(): '3d' | '2d' {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  const short = useMediaQuery(`(max-height: ${MIN_3D_HEIGHT - 1}px)`)
  const [params] = useSearchParams()
  const forced = params.get('reduced') === '1'
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function' || typeof performance === 'undefined') return undefined
    let frames = 0
    let raf = 0
    let t0 = 0
    let done = false
    const tick = (t: number) => {
      frames++
      if (t - t0 < PROBE_MS) {
        raf = requestAnimationFrame(tick)
        return
      }
      done = true
      const fps = frames / ((t - t0) / 1000)
      if (frames > 10 && fps < MIN_FPS) setSlow(true)
    }
    const start = () => {
      cancelAnimationFrame(raf)
      frames = 0
      t0 = performance.now()
      raf = requestAnimationFrame(tick)
    }
    // Solo se mide con la pestaña visible: si se oculta a mitad, se descarta y se vuelve a medir.
    const onVisibility = () => {
      if (done) return
      if (document.visibilityState === 'hidden') cancelAnimationFrame(raf)
      else start()
    }
    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return reduce || short || forced || slow ? '2d' : '3d'
}

/** Ancho del viewport, reactivo. */
export function useViewportWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 390 : window.innerWidth))
  useEffect(() => {
    const onResize = () => setW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return w
}
