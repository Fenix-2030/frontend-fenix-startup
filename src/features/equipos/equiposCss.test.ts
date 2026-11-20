import { describe, expect, it } from 'vitest'
import canchasCss from '../canchas/canchas.css?raw'
import tokensCss from '../../styles/pizarraTokens.css?raw'
import css from './equipos.css?raw'

/**
 * SCRUM-221 (AC6) · jsdom no aplica CSS: los objetivos táctiles, el foco y la regla D6 (solo
 * tokens Pizarra) se fijan leyendo la hoja (misma técnica que invitacionCss.test.ts).
 */
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Declaraciones de todas las reglas cuyo selector (o grupo de selectores) incluye `selector`. */
function ruleBody(source: string, selector: string): string {
  const bodies: string[] = []
  for (const match of source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(',').map((item) => item.trim())
    if (selectors.includes(selector)) bodies.push(match[2])
  }
  if (bodies.length === 0) throw new Error(`regla ${selector} no encontrada`)
  return bodies.join('\n')
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

function token(name: string): string {
  const match = new RegExp(`--pz-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokensCss)
  if (!match) throw new Error(`token --pz-${name} no encontrado`)
  return match[1]
}

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('equipos.css · "Crear equipo" (SCRUM-221)', () => {
  it('objetivos táctiles ≥ 44 px: volver, fichas de deporte y tarjetas de formato', () => {
    const back = ruleBody(css, '.pze-backsq')
    expect(px(back, 'width')).toBeGreaterThanOrEqual(44)
    expect(px(back, 'height')).toBeGreaterThanOrEqual(44)
    expect(px(ruleBody(css, '.pze-format'), 'min-height')).toBeGreaterThanOrEqual(44)
    // La ficha de deporte hereda el alto de la ficha de filtro de canchas.
    expect(px(ruleBody(canchasCss, '.pzc-filter-chip'), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it('foco amarillo de 3 px en la tarjeta y en la ficha (el radio nativo va oculto)', () => {
    for (const selector of ['.pze-choice:has(input:focus-visible)', '.pze-format:has(input:focus-visible)']) {
      expect(ruleBody(css, selector)).toContain('outline: 3px solid var(--pz-amarillo)')
    }
  })

  it('la selección va en amarillo: ficha rellena y tarjeta con borde de 3 px (1,5 + 1,5 por dentro)', () => {
    const chip = ruleBody(css, '.pze-choice:has(input:checked)')
    expect(chip).toContain('background: var(--pz-amarillo)')
    expect(chip).toContain('color: var(--pz-tinta)')
    const card = ruleBody(css, '.pze-format:has(input:checked)')
    expect(card).toContain('border-color: var(--pz-amarillo)')
    expect(card).toContain('box-shadow: inset 0 0 0 1.5px var(--pz-amarillo)')
    expect(ruleBody(css, '.pze-format')).toContain('border: 1.5px solid var(--pz-tile)')
  })

  it('contraste AA de lo que se lee y ≥ 3:1 en contornos y selección', () => {
    // Texto de la ficha elegida y de las tarjetas.
    expect(contrast(token('tinta'), token('amarillo'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('texto'), token('carbon-claro'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('texto-2'), token('carbon-claro'))).toBeGreaterThanOrEqual(4.5)
    // Contorno de la tarjeta sin elegir y borde/foco amarillo, sobre carbón (WCAG 1.4.11).
    expect(contrast(token('tile'), token('carbon'))).toBeGreaterThanOrEqual(3)
    expect(contrast(token('amarillo'), token('carbon'))).toBeGreaterThanOrEqual(3)
    // El gris del artboard no llegaba: por eso el contorno usa tile.
    expect(contrast(token('gris'), token('carbon'))).toBeLessThan(3)
  })

  it('tres tarjetas por fila y aire bajo la columna para la barra fija', () => {
    expect(ruleBody(css, '.pze-formats')).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))')
    expect(px(ruleBody(css, '.pze-new'), 'max-width')).toBeLessThanOrEqual(560)
    expect(ruleBody(css, '.pze-new')).toMatch(/padding:\s*16px 20px 132px/)
  })

  it('D6: no hay colores sueltos, solo tokens --pz-*, y las fuentes salen de --pz-display / --pz-body', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(clean).not.toMatch(/\brgba?\(|\bhsla?\(/)
    const fonts = clean.match(/font(?:-family)?:[^;]+;/g) ?? []
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) expect(font).toMatch(/var\(--pz-(display|body)\)/)
  })

  it('sin animaciones ni transiciones (nada que apagar con prefers-reduced-motion)', () => {
    expect(clean).not.toMatch(/\b(animation|transition)\s*:/)
  })
})
