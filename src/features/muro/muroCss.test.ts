import { describe, expect, it } from 'vitest'
import tokensCss from '../../styles/pizarraTokens.css?raw'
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

/** Valor hex de un token `--pz-*` de pizarraTokens.css. */
function token(name: string): string {
  const match = new RegExp(`--pz-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokensCss)
  if (!match) throw new Error(`token --pz-${name} no encontrado`)
  return match[1]
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('muro.css · contraste de "Falta el resultado" (SCRUM-205)', () => {
  it('el título (11.5px, texto pequeño) usa un token con ≥ 4.5:1 sobre carbón y carbón claro', () => {
    const color = /color:\s*var\(--pz-([a-z0-9-]+)\)/.exec(ruleBody('.pzm-pending__title'))?.[1]
    expect(color).toBe('amarillo')
    expect(contrast(token(color as string), token('carbon'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(color as string), token('carbon-claro'))).toBeGreaterThanOrEqual(4.5)
    // El naranja no alcanza AA en texto pequeño (4.42:1); la marca lo reserva a ilustraciones.
    expect(contrast(token('naranja'), token('carbon'))).toBeLessThan(4.5)
  })

  it('el resto del texto de la tarjeta también pasa 4.5:1 sobre carbón', () => {
    for (const selector of ['.pzm-pending__more', '.pzm-pending__when']) {
      const color = /color:\s*var\(--pz-([a-z0-9-]+)\)/.exec(ruleBody(selector))?.[1] as string
      expect(contrast(token(color), token('carbon'))).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('muro.css · espera sin salto (SCRUM-205)', () => {
  it('el esqueleto ocupa el área del muro y lo oculto de la rejilla no se pinta', () => {
    expect(ruleBody('.pzm-wait')).toMatch(/grid-area:\s*main/)
    expect(ruleBody('.pzm-grid > [hidden]')).toMatch(/display:\s*none/)
  })
})
