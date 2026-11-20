import { describe, expect, it } from 'vitest'
import {
  cartelSummary,
  challengeDayBounds,
  formatLongDay,
  nextFreeSlot,
  noRivalsText,
  noVenuesText,
  presetBlock,
  presetDay,
  presetRival,
  sentTitle,
  takenText,
} from './lanzar'

// 15-mar-2031 en Chile = UTC−3. 18:00 → 21:00Z.
const DAY = '2031-03-15'
const NOW = new Date('2031-03-01T15:00:00.000Z')
const TAKEN = '2031-03-15T21:00:00.000Z' // 18:00

describe('lanzar · hora sugerida tras un 409 (SPEC §2)', () => {
  it('sugiere el primer inicio posterior al tomado que no choca con la ocupación recargada', () => {
    // Confirmados 18:00–19:30 y 19:30–20:30: con 90 min el primero libre es 20:30.
    const blocks = [
      { startAt: TAKEN, endAt: '2031-03-15T22:30:00.000Z' },
      { startAt: '2031-03-15T22:30:00.000Z', endAt: '2031-03-15T23:30:00.000Z' },
    ]
    expect(nextFreeSlot(DAY, TAKEN, 90, blocks, NOW)?.label).toBe('20:30')
  })

  it('aunque la ocupación aún no traiga el bloque, nunca sugiere la hora tomada', () => {
    expect(nextFreeSlot(DAY, TAKEN, 60, [], NOW)?.label).toBe('18:30')
  })

  it('sin inicios libres después del tomado ese día → null', () => {
    const blocks = [{ startAt: TAKEN, endAt: '2031-03-16T03:00:00.000Z' }]
    expect(nextFreeSlot(DAY, TAKEN, 60, blocks, NOW)).toBeNull()
  })

  it('el texto: con sugerencia, sin sugerencia y mientras recarga', () => {
    const slot = nextFreeSlot(DAY, TAKEN, 60, [], NOW)
    expect(takenText('Parque X', slot)).toBe('Esa hora se acaba de tomar en Parque X. Te sugerimos las 18:30.')
    expect(takenText('Parque X', null)).toBe('Esa hora se acaba de tomar en Parque X. Elige otro horario.')
    expect(takenText('Parque X', undefined)).toBe('Esa hora se acaba de tomar en Parque X.')
  })
})

describe('lanzar · días y cartel', () => {
  it('14 días desde mañana, en Chile', () => {
    // 01:00Z del 2-mar = 22:00 del 1-mar en Chile.
    expect(challengeDayBounds(new Date('2031-03-02T01:00:00.000Z'))).toEqual({ min: '2031-03-02', max: '2031-03-15' })
  })

  it('SCRUM-234: `?dia=` vale solo si es una fecha elegible; si no, parte en el primer día', () => {
    const bounds = { min: '2031-03-02', max: '2031-03-15' }
    expect(presetDay('2031-03-07', bounds)).toBe('2031-03-07')
    expect(presetDay('2031-03-02', bounds)).toBe('2031-03-02')
    expect(presetDay('2031-03-15', bounds)).toBe('2031-03-15')
    expect(presetDay('2031-03-01', bounds)).toBe('2031-03-02')
    expect(presetDay('2031-03-16', bounds)).toBe('2031-03-02')
    expect(presetDay('sábado', bounds)).toBe('2031-03-02')
    expect(presetDay('2031-3-7', bounds)).toBe('2031-03-02')
    expect(presetDay(null, bounds)).toBe('2031-03-02')
  })

  it('SCRUM-234: `?franja=` vale solo si es un bloque del horario', () => {
    expect(presetBlock('manana')).toBe('manana')
    expect(presetBlock('tarde')).toBe('tarde')
    expect(presetBlock('noche')).toBe('noche')
    expect(presetBlock('madrugada')).toBeNull()
    expect(presetBlock(null)).toBeNull()
  })

  it('día largo en Chile', () => {
    expect(formatLongDay(new Date(TAKEN))).toBe('sábado 15')
  })

  it('resumen accesible: solo lo elegido, con el formato de SPEC §4', () => {
    expect(cartelSummary({ teamName: 'Halcones', rivalName: null, venueName: null, startIso: null, duration: 90 })).toBe(
      'Halcones contra un rival por elegir',
    )
    expect(
      cartelSummary({ teamName: 'Halcones', rivalName: 'Leones', venueName: 'Parque X', startIso: TAKEN, duration: 90 }),
    ).toBe('Halcones contra Leones, Parque X, sábado 15, 18:00, 90 minutos')
  })

  it('copy con deporte y rival', () => {
    expect(noRivalsText('Fútbol')).toBe('No hay equipos de Fútbol en tus comunas')
    expect(noVenuesText('Fútbol')).toBe('Todavía no hay canchas de Fútbol en Fénix')
    expect(sentTitle('Leones')).toBe('Desafío enviado a Leones.')
  })
})

describe('lanzar · rival precargado por la revancha (SCRUM-198)', () => {
  it('lee `state.rival` del enlace "Pedir la revancha"', () => {
    expect(presetRival({ rival: { id: 'team-2', name: 'Leones', sport: 'basquetbol', logoUrl: 'https://cdn/x.png' } })).toEqual({
      id: 'team-2',
      name: 'Leones',
      sport: 'basquetbol',
      logoUrl: 'https://cdn/x.png',
      comunas: [],
      sharedComunas: 0,
    })
    expect(presetRival({ rival: { id: 'team-2', name: 'Leones' } })).toMatchObject({ sport: 'futbol', logoUrl: null })
  })

  it('sin state, o con uno que no es un rival, no precarga nada', () => {
    expect(presetRival(null)).toBeNull()
    expect(presetRival(undefined)).toBeNull()
    expect(presetRival({})).toBeNull()
    expect(presetRival({ rival: 'team-2' })).toBeNull()
    expect(presetRival({ rival: { id: 7, name: 'Leones' } })).toBeNull()
    expect(presetRival({ rival: { id: 'team-2' } })).toBeNull()
  })
})
