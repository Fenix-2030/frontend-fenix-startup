import { describe, expect, it } from 'vitest'
import asistenciaCss from './asistencia.css?raw'

/**
 * SCRUM-229 (AC7) · jsdom no aplica CSS: áreas táctiles, tokens, azul único y movimiento se fijan
 * leyendo la hoja (mismo criterio que cierreCss.test).
 */
const clean = asistenciaCss.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(selector: string): string {
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

describe('asistencia.css · objetivos táctiles ≥ 44 px', () => {
  it.each(['.pza-btn', '.pza-btn--primary', '.pza-back', '.pza-check', '.pza-access'])('%s: alto mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it.each(['.pza-btn', '.pza-back', '.pza-check'])('%s: ancho mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-width')).toBeGreaterThanOrEqual(44)
  })
})

describe('asistencia.css · Pizarra', () => {
  it('solo tokens, sin colores sueltos', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/)
  })

  it('el azul solo pinta el botón principal; la casilla marcada va en amarillo', () => {
    const blues = clean.split('}').filter((rule) => /var\(--pz-azul/.test(rule)).map((rule) => rule.split('{')[0].trim())
    expect(blues).toEqual(['.pza-btn--primary', '.pza-btn--primary:hover'])
    expect(ruleBody('.pza-check input')).toMatch(/accent-color: var\(--pz-amarillo\)/)
  })

  it('sin animaciones y transiciones apagadas con prefers-reduced-motion', () => {
    expect(clean).not.toMatch(/animation|@keyframes/)
    const at = clean.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(at).toBeGreaterThan(-1)
    expect(clean.slice(at)).toMatch(/\.pza-btn\s*{\s*transition: none;/)
  })
})
