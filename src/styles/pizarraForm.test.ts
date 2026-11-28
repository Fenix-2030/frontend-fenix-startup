import { describe, expect, it } from 'vitest'
import formFieldSource from '../components/FormField.tsx?raw'
import authCss from '../features/auth/auth.css?raw'
import lanzarCss from '../features/desafios/lanzar.css?raw'
import indexCss from './index.css?raw'
import pizarraFormCss from './pizarraForm.css?raw'
import tokensCss from './pizarraTokens.css?raw'

/**
 * SCRUM-137 · jsdom no aplica hojas de estilo, así que el contrato del CSS se fija leyendo los
 * archivos: dónde vive cada regla, quién la importa y el contraste de los colores que usa.
 */

/** Cuerpo de la regla cuyo selector es exactamente `selector` (sin comentarios). */
function ruleBody(css: string, selector: string): string | null {
  const clean = css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')
  const at = clean.indexOf(`${selector} {`)
  if (at === -1) return null
  return clean.slice(at + selector.length + 2, clean.indexOf('}', at)).trim()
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

describe('SCRUM-137 · CSS compartido de Pizarra', () => {
  it('los estados de FormField variant="pizarra" viven en pizarraForm.css, sin depender de un ancestro .pzl', () => {
    expect(ruleBody(pizarraFormCss, ".pzl-input[aria-invalid='true']")).toContain('border: 2px solid var(--pz-amarillo)')
    expect(ruleBody(pizarraFormCss, '.pzl-input:disabled')).toContain('opacity: 0.6')
    expect(ruleBody(pizarraFormCss, '.pzl-input.pza-textarea')).toContain('min-height: 96px')
  })

  it('FormField importa pizarraForm.css (viaja con el componente) y auth.css ya no duplica esos estados', () => {
    expect(formFieldSource).toContain("import '../styles/pizarraForm.css'")
    expect(authCss).not.toMatch(/\.pzl-input|\.pza-textarea\s*\{/)
  })

  it('foco dentro de .pzl-paper en tinta: ≥ 3:1 sobre hueso (el amarillo no llega)', () => {
    const body = ruleBody(
      lanzarCss,
      '.pzc .pzl-paper :focus-visible,\n.pzc .pzl-paper .pzl-option:has(input:focus-visible),\n.pzc .pzl-paper .pzl-chip:has(input:focus-visible)',
    )
    expect(body).toBe('outline-color: var(--pz-tinta);')
    expect(contrast(token('tinta'), token('hueso'))).toBeGreaterThanOrEqual(3)
    expect(contrast(token('amarillo'), token('hueso'))).toBeLessThan(3)
  })

  it('el fondo base del documento es el carbón de Pizarra (sin destello claro antes de montar React)', () => {
    expect(indexCss).toMatch(/html \{\s*background-color: var\(--color-pizarra\);/)
    expect(/--color-pizarra:\s*(#[0-9a-f]{6})/i.exec(indexCss)?.[1]).toBe(token('carbon'))
  })
})
