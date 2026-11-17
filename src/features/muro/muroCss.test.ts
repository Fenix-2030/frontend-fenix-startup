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
    '.pzm-strip__cta',
    '.pzm-strip__close',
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

describe('muro.css · franja "Falta el resultado" (SCRUM-205, UX 10795)', () => {
  const clean = muroCss.replace(/\/\*[\s\S]*?\*\//g, '')

  it('2.2 · es fija (fuera del flujo), se apoya en el dock y entra solo con transform y opacity', () => {
    expect(ruleBody('.pzm-strip')).toMatch(/position:\s*fixed/)
    // Apoyada en el dock (sin envolverlo: el dock no cambia de posición) y por debajo de él.
    expect(ruleBody('.pzm-strip')).toMatch(/bottom:\s*var\(--pzm-dock-h, 77px\)/)
    expect(ruleBody('.pzm-strip')).toMatch(/z-index:\s*39/)
    expect(clean).not.toMatch(/\.pzm-bottom/)
    expect(ruleBody('.pzm-strip')).toMatch(/animation:\s*pzm-strip-in\s+200ms/)
    const keyframes = /@keyframes pzm-strip-in \{([\s\S]*?)\n\}/.exec(clean)?.[1] ?? ''
    const props = Array.from(keyframes.matchAll(/([a-z-]+):/g), (match) => match[1])
    expect(props.sort()).toEqual(['opacity', 'transform'])
    // El alto de la franja se suma al final de la página (no arriba de nada).
    expect(ruleBody('.pzm-wrap')).toMatch(/padding:\s*16px 16px calc\(96px \+ var\(--pzm-strip-h, 0px\)\)/)
  })

  it('2.7 · el naranja va solo en el borde, nunca en texto; centrada a 560 px como el dock', () => {
    expect(ruleBody('.pzm-strip')).toMatch(/border-top:\s*2px dashed var\(--pz-naranja\)/)
    for (const selector of ['.pzm-strip', '.pzm-strip__title', '.pzm-strip__info', '.pzm-strip__cta', '.pzm-strip__close']) {
      expect(ruleBody(selector)).not.toMatch(/(^|[;\s])color:\s*var\(--pz-naranja\)/)
    }
    expect(ruleBody('.pzm-strip__inner')).toMatch(/max-width:\s*560px/)
    expect(ruleBody('.pzm-pending__teams')).toMatch(/overflow-wrap:\s*anywhere/)
    expect(ruleBody('.pzm-strip__cta')).toMatch(/white-space:\s*normal/)
  })

  it('2.7 · con prefers-reduced-motion entra sin animación y con forced-colors el borde se ve', () => {
    expect(clean).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.pzm-strip \{\s*animation: none;/)
    expect(clean).toMatch(/@media \(forced-colors: active\) \{[\s\S]*?\.pzm-strip \{\s*border-top-color: CanvasText;/)
  })
})

describe('pizarraTokens.css · fuentes sin salto de diseño (SCRUM-206, AC-2)', () => {
  const clean = tokensCss.replace(/\/\*[\s\S]*?\*\//g, '')
  const faces = [...clean.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1])

  function facesOf(family: string) {
    return faces.filter((body) => body.includes(`font-family: '${family}'`))
  }

  it.each(['Archivo Fallback', 'Instrument Sans Fallback'])(
    '%s: caras locales con size-adjust y métricas verticales fijadas',
    (family) => {
      const list = facesOf(family)
      expect(list.length).toBeGreaterThanOrEqual(2)
      for (const body of list) {
        expect(body).toMatch(/src:\s*local\('Arial[^']*'\)/)
        expect(body).toMatch(/local\('Liberation Sans[^']*'\)/)
        expect(body).toMatch(/size-adjust:\s*\d+(\.\d+)?%/)
        expect(body).toMatch(/ascent-override:\s*\d+(\.\d+)?%/)
        expect(body).toMatch(/descent-override:\s*\d+(\.\d+)?%/)
        expect(body).toMatch(/line-gap-override:\s*0%/)
        // Solo fuentes del sistema: no descarga nada nuevo.
        expect(body).not.toMatch(/url\(/)
      }
    },
  )

  /** Puntos de código cubiertos por un `unicode-range` ("U+0020-007E, U+00F1"). */
  function covers(body: string, codePoint: number): boolean {
    const range = /unicode-range:\s*([^;]+);/.exec(body)?.[1] ?? ''
    return range.split(',').some((part) => {
      const [from, to] = part.trim().replace(/^U\+/i, '').split('-')
      const start = parseInt(from, 16)
      const end = to === undefined ? start : parseInt(to, 16)
      return codePoint >= start && codePoint <= end
    })
  }

  // Review B1: sin unicode-range, las flechas y ≤ ≥ (que la fuente web no trae) salían de Arial
  // y no de system-ui, también con la fuente web cargada ("← Inicio" de /login).
  it.each(['Archivo Fallback', 'Instrument Sans Fallback'])(
    '%s: unicode-range limitado a lo que trae la fuente web (lo demás sigue a system-ui)',
    (family) => {
      for (const body of facesOf(family)) {
        expect(body).toMatch(/unicode-range:\s*U\+/)
        for (const ch of 'AZaz09ñÑáéíóúü¿¡·–…') expect(covers(body, ch.codePointAt(0) ?? 0)).toBe(true)
        for (const ch of '←→↔↗≤≥✓') expect(covers(body, ch.codePointAt(0) ?? 0)).toBe(false)
      }
    },
  )

  it('Instrument Sans Fallback no toma los latin que el archivo de Instrument no trae (± ½ ² µ)', () => {
    for (const body of facesOf('Instrument Sans Fallback')) {
      for (const ch of '±½²µ') expect(covers(body, ch.codePointAt(0) ?? 0)).toBe(false)
    }
  })

  it('el saludo (Archivo 900 a 108 %) usa la cara ancha: ~1,18× Arial Bold', () => {
    const black = facesOf('Archivo Fallback').find((body) => /font-weight:\s*800 1000/.test(body)) ?? ''
    const adjust = Number(/size-adjust:\s*([\d.]+)%/.exec(black)?.[1])
    expect(adjust).toBeGreaterThan(115)
    expect(adjust).toBeLessThan(121)
  })

  it('el respaldo ajustado va después de la fuente web y antes de system-ui', () => {
    expect(clean).toMatch(/--pz-display:\s*'Archivo Variable', 'Archivo', 'Archivo Fallback', system-ui/)
    expect(clean).toMatch(/--pz-body:\s*'Instrument Sans', 'Instrument Sans Fallback', system-ui/)
  })
})

describe('muro.css · esqueleto de "Tu próximo partido" (SCRUM-206, AC-3)', () => {
  const clean = muroCss.replace(/\/\*[\s\S]*?\*\//g, '')

  it('los textos de muestra son invisibles y la línea muestra "Cargando…" encima sin sumar alto', () => {
    expect(ruleBody('.pzm-ghost')).toMatch(/color:\s*transparent/)
    expect(ruleBody('.pzm-ghost-space')).toMatch(/visibility:\s*hidden/)
    expect(ruleBody('.pzm-versus__loading')).toMatch(/position:\s*absolute/)
    expect(ruleBody('.pzm-versus__line--placeholder')).toMatch(/position:\s*relative/)
  })

  it('review S2: el texto de muestra sale de data-muestra por ::before y no se selecciona', () => {
    expect(ruleBody('.pzm-ghost')).toMatch(/(^|[;\s])user-select:\s*none/)
    expect(ruleBody('.pzm-ghost-space')).toMatch(/(^|[;\s])user-select:\s*none/)
    expect(clean).toMatch(/\.pzm-ghost::before,\s*\.pzm-ghost-space::before\s*\{\s*content:\s*attr\(data-muestra\);/)
  })

  it('en colores forzados el esqueleto usa contorno, no borde (no cambia su alto)', () => {
    const forced = clean.slice(clean.indexOf('.pzm-ghost,'))
    expect(forced.slice(0, forced.indexOf('}'))).toMatch(/outline:/)
  })
})
