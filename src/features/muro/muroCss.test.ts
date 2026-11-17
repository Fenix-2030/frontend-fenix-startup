import { describe, expect, it } from 'vitest'
import muroCss from './muro.css?raw'

/**
 * SCRUM-173 (QA, AC7) · jsdom no aplica CSS: el objetivo táctil ≥ 44 px de los botones del muro
 * se fija leyendo la hoja: cada control declara min-height y min-width de al menos 44 px (el texto
 * no garantiza el ancho: con `padding: 0` "Borrar" medía 41×44).
 */
function ruleBody(selector: string): string {
  const clean = muroCss.replace(/\/\*[\s\S]*?\*\//g, '')
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

function px(body: string, prop: string): number {
  const match = new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)
  return match ? Number(match[1]) : 0
}


describe('muro.css · objetivos táctiles ≥ 44 px (SCRUM-173)', () => {
  it.each([
    '.pzm-comment__delete',
    '.pzm-link',
    '.pzm-menu__button',
    '.pzm-action',
    '.pzm-publish',
    '.pzm-nav__link',
    '.pzm-menu__item',
    '.pzm-pending__cta',
  ])('%s: alto y ancho mínimos ≥ 44 px', (selector) => {
    const body = ruleBody(selector)
    expect(px(body, 'min-height')).toBeGreaterThanOrEqual(44)
    // .pzm-menu__item ocupa el ancho del menú (min-width 200 px del contenedor).
    if (selector !== '.pzm-menu__item') expect(px(body, 'min-width')).toBeGreaterThanOrEqual(44)
  })

  it('"Borrar" del comentario declara min-width 44 px (medía 41×44)', () => {
    expect(px(ruleBody('.pzm-comment__delete'), 'min-width')).toBe(44)
  })
})
