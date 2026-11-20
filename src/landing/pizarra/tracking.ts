import { track } from '../../analytics/events'
import type { AnalyticsEvent, HeroCtaParams, HeroCtaPlacement } from '../../analytics/events'

/** Umbrales de profundidad del recorrido del hero (porcentaje). */
export const DEPTH_STEPS = [25, 50, 75, 100] as const

/**
 * Devuelve una función que recibe el progreso del hero (0–1) y envía
 * `hero_scroll` una sola vez por umbral alcanzado (por visita a la landing).
 */
export function createDepthTracker(send: (event: AnalyticsEvent) => void = track) {
  const sent = new Set<number>()
  return (progress: number) => {
    for (const percent of DEPTH_STEPS) {
      if (progress >= percent / 100 - 0.001 && !sent.has(percent)) {
        sent.add(percent)
        send({ name: 'hero_scroll', params: { percent } })
      }
    }
  }
}

/** Un solo valor (`placement`) determina `location`: no hay combinaciones inválidas. */
export function heroCtaParams(placement: HeroCtaPlacement): HeroCtaParams {
  if (placement === 'cierre' || placement === 'demo') return { location: 'landing', placement }
  return { location: 'hero', placement }
}

export function trackHeroCta(kind: 'register' | 'login', placement: HeroCtaPlacement) {
  const params = heroCtaParams(placement)
  track(kind === 'register' ? { name: 'cta_crear_cuenta', params } : { name: 'cta_login', params })
}
