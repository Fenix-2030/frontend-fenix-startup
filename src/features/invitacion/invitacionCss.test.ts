import { describe, expect, it } from 'vitest'
import css from './invitacion.css?raw'

/**
 * SCRUM-194 (AC-5) · jsdom no aplica CSS: el objetivo táctil ≥ 44 px de los controles se fija
 * leyendo la hoja (misma técnica que muroCss.test.ts), y la regla D6 (solo tokens Pizarra).
 */
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Declaraciones de todas las reglas cuyo selector termina en `selector` (incluye las agrupadas). */
function ruleBody(selector: string): string {
  const bodies: string[] = []
  let at = clean.indexOf(`\n${selector} {`)
  while (at !== -1) {
    bodies.push(clean.slice(at + selector.length + 3, clean.indexOf('}', at)))
    at = clean.indexOf(`\n${selector} {`, at + 1)
  }
  if (bodies.length === 0) throw new Error(`regla ${selector} no encontrada`)
  return bodies.join('\n')
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

describe('invitacion.css (SCRUM-194)', () => {
  it.each(['.pzv-primary', '.pzv-secondary', '.pzv-quiet'])('%s: alto mínimo ≥ 44 px', (selector) => {
    expect(px(ruleBody(selector), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it('los botones ocupan todo el ancho de la columna', () => {
    expect(ruleBody('.pzv-secondary')).toContain('width: 100%')
    expect(ruleBody('.pzv-quiet')).toContain('width: 100%')
  })

  it('D6: no hay colores sueltos, solo tokens --pz-*', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(clean).not.toMatch(/\brgba?\(|\bhsla?\(/)
  })

  it('D6: las fuentes salen de --pz-display y --pz-body', () => {
    const fonts = clean.match(/font(?:-family)?:[^;]+;/g) ?? []
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) expect(font).toMatch(/var\(--pz-(display|body)\)/)
  })
})
