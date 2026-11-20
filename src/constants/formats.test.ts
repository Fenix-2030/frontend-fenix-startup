import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TEAM_FORMAT,
  FOOTBALL_FORMATS,
  FORMAT_CODES,
  FORMAT_NAMES,
  PLAYERS_PER_SIDE,
  isFootballFormat,
  perSideLabel,
  playersOnPitch,
  toFootballFormat,
} from './formats'

describe('formato de fútbol (token del contrato de gestión deportiva)', () => {
  it('los tokens wire son f5, f7 y f11, en ese orden', () => {
    expect(FOOTBALL_FORMATS).toEqual(['f5', 'f7', 'f11'])
  })

  it('jugadores por lado y en cancha (divisor de la cuota): 5/10, 7/14, 11/22', () => {
    expect(FOOTBALL_FORMATS.map((format) => [PLAYERS_PER_SIDE[format], playersOnPitch(format)])).toEqual([
      [5, 10],
      [7, 14],
      [11, 22],
    ])
  })

  it('etiquetas: sigla, nombre completo y "N por lado"', () => {
    expect(FOOTBALL_FORMATS.map((format) => FORMAT_CODES[format])).toEqual(['F5', 'F7', 'F11'])
    expect(FOOTBALL_FORMATS.map((format) => FORMAT_NAMES[format])).toEqual(['Fútbol 5', 'Fútbol 7', 'Fútbol 11'])
    expect(FOOTBALL_FORMATS.map(perSideLabel)).toEqual(['5 por lado', '7 por lado', '11 por lado'])
  })

  it('F7 es el formato preseleccionado al crear un equipo', () => {
    expect(DEFAULT_TEAM_FORMAT).toBe('f7')
  })

  it.each([undefined, null, '', 'F7', 'f9', 7, {}])('toFootballFormat(%j) → null (ausente o desconocido)', (value) => {
    expect(isFootballFormat(value)).toBe(false)
    expect(toFootballFormat(value)).toBeNull()
  })

  it.each(FOOTBALL_FORMATS)('toFootballFormat(%j) conserva el token', (format) => {
    expect(isFootballFormat(format)).toBe(true)
    expect(toFootballFormat(format)).toBe(format)
  })
})
