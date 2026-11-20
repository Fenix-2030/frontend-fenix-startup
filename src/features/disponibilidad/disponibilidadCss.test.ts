import { describe, expect, it } from 'vitest'
import perfilCss from '../perfil/perfil.css?raw'
import tokensCss from '../../styles/pizarraTokens.css?raw'
import css from './disponibilidad.css?raw'

/**
 * SCRUM-225 (AC2, AC6) · jsdom no aplica CSS: el objetivo táctil ≥ 44 px, la regla D6 (solo tokens
 * Pizarra), el único azul y el contraste se fijan leyendo la hoja (misma técnica que
 * invitacionCss.test.ts y muroCss.test.ts).
 */
const stripComments = (sheet: string) => sheet.replace(/\/\*[\s\S]*?\*\//g, '')
const clean = stripComments(css)
const perfil = stripComments(perfilCss)

/** Declaraciones de todas las reglas de `sheet` cuyo selector es `selector` (incluye las repetidas). */
function ruleBody(sheet: string, selector: string): string {
  const bodies: string[] = []
  let at = sheet.indexOf(`\n${selector} {`)
  while (at !== -1) {
    bodies.push(sheet.slice(at + selector.length + 3, sheet.indexOf('}', at)))
    at = sheet.indexOf(`\n${selector} {`, at + 1)
  }
  if (bodies.length === 0) throw new Error(`regla ${selector} no encontrada`)
  return bodies.join('\n')
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

/** Token `--pz-*` que usa `prop` en `body` (p. ej. `amarillo`). */
function tokenOf(body: string, prop: string): string {
  const match = new RegExp(`(?:^|[;\\s])${prop}:[^;]*var\\(--pz-([a-z0-9-]+)\\)`).exec(body)
  if (!match) throw new Error(`${prop} no usa un token --pz-*`)
  return match[1]
}

/** Valor hex de un token `--pz-*` de pizarraTokens.css. */
function hex(name: string): string {
  const match = new RegExp(`--pz-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokensCss)
  if (!match) throw new Error(`token --pz-${name} no encontrado`)
  return match[1]
}

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('disponibilidad.css · objetivos táctiles ≥ 44 px (AC2)', () => {
  it('cada casilla declara alto y ancho mínimos ≥ 44 px', () => {
    const body = ruleBody(clean, '.pzdisp-cell')
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(body, 'min-width')).toBeGreaterThanOrEqual(44)
  })

  it('"Volver" mide 44 × 44 px o más', () => {
    const body = ruleBody(clean, '.pzdisp-back')
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(body, 'width')).toBeGreaterThanOrEqual(44)
  })

  it('"Guardar disponibilidad" ocupa el ancho de la columna y mide ≥ 44 px de alto', () => {
    const body = ruleBody(clean, '.pzdisp-save')
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    expect(body).toContain('width: 100%')
  })

  it('la grilla tiene la columna de días y 3 columnas iguales que caben a 390 px', () => {
    const body = ruleBody(clean, '.pzdisp-grid')
    expect(body).toContain('grid-template-columns: 44px repeat(3, minmax(0, 1fr))')
    // 390 − 2 × 20 de margen − 44 del día − 3 × 8 de separación = 282 → 94 px por casilla.
    const column = ruleBody(clean, '.pzdisp-col')
    expect(column).toContain('padding: 16px 20px 20px')
    expect((390 - 2 * 20 - 44 - 3 * px(body, 'gap')) / 3).toBeGreaterThanOrEqual(44)
  })
})

describe('disponibilidad.css · selección en amarillo y contraste AA', () => {
  it('la casilla marcada se rellena de amarillo', () => {
    const body = ruleBody(clean, ".pzdisp-cell[aria-pressed='true']")
    expect(tokenOf(body, 'background')).toBe('amarillo')
  })

  it('el check (currentColor) sobre el amarillo da ≥ 4,5:1', () => {
    const ink = tokenOf(ruleBody(clean, '.pzdisp-cell'), 'color')
    expect(ink).toBe('tinta')
    expect(contrast(ink, 'amarillo')).toBeGreaterThanOrEqual(4.5)
  })

  it('el borde de la casilla sin marcar da ≥ 3:1 sobre carbón (WCAG 1.4.11)', () => {
    const border = tokenOf(ruleBody(clean, '.pzdisp-cell'), 'border')
    expect(contrast(border, 'carbon')).toBeGreaterThanOrEqual(3)
    // El --pz-gris del artboard no alcanza: por eso el desvío.
    expect(contrast('gris', 'carbon')).toBeLessThan(3)
  })

  it('marcada y sin marcar se distinguen por relleno, no solo por color de borde', () => {
    expect(ruleBody(clean, '.pzdisp-cell')).toContain('background: transparent')
    expect(ruleBody(clean, '.pzdisp-cell')).toContain('dashed')
    expect(ruleBody(clean, ".pzdisp-cell[aria-pressed='true']")).toContain('solid')
  })

  it('el foco de la casilla es el amarillo de 3 px de .pzc, con el anillo a 2 px', () => {
    expect(ruleBody(clean, '.pzc .pzdisp-cell:focus-visible')).toContain('outline-offset: 2px')
    expect(contrast('amarillo', 'carbon')).toBeGreaterThanOrEqual(3)
  })

  it('los textos secundarios dan ≥ 4,5:1 sobre carbón y sobre carbón claro', () => {
    expect(contrast('texto-2', 'carbon')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('texto', 'carbon-claro')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('disponibilidad.css · reglas de diseño (AC6)', () => {
  it('D6: no hay colores sueltos, solo tokens --pz-*', () => {
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(clean).not.toMatch(/\brgba?\(|\bhsla?\(/)
  })

  it('D6: las fuentes salen de --pz-display y --pz-body', () => {
    const fonts = clean.match(/font(?:-family)?:[^;]+;/g) ?? []
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) expect(font).toMatch(/var\(--pz-(display|body)\)/)
  })

  it('un solo azul: la hoja no pinta nada con --pz-azul (el azul es de .pzc-cta en "Guardar")', () => {
    expect(clean).not.toContain('--pz-azul')
  })

  it('prefers-reduced-motion: la pantalla no anima ni hace transiciones', () => {
    expect(clean).not.toMatch(/\banimation(-[a-z]+)?\s*:/)
    expect(clean).not.toMatch(/\btransition(-[a-z]+)?\s*:/)
    expect(clean).not.toContain('@keyframes')
  })
})

describe('perfil.css · acceso a "Mi disponibilidad" (AC5)', () => {
  it('la fila enlazada mide ≥ 44 px de alto', () => {
    expect(px(ruleBody(perfil, '.pzp-link'), 'min-height')).toBeGreaterThanOrEqual(44)
  })

  it('no es azul: en Mi perfil el único azul sigue siendo "Guardar"', () => {
    const rules = [ruleBody(perfil, '.pzp-link'), ruleBody(perfil, '.pzp-link:hover')].join('\n')
    expect(rules).not.toContain('--pz-azul')
    expect(tokenOf(ruleBody(perfil, '.pzp-link'), 'background')).toBe('carbon-claro')
  })

  it('su borde da ≥ 3:1 sobre carbón', () => {
    expect(contrast(tokenOf(ruleBody(perfil, '.pzp-link'), 'border'), 'carbon')).toBeGreaterThanOrEqual(3)
  })
})
