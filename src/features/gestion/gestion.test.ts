import { describe, expect, it } from 'vitest'
import { makeTeamAvailability } from '../../test/availability-fixtures'
import { makeMatch } from '../../test/matches-fixtures'
import {
  availabilitySlotOf,
  crewAt,
  crewContext,
  crewFit,
  dayCrew,
  dayCrewAria,
  dayLine,
  fitSentence,
  headToHeadRecord,
  pendingFrom,
  slotHours,
  startLine,
  toCrew,
  venueCost,
  weekdayName,
} from './gestion'
import type { Crew } from './gestion'

// 21-nov-2026 es sábado (día 6); 23-nov, lunes (día 1).
const SAT = '2026-11-21'
const MON = '2026-11-23'

const crew: Crew = {
  availability: makeTeamAvailability({ '6-manana': 4, '6-tarde': 6, '6-noche': 9, '1-noche': 1, '2-tarde': 7 }),
  needed: 7,
}

describe('gestión del desafío · lógica (SCRUM-235, SCRUM-236)', () => {
  it('toCrew: sin disponibilidad o si nadie marcó sus días no hay dato', () => {
    expect(toCrew(null, 7)).toBeNull()
    expect(toCrew(makeTeamAvailability({}, { membersAnswered: 0 }), 7)).toBeNull()
    const availability = makeTeamAvailability({}, { membersAnswered: 3 })
    expect(toCrew(availability, null)).toEqual({ availability, needed: null })
  })

  it('availabilitySlotOf: franjas del contrato (8–13, 13–19, 19–23)', () => {
    expect(availabilitySlotOf(8 * 60)).toBe('manana')
    expect(availabilitySlotOf(12 * 60 + 30)).toBe('manana')
    expect(availabilitySlotOf(13 * 60)).toBe('tarde')
    expect(availabilitySlotOf(18 * 60 + 30)).toBe('tarde')
    expect(availabilitySlotOf(19 * 60)).toBe('noche')
    expect(availabilitySlotOf(23 * 60)).toBe('noche')
    expect(slotHours('noche')).toBe('19–23')
  })

  it('dayCrew: la franja con más gente del día de la semana de esa fecha', () => {
    expect(dayCrew(crew, SAT)).toEqual({ count: 9, slot: 'noche' })
    expect(dayCrew(crew, '2026-11-28')).toEqual({ count: 9, slot: 'noche' })
    expect(dayCrew(crew, '2026-11-25')).toEqual({ count: 0, slot: null })
    expect(dayCrew(crew, 'mañana')).toBeNull()
  })

  it('crewAt: los que pueden en la franja de esa hora', () => {
    expect(crewAt(crew, SAT, 10 * 60)).toBe(4)
    expect(crewAt(crew, SAT, 18 * 60)).toBe(6)
    expect(crewAt(crew, SAT, 20 * 60)).toBe(9)
    expect(crewAt(crew, 'x', 20 * 60)).toBeNull()
  })

  it('crewFit y fitSentence: contra el formato; sin formato no se afirma nada', () => {
    expect(crewFit(9, 7)).toBe('sobra')
    expect(crewFit(7, 7)).toBe('justo')
    expect(crewFit(5, 7)).toBe('falta')
    expect(crewFit(5, null)).toBeNull()
    expect(fitSentence(9, 7)).toBe('Te sobran 2.')
    expect(fitSentence(8, 7)).toBe('Te sobra 1.')
    expect(fitSentence(7, 7)).toBe('Llegas justo.')
    expect(fitSentence(6, 7)).toBe('Te falta 1.')
    expect(fitSentence(4, 7)).toBe('Te faltan 3.')
    expect(fitSentence(4, null)).toBeNull()
  })

  it('weekdayName: en minúscula, para "el sábado"', () => {
    expect(weekdayName(SAT)).toBe('sábado')
    expect(weekdayName(MON)).toBe('lunes')
    expect(weekdayName('nada')).toBeNull()
  })

  it('dayLine: dice que la disponibilidad es semanal', () => {
    expect(dayLine(crew, SAT)).toBe('Los sábados pueden 9 en la noche. Te sobran 2.')
    expect(dayLine(crew, MON)).toBe('Los lunes puede 1 en la noche. Te faltan 6.')
    expect(dayLine(crew, '2026-11-24')).toBe('Los martes pueden 7 en la tarde. Llegas justo.')
    expect(dayLine(crew, '2026-11-25')).toBe('Los miércoles nadie marcó que puede.')
    expect(dayLine({ ...crew, needed: null }, SAT)).toBe('Los sábados pueden 9 en la noche.')
    expect(dayLine(crew, 'x')).toBeNull()
  })

  it('startLine: los de la franja de la hora elegida', () => {
    expect(startLine(crew, SAT, 20 * 60, '20:00')).toBe('A las 20:00 pueden 9. Te sobran 2.')
    expect(startLine(crew, SAT, 10 * 60, '10:00')).toBe('A las 10:00 pueden 4. Te faltan 3.')
    expect(startLine(crew, MON, 20 * 60, '20:00')).toBe('A las 20:00 puede 1. Te faltan 6.')
    expect(startLine(crew, MON, 10 * 60, '10:00')).toBe('A las 10:00 nadie marcó que puede.')
    expect(startLine({ ...crew, needed: null }, SAT, 20 * 60, '20:00')).toBe('A las 20:00 pueden 9.')
    expect(startLine(crew, 'x', 600, '10:00')).toBeNull()
  })

  it('dayCrewAria y crewContext', () => {
    expect(dayCrewAria(9, 7)).toBe('9 disponibles, te sobran 2')
    expect(dayCrewAria(1, 7)).toBe('1 disponible, faltan 6')
    expect(dayCrewAria(3, null)).toBe('3 disponibles')
    expect(crewContext('Equipo 2', crew, SAT)).toBe('Equipo 2 · 9 disponibles el sábado')
    expect(crewContext('Equipo 2', crew, MON)).toBe('Equipo 2 · 1 disponible el lunes')
    expect(crewContext('Equipo 2', crew, 'x')).toBeNull()
  })

  describe('venueCost', () => {
    const price = { perHour: 18_667, format: null, note: null }

    it('total = precio por hora × duración; cuota entre los disponibles, hacia arriba a $100', () => {
      // 18.667 × 1,5 = 28.000,5 → 28.001; entre 9 = 3.111,2 → $3.200.
      expect(venueCost(price, 90, 9)).toEqual({ total: 28_001, perPlayer: 3_200, players: 9 })
      expect(venueCost({ ...price, perHour: 20_000 }, 60, 10)).toEqual({ total: 20_000, perPlayer: 2_000, players: 10 })
      expect(venueCost({ ...price, perHour: 20_000 }, 120, 7)).toEqual({ total: 40_000, perPlayer: 5_800, players: 7 })
    })

    it('sin disponibles solo hay total; sin precio no hay costo', () => {
      expect(venueCost(price, 90, null)).toEqual({ total: 28_001, perPlayer: null, players: null })
      expect(venueCost(price, 90, 0)).toEqual({ total: 28_001, perPlayer: null, players: null })
      expect(venueCost(null, 90, 9)).toBeNull()
    })
  })

  it('headToHeadRecord: G-E-P de mi equipo; sin partidos jugados no hay historial', () => {
    expect(headToHeadRecord({ teamAWins: 1, teamBWins: 0, draws: 1, played: 2 })).toBe('1-1-0')
    expect(headToHeadRecord({ teamAWins: 0, teamBWins: 3, draws: 0, played: 3 })).toBe('0-0-3')
    expect(headToHeadRecord({ teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })).toBeNull()
    expect(headToHeadRecord(null)).toBeNull()
  })

  it('pendingFrom: el desafío propuesto que ese rival me mandó', () => {
    const from = (id: string, rivalId: string, status: 'propuesto' | 'confirmado' = 'propuesto') =>
      makeMatch({
        id,
        status,
        teams: [
          { id: rivalId, name: 'Rival', sport: 'futbol', logoUrl: null, side: 'proponente' },
          { id: 'team-1', name: 'Yo', sport: 'futbol', logoUrl: null, side: 'rival' },
        ],
      })
    const received = [from('m-1', 'team-7'), from('m-2', 'team-2', 'confirmado'), from('m-3', 'team-2')]
    expect(pendingFrom(received, 'team-2')?.id).toBe('m-3')
    expect(pendingFrom(received, 'team-7')?.id).toBe('m-1')
    // Yo lo desafié a él (él es el lado rival): no es "ya te desafió".
    expect(pendingFrom(received, 'team-1')).toBeNull()
    expect(pendingFrom([], 'team-2')).toBeNull()
  })
})
