import { describe, expect, it } from 'vitest'
import css from './notificaciones.css?raw'

/**
 * SCRUM-196 · jsdom no aplica CSS: las decisiones de diseño que no se ven en el DOM se fijan
 * leyendo la hoja (mismo criterio que muroCss.test.ts).
 */
function ruleBody(selector: string): string {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}

describe('notificaciones.css · filtros (AC-4, decisión del dueño)', () => {
  it('la fila no envuelve y se desliza en horizontal', () => {
    const body = ruleBody('.pzn-filters')
    expect(body).toMatch(/flex-wrap:\s*nowrap/)
    expect(body).toMatch(/overflow-x:\s*auto/)
  })

  it('cada filtro no se encoge ni se parte en dos líneas', () => {
    const body = ruleBody('.pzn-filter')
    expect(body).toMatch(/flex:\s*none/)
    expect(body).toMatch(/white-space:\s*nowrap/)
  })

  it('el contador es un círculo propio (alto fijo y radio completo), separado del texto por gap', () => {
    const count = ruleBody('.pzn-filter__count')
    expect(px(count, 'height')).toBe(22)
    expect(px(count, 'min-width')).toBe(22)
    expect(count).toMatch(/border-radius:\s*999px/)
    expect(px(ruleBody('.pzn-filter'), 'gap')).toBeGreaterThanOrEqual(8)
  })
})

describe('notificaciones.css · objetivos táctiles ≥ 44 px (AC-8)', () => {
  it.each([
    '.pzn-bell',
    '.pzn-toast__see',
    '.pzn-toast__close',
    '.pzn-back',
    '.pzn-markall',
    '.pzn-filter',
    '.pzn-row__action',
    '.pzn-primary',
  ])('%s: alto y ancho mínimos ≥ 44 px', (selector) => {
    const body = ruleBody(selector)
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    expect(px(body, 'min-width')).toBeGreaterThanOrEqual(44)
  })

  it('el enlace de la fila ocupa el ancho y mide al menos 44 px de alto', () => {
    const body = ruleBody('.pzn-row__link')
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    expect(body).toMatch(/align-self:\s*stretch/)
  })
})

describe('notificaciones.css · aviso emergente (AC-2)', () => {
  it('va en el flujo de la página: no flota ni tapa acciones', () => {
    expect(ruleBody('.pzn-toast')).not.toMatch(/position:\s*(fixed|absolute|sticky)/)
  })
})

describe('notificaciones.css · solo tokens Pizarra (D6)', () => {
  it('no hay colores en hexadecimal ni rgb()', () => {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(clean).not.toMatch(/rgba?\(/)
  })
})
