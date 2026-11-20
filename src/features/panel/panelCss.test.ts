import { describe, expect, it } from 'vitest'
import botonCss from '../desafios/lanzarBoton.css?raw'
import panelCss from './panel.css?raw'

function clean(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function ruleBody(css: string, selector: string): string {
  const text = clean(css)
  const at = text.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`regla ${selector} no encontrada`)
  return text.slice(at + selector.length + 3, text.indexOf('}', at))
}

describe('panel.css y lanzarBoton.css · marca Pizarra (SCRUM-211, SCRUM-234)', () => {
  it.each([
    ['panel.css', panelCss],
    ['lanzarBoton.css', botonCss],
  ])('%s: solo tokens --pz-*, sin colores sueltos', (_name, css) => {
    expect(clean(css)).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('el botón mide 52 px de alto, radio 12 y es el azul con etiqueta blanca', () => {
    const body = ruleBody(botonCss, '.pzd-launch')
    expect(body).toMatch(/min-height:\s*52px/)
    expect(body).toMatch(/border-radius:\s*12px/)
    expect(body).toMatch(/background:\s*var\(--pz-azul\)/)
    expect(body).toMatch(/color:\s*var\(--pz-blanco\)/)
    expect(ruleBody(botonCss, '.pzd-launch:hover')).toMatch(/background:\s*var\(--pz-azul-hover\)/)
  })

  it('foco visible: anillo amarillo de 3 px con offset de 3 px', () => {
    const body = ruleBody(botonCss, '.pzd-launch:focus-visible')
    expect(body).toMatch(/outline:\s*3px solid var\(--pz-amarillo\)/)
    expect(body).toMatch(/outline-offset:\s*3px/)
  })

  it('"Primero arma tu equipo" no usa azul: borde punteado sobre carbón claro', () => {
    const body = ruleBody(botonCss, ".pzd-launch[data-variant='sin-equipo']")
    expect(body).toMatch(/border:\s*1px dashed var\(--pz-tile\)/)
    expect(body).not.toMatch(/--pz-azul/)
  })

  it('con movimiento reducido el botón no se desplaza', () => {
    expect(clean(botonCss)).toMatch(/prefers-reduced-motion: reduce\)\s*{[^@]*transform:\s*none/)
  })

  it('el panel no usa azul (el único azul de la vista es el botón) y resalta en amarillo', () => {
    expect(clean(panelCss)).not.toMatch(/--pz-azul/)
    expect(ruleBody(panelCss, ".pzp-bar[data-tone='mejor'] .pzp-bar__fill")).toMatch(/var\(--pz-amarillo\)/)
  })

  it('reserva altos fijos para no empujar el muro: semana y fila de recibidos (≥ 44 px táctil)', () => {
    expect(ruleBody(panelCss, '.pzp-week')).toMatch(/min-height:\s*196px/)
    expect(ruleBody(panelCss, '.pzp-bars')).toMatch(/height:\s*112px/)
    const received = /min-height:\s*(\d+)px/.exec(ruleBody(panelCss, '.pzp-received'))
    expect(Number(received?.[1])).toBeGreaterThanOrEqual(44)
  })
})
