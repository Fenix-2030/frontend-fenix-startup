import { describe, expect, it } from 'vitest'
import type { HeroCtaParams } from '../../analytics/events'
import { heroCtaParams } from './tracking'

describe('SCRUM-87 · tipos y derivación de los CTA del hero', () => {
  it('solo `cierre` es location landing; el resto es hero', () => {
    expect(heroCtaParams('cierre')).toEqual({ location: 'landing', placement: 'cierre' })
    for (const placement of ['inicio', 'final', 'barra', 'cabecera'] as const) {
      expect(heroCtaParams(placement)).toEqual({ location: 'hero', placement })
    }
  })

  it('TypeScript rechaza combinaciones inválidas de location y placement', () => {
    // @ts-expect-error hero no admite el placement del cierre
    const a: HeroCtaParams = { location: 'hero', placement: 'cierre' }
    // @ts-expect-error landing solo admite el placement del cierre
    const b: HeroCtaParams = { location: 'landing', placement: 'inicio' }
    const ok: HeroCtaParams[] = [
      { location: 'hero', placement: 'barra' },
      { location: 'landing', placement: 'cierre' },
    ]
    expect([a, b, ok].length).toBe(3)
  })
})
