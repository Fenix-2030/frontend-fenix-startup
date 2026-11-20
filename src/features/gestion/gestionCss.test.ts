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

  it('convocatoria: fichas con objetivo táctil de 44 px; fuera va punteado y el capitán con anillo amarillo', () => {
    expect(ruleBody('.pzg-player')).toMatch(/min-height:\s*44px/)
    expect(ruleBody(".pzg-player[data-role='fuera'] .pzg-player__disc")).toMatch(/border:\s*2px dashed/)
    expect(ruleBody(".pzg-player__disc[data-captain='true']")).toMatch(/0 0 0 3px var\(--pz-amarillo\)/)
  })

  it('el aviso al equipo reserva su línea y los enlaces de "Enviado" tienen 44 px', () => {
    expect(ruleBody('.pzg-squad__notice')).toMatch(/min-height:/)
    expect(ruleBody('.pzg-sent__link')).toMatch(/min-height:\s*44px/)
  })

  it('sobre el aviso amarillo el enlace va en tinta (amarillo sobre amarillo no se lee)', () => {
    expect(ruleBody('.pzl-alert .pzg-sent__link')).toMatch(/var\(--pz-tinta\)/)
  })

  describe('"Enviado" · secuencia de SCRUM-214', () => {
    const media = '@media (prefers-reduced-motion: no-preference) and (min-height: 480px) {'
    const start = clean.indexOf(media)
    const motion = clean.slice(start, clean.indexOf('@keyframes', start))
    const keyframes = (clean.match(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g) ?? []).join('\n')

    it('solo corre con movimiento completo: sin "reducir movimiento", con 480 px de alto y data-motion="full"', () => {
      expect(start).toBeGreaterThan(-1)
      // Fuera de ese bloque no hay ninguna animación en la hoja.
      expect(clean.replace(motion, '')).not.toMatch(/\banimation:/)
      const rules = motion.match(/[^{}]+\{[^{}]*animation:[^{}]*\}/g) ?? []
      expect(rules.length).toBeGreaterThanOrEqual(6)
      for (const rule of rules) {
        for (const selector of rule.slice(0, rule.indexOf('{')).split(',')) {
          expect(selector).toMatch(/\.pzg-sent\[data-motion='full'\]/)
        }
      }
    })

    it('corre una vez, termina a los 1,2 s o antes y deja cada pieza en su estado final', () => {
      const animations = motion.match(/animation:[^;]+;/g) ?? []
      for (const animation of animations) {
        const times = (animation.match(/(\d+)ms/g) ?? []).map((value) => Number.parseInt(value, 10))
        expect(times.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(1200)
        expect(animation).toMatch(/\bboth;$/)
        expect(animation).not.toMatch(/infinite/)
      }
    })

    it('solo anima transform, opacity y el trazo del check', () => {
      const properties = new Set(
        (keyframes.match(/^\s+([a-z-]+):/gm) ?? []).map((line) => line.trim().replace(':', '')),
      )
      expect([...properties].sort()).toEqual(['opacity', 'stroke-dashoffset', 'transform'])
    })

    it('el sello queda rotado −6° y lo que falta va punteado (no solo cambia el color)', () => {
      expect(ruleBody('.pzg-sent__stamp')).toMatch(/transform:\s*rotate\(-6deg\)/)
      expect(keyframes).toMatch(/100% \{\s*transform: scale\(1\) rotate\(-6deg\)/)
      expect(ruleBody(".pzg-sent__step[data-state='pending'] .pzg-sent__mark")).toMatch(/border-style:\s*dashed/)
    })
  })

  describe('escritorio en una sola página (SCRUM-240)', () => {
    const wide = clean.slice(clean.lastIndexOf('@media (min-width: 1024px)'), clean.indexOf('@media (forced-colors: active)'))

    it('desde 1024 px: dos columnas y el plan fijo al costado, con desplazamiento propio si no cabe', () => {
      expect(wide).toMatch(/\.pzl-layout\.pzg-desk \{\s*grid-template-columns:/)
      const aside = wide.slice(wide.indexOf('.pzg-desk__aside {'))
      expect(aside).toMatch(/position:\s*sticky/)
      expect(aside).toMatch(/max-height:\s*calc\(100dvh - 48px\)/)
      expect(aside).toMatch(/overflow-y:\s*auto/)
    })

    it('dentro del costado el cartel no se fija por su cuenta', () => {
      expect(wide).toMatch(/\.pzg-desk__aside \.pzl-cartel-wrap \{\s*position:\s*static/)
    })

    it('el botón de enviar ocupa el ancho de la columna', () => {
      expect(ruleBody('.pzg-desk__send')).toMatch(/width:\s*100%/)
    })
  })
})
