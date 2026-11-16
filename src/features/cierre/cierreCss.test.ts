import { describe, expect, it } from 'vitest'
import cierreCss from './cierre.css?raw'

/**
 * SCRUM-198 (AC-6) · jsdom no aplica CSS: los objetivos táctiles ≥ 44 px y el respeto a
 * `prefers-reduced-motion` se fijan leyendo la hoja (mismo criterio que muroCss.test).
 */
const clean = cierreCss.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(selector: string): string {
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

describe('cierre.css · objetivos táctiles ≥ 44 px (SCRUM-198)', () => {
  it.each(['.pzr-btn', '.pzr-btn--primary', '.pzr-btn--link', '.pzr-step', '.pzr-back'])('%s: alto mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it.each(['.pzr-btn', '.pzr-step', '.pzr-back'])('%s: ancho mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-width')).toBeGreaterThanOrEqual(44)
  })
})

describe('cierre.css · movimiento y tokens', () => {
  it('no declara animaciones y apaga las transiciones con prefers-reduced-motion', () => {
    expect(clean).not.toMatch(/animation|@keyframes/)
    const at = clean.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(at).toBeGreaterThan(-1)
    expect(clean.slice(at, clean.indexOf('@media (forced-colors', at))).toMatch(/\.pzr-btn,\s*\.pzr-step\s*{\s*transition: none;/)
  })

  it('regla D6: solo tokens Pizarra, sin colores sueltos', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/)
  })
})
