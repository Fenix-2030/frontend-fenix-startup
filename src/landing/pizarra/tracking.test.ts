import { describe, expect, it } from 'vitest'
import type { HeroCtaParams } from '../../analytics/events'
import { heroCtaParams } from './tracking'

describe('SCRUM-87 · tipos y derivación de los CTA del hero', () => {
  it('solo `cierre` y `demo` (SCRUM-72) son location landing; el resto es hero', () => {
    expect(heroCtaParams('cierre')).toEqual({ location: 'landing', placement: 'cierre' })
    expect(heroCtaParams('demo')).toEqual({ location: 'landing', placement: 'demo' })
    for (const placement of ['inicio', 'final', 'barra', 'cabecera'] as const) {
      expect(heroCtaParams(placement)).toEqual({ location: 'hero', placement })
    }
  })

  it('TypeScript rechaza combinaciones inválidas de location y placement', () => {
    // @ts-expect-error hero no admite el placement del cierre
    const a: HeroCtaParams = { location: 'hero', placement: 'cierre' }
    // @ts-expect-error landing solo admite los placements del cierre y de la demo
    const b: HeroCtaParams = { location: 'landing', placement: 'inicio' }
    // @ts-expect-error hero no admite el placement de la demo
    const c: HeroCtaParams = { location: 'hero', placement: 'demo' }
    const ok: HeroCtaParams[] = [
      { location: 'hero', placement: 'barra' },
      { location: 'landing', placement: 'cierre' },
    ]
    expect([a, b, c, ok].length).toBe(4)
  })
})
