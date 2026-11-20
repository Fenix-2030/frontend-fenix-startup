import { describe, expect, it } from 'vitest'
import tokensCss from '../../styles/pizarraTokens.css?raw'
import lanzarCss from '../desafios/lanzar.css?raw'
import canchasCss from './canchas.css?raw'
import css from './precio.css?raw'

/**
 * SCRUM-223 (AC6) · jsdom no aplica CSS: los objetivos táctiles, el contraste y la regla D6 (solo
 * tokens Pizarra) se fijan leyendo las hojas (misma técnica que invitacionCss.test.ts).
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

describe('precio.css · "¿Cuánto cuesta jugar aquí?" (SCRUM-223)', () => {
  it('objetivos táctiles ≥ 44 px: volver, fichas de formato, campos, botón del aviso y botón de guardar', () => {
    const back = ruleBody(css, '.pzq-back')
    expect(px(back, 'width')).toBeGreaterThanOrEqual(44)
    expect(px(back, 'height')).toBeGreaterThanOrEqual(44)
    // Piezas reutilizadas de canchas.css y lanzar.css.
    expect(px(ruleBody(canchasCss, '.pzc-filter-chip'), 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(ruleBody(canchasCss, '.pzc-cta'), 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(ruleBody(lanzarCss, '.pzl-input'), 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(ruleBody(lanzarCss, '.pzl-alert__action'), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it('la selección va en amarillo y el foco es amarillo de 3 px (reglas heredadas de canchas.css)', () => {
    const pressed = ruleBody(canchasCss, ".pzc-filter-chip[aria-pressed='true']")
    expect(pressed).toContain('background: var(--pz-amarillo)')
    expect(pressed).toContain('color: var(--pz-tinta)')
    expect(ruleBody(canchasCss, '.pzc :focus-visible')).toContain('outline: 3px solid var(--pz-amarillo)')
  })

  it('el único azul es el botón principal; la vista previa usa carbón claro y título amarillo', () => {
    expect(clean).not.toContain('--pz-azul')
    expect(ruleBody(canchasCss, '.pzc-cta')).toContain('background: var(--pz-azul)')
    expect(ruleBody(css, '.pzq-preview')).toContain('background: var(--pz-carbon-claro)')
    expect(ruleBody(css, '.pzq-preview__title')).toContain('color: var(--pz-amarillo)')
  })

  it('contraste AA de los textos de la pantalla', () => {
    // Texto y texto secundario sobre carbón y sobre la tarjeta de la vista previa.
    for (const background of ['carbon', 'carbon-claro']) {
      expect(contrast(token('texto'), token(background))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token('texto-2'), token(background))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token('amarillo'), token(background))).toBeGreaterThanOrEqual(4.5)
    }
    // Ficha elegida y botón principal.
    expect(contrast(token('tinta'), token('amarillo'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('blanco'), token('azul'))).toBeGreaterThanOrEqual(4.5)
    // Contorno de "volver" y del aviso de quitar precio (WCAG 1.4.11).
    expect(contrast(token('tile'), token('carbon'))).toBeGreaterThanOrEqual(3)
  })

  it('columna centrada con aire para la barra fija; los montos largos no desbordan a 390 px', () => {
    const col = ruleBody(css, '.pzq-col')
    expect(px(col, 'max-width')).toBeLessThanOrEqual(560)
    expect(col).toMatch(/padding:\s*16px 20px 132px/)
    expect(ruleBody(css, '.pzq-line')).toContain('overflow-wrap: anywhere')
    expect(ruleBody(css, '.pzq-note')).toContain('overflow-wrap: anywhere')
    expect(ruleBody(css, '.pzq-sub')).toContain('overflow-wrap: anywhere')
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
