import { describe, expect, it } from 'vitest'
import newMatchSource from '../../pages/NewMatch.tsx?raw'
import cuandoCss from './cuando.css?raw'
import lanzarCss from './lanzar.css?raw'

/*
 * SCRUM-165 · contrato del CSS de "¿Cuándo se juega?" (jsdom no aplica estilos: se leen los archivos,
 * como en SCRUM-137).
 */
describe('cuando.css · contrato (jsdom no aplica estilos)', () => {
  const clean = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
  const mediaBlock = (css: string, query: string) => {
    const text = clean(css)
    const at = text.indexOf(`@media (${query})`)
    if (at === -1) return ''
    let depth = 0
    for (let i = text.indexOf('{', at); i < text.length; i++) {
      if (text[i] === '{') depth++
      if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1)
    }
    return ''
  }

  it('P9: desde 640 px la duración sigue en 3 columnas (la regla de 6 de .pzl-chips ya no la pisa)', () => {
    const wide = mediaBlock(cuandoCss, 'min-width: 640px')
    expect(wide).toMatch(/\.pzl-chips\.pzl-chips--3\s*\{\s*grid-template-columns:\s*repeat\(3,/)
    // La regla que pisaba sigue en lanzar.css con menos especificidad.
    expect(mediaBlock(lanzarCss, 'min-width: 640px')).toMatch(/\.pzl-chips\s*\{\s*grid-template-columns:\s*repeat\(6,/)
  })

  it('"Ya pasó" sin borde ni relleno y sin tachar (distinto de "Tomado"); el compacto se oculta desde 1024 px', () => {
    expect(clean(cuandoCss)).toMatch(/\.pzl-chip\[data-past\]\s*\{[^}]*border-color:\s*transparent;[^}]*background:\s*transparent;/)
    expect(clean(cuandoCss)).toMatch(/\.pzl-chip\[data-past\] \.pzl-chip__time\s*\{\s*text-decoration:\s*none;/)
    expect(mediaBlock(cuandoCss, 'min-width: 1024px')).toMatch(/\.pzl-mini-wrap\s*\{\s*display:\s*none;/)
    // Solo tokens --pz-* (sin colores nuevos), salvo Highlight de forced-colors.
    expect(clean(cuandoCss).match(/#[0-9a-f]{3,6}\b/gi)?.filter((hex) => hex !== '#000') ?? []).toEqual([])
  })

  it('NewMatch importa cuando.css después de lanzar.css', () => {
    expect(newMatchSource.indexOf("import '../features/desafios/cuando.css'")).toBeGreaterThan(
      newMatchSource.indexOf("import '../features/desafios/lanzar.css'"),
    )
  })
})
