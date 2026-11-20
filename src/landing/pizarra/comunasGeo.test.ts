import { describe, expect, it } from 'vitest'
import { COMUNAS, GEO_H, GEO_W, comunaName, nameLength } from './comunasGeo'
import { RIVALS } from './content'

/** Polígonos de un path `M…L…Z` (una comuna puede tener más de una parte). */
function rings(d: string): [number, number][][] {
  return d
    .split('M')
    .filter(Boolean)
    .map((part) =>
      part
        .replace(/Z/g, '')
        .split('L')
        .map((pt) => pt.trim().split(/\s+/).map(Number) as [number, number]),
    )
}

/** Regla par-impar sobre todas las partes. */
function inside(d: string, x: number, y: number) {
  let hit = false
  for (const ring of rings(d)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}

const byName = (name: string) => COMUNAS.find((c) => comunaName(c) === name)

describe('comunasGeo · datos del mapa (SCRUM-204)', () => {
  it('trae las 34 comunas, sin repetir, dentro del viewBox', () => {
    expect(COMUNAS).toHaveLength(34)
    expect(new Set(COMUNAS.map(comunaName)).size).toBe(34)
    for (const name of ['Santiago', 'Providencia', 'Ñuñoa', 'Macul', 'Maipú', 'Puente Alto', 'San Bernardo', 'Lo Barnechea']) {
      expect(byName(name), name).toBeDefined()
    }
    for (const c of COMUNAS) {
      expect(c.x).toBeGreaterThan(0)
      expect(c.x).toBeLessThan(GEO_W)
      expect(c.y).toBeGreaterThan(0)
      expect(c.y).toBeLessThan(GEO_H)
      expect(c.d).toMatch(/^M[\d.]+ [\d.]+L/)
      // El nombre va en el centro de su comuna.
      expect(inside(c.d, c.x, c.y), comunaName(c)).toBe(true)
    }
  })

  it('destaca Providencia (tu comuna), Ñuñoa y Macul', () => {
    expect(COMUNAS.filter((c) => c.own).map(comunaName).sort()).toEqual(['Macul', 'Providencia', 'Ñuñoa'].sort())
    expect(COMUNAS.filter((c) => c.home).map(comunaName)).toEqual(['Providencia'])
    // El pin "Tú" (algo sobre el centro, como lo ubica el motor) cae dentro de Providencia.
    const home = byName('Providencia')!
    expect(inside(home.d, home.x, home.y - Math.min(30, home.s * 0.3))).toBe(true)
  })

  it('el largo del nombre es el de su línea más larga', () => {
    expect(nameLength(byName('Providencia')!)).toBe(11)
    expect(nameLength(byName('San Joaquín')!)).toBe(7)
  })

  it('cada rival queda dentro de su comuna real', () => {
    const comunaOf: Record<string, string> = {
      'Los Tigres de La Florida': 'La Florida',
      'Peñalolén United': 'Peñalolén',
      'Deportivo Ñuñoa': 'Ñuñoa',
    }
    expect(RIVALS.map((r) => r.name).sort()).toEqual(Object.keys(comunaOf).sort())
    for (const r of RIVALS) {
      const c = byName(comunaOf[r.name])!
      expect(inside(c.d, r.gx, r.gy), r.name).toBe(true)
    }
  })
})
