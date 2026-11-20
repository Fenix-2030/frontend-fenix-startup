import { describe, expect, it } from 'vitest'
import css from './formacion.css?raw'

/**
 * SCRUM-203 · jsdom no aplica CSS: se fija leyendo la hoja. Solo tokens Pizarra, objetivos
 * táctiles ≥ 44 px, alto fijo de la cancha (sin salto al cargar Three.js) y arrastre sin scroll.
 */
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(selector: string): string {
  const bodies: string[] = []
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1].split(',').map((item) => item.trim()).includes(selector)) bodies.push(match[2])
  }
  if (bodies.length === 0) throw new Error(`regla ${selector} no encontrada`)
  return bodies.join('\n')
}

describe('formacion.css (SCRUM-203)', () => {
  it('sin colores literales: solo tokens --pz-*', () => {
    expect(clean).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(clean).not.toMatch(/rgba?\(/i)
  })

  it.each(['.pzf-back', '.pzf-seg__btn', '.pzf-btn', '.pzf-btn--sm', '.pzf-form', '.pzf-select'])(
    '%s mide al menos 44 px de alto',
    (selector) => {
      expect(ruleBody(selector)).toMatch(/min-height:\s*(4[4-9]|[5-9]\d)px/)
    },
  )

  it('la cancha tiene alto fijo antes de cargar la escena', () => {
    expect(ruleBody('.pzf-cancha')).toMatch(/height:\s*clamp\(/)
  })

  it('al arrastrar con el dedo la página no hace scroll ni selecciona texto', () => {
    const body = ruleBody(".pzf-cancha[data-interactive='true'] .pzf-cancha__canvas")
    expect(body).toContain('touch-action: none')
    expect(body).toContain('-webkit-user-select: none')
  })
})
