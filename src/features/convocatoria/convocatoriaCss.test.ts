import { describe, expect, it } from 'vitest'
import css from './convocatoria.css?raw'

/**
 * SCRUM-227 (AC8) · jsdom no aplica CSS: los objetivos táctiles ≥ 44 px, la regla D6 (solo tokens)
 * y `prefers-reduced-motion` se fijan leyendo la hoja (mismo criterio que cierreCss.test).
 */
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(selector: string): string {
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

describe('convocatoria.css · objetivos táctiles ≥ 44 px', () => {
  it.each(['.pzcv-btn', '.pzcv-btn--choice', '.pzcv-ficha', '.pzcv-back', '.pzcv-menu__item'])('%s: alto mínimo ≥ 44 px', (selector) => {
    const body = ruleBody(selector)
    expect(Math.max(px(body, 'min-height'), px(body, 'height'))).toBeGreaterThanOrEqual(44)
  })

  it.each(['.pzcv-btn', '.pzcv-ficha', '.pzcv-back'])('%s: ancho mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-width')).toBeGreaterThanOrEqual(44)
  })
})

describe('convocatoria.css · color, foco y movimiento', () => {
  it('regla D6: solo tokens Pizarra, sin colores sueltos', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/)
  })

  it('el azul es solo del botón principal y la selección va en amarillo', () => {
    const blues = clean.split('\n').filter((line) => line.includes('var(--pz-azul'))
    expect(blues.length).toBeGreaterThan(0)
    expect(ruleBody('.pzcv-btn--primary')).toMatch(/background: var\(--pz-azul\)/)
    expect(ruleBody(".pzcv-btn--choice[aria-pressed='true']")).toMatch(/background: var\(--pz-amarillo\)/)
    // Fuera de .pzcv-btn--primary (y su hover) nadie pinta azul.
    const outside = clean.replace(/\.pzcv-btn--primary(:hover)? \{[^}]*\}/g, '')
    expect(outside).not.toMatch(/--pz-azul/)
  })

  it('el ítem resaltado del menú lleva foco amarillo de 3 px', () => {
    expect(ruleBody('.pzcv-menu__item[data-highlighted]')).toMatch(/outline: 3px solid var\(--pz-amarillo\)/)
  })

  it('no declara animaciones y apaga las transiciones con prefers-reduced-motion', () => {
    expect(clean).not.toMatch(/animation|@keyframes/)
    const at = clean.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(at).toBeGreaterThan(-1)
    expect(clean.slice(at)).toMatch(/\.pzcv-btn,\s*\.pzcv-ficha\s*{\s*transition: none;/)
  })
})
