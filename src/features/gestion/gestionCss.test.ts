import { describe, expect, it } from 'vitest'
import css from './gestion.css?raw'

const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

function ruleBody(selector: string): string {
  const at = clean.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return clean.slice(at + selector.length + 3, clean.indexOf('}', at))
}

describe('gestion.css · marca Pizarra (épica SCRUM-213)', () => {
  it('solo tokens --pz-*, sin colores sueltos, y sin azul (el único azul es el botón de avanzar)', () => {
    expect(clean).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
    expect(clean).not.toMatch(/--pz-azul/)
  })

  it('el progreso se pinta en amarillo', () => {
    expect(ruleBody('.pzg-progress__step[data-done]')).toMatch(/var\(--pz-amarillo\)/)
  })

  it('el contexto y la frase de disponibles reservan su línea (no empujan el paso al llegar)', () => {
    expect(ruleBody('.pzg-context')).toMatch(/min-height:/)
    expect(ruleBody('.pzg-crew')).toMatch(/min-height:/)
  })

  it('el enlace de la ficha tiene objetivo táctil de 44 px y queda sobre la tarjeta que elige', () => {
    expect(ruleBody('.pzg-ficha__link')).toMatch(/min-height:\s*44px/)
    expect(ruleBody('.pzg-ficha__link')).toMatch(/pointer-events:\s*auto/)
    expect(ruleBody('.pzg-ficha')).toMatch(/z-index:\s*1/)
  })

  it('un día en que no alcanza para el formato se marca con borde punteado, no solo con color', () => {
    expect(ruleBody(".pzl-day[data-crew='falta']:not(:has(input:checked))")).toMatch(/border-style:\s*dashed/)
  })
})
