import { describe, expect, it } from 'vitest'
import { makeMatchDetail } from '../../test/matches-fixtures'
import {
  conflictCopy,
  isExpiredProposal,
  teamInitials,
  venueComuna,
  versusDay,
  versusDuration,
  versusHour,
  versusSummary,
} from './versusText'

// 18:00–19:30 en Chile (UTC−3): la hora se muestra en America/Santiago (SCRUM-127).
const START = '2030-10-26T21:00:00.000Z'
const END = '2030-10-26T22:30:00.000Z'

describe('versusText', () => {
  it('venueComuna: comuna de SCRUM-123 o, si no llega, la ciudad', () => {
    const venue = { id: 'v', name: 'C', address: 'A', city: 'Santiago' }
    expect(venueComuna({ ...venue, comuna: { id: 'n', nombre: 'Ñuñoa' } })).toBe('Ñuñoa')
    expect(venueComuna({ ...venue, comuna: null })).toBe('Santiago')
    expect(venueComuna(venue)).toBe('Santiago')
  })

  it('día, hora y duración en es-CL; "—" con fechas inválidas', () => {
    expect(versusDay(START)).toBe('sábado 26 de octubre')
    expect(versusHour(START)).toBe('18:00')
    expect(versusDuration(START, END)).toBe('90 minutos')
    expect(versusDay('x')).toBe('—')
    expect(versusHour('x')).toBe('—')
    expect(versusDuration('x', END)).toBe('—')
    expect(versusDuration(END, START)).toBe('—')
  })

  it('isExpiredProposal: solo propuestos con inicio pasado', () => {
    const now = new Date(START)
    expect(isExpiredProposal({ status: 'propuesto', startAt: START }, now)).toBe(true)
    expect(isExpiredProposal({ status: 'propuesto', startAt: START }, new Date('2030-10-26T20:59:00.000Z'))).toBe(false)
    expect(isExpiredProposal({ status: 'confirmado', startAt: START }, now)).toBe(false)
    expect(isExpiredProposal({ status: 'propuesto', startAt: 'x' }, now)).toBe(false)
  })

  it('versusSummary: "A contra B, cancha, día, hora, duración"', () => {
    expect(versusSummary(makeMatchDetail(), 'Halcones', 'Leones')).toBe(
      'Halcones contra Leones, Cancha Ñuñoa, sábado 26 de octubre, 18:00, 90 minutos',
    )
    expect(versusSummary(makeMatchDetail(), 'Halcones', null)).toBe(
      'Halcones, desafío sin rival, Cancha Ñuñoa, sábado 26 de octubre, 18:00, 90 minutos',
    )
  })

  it('teamInitials: dos palabras → dos iniciales; una palabra → dos letras', () => {
    expect(teamInitials('Halcones del Barrio')).toBe('HD')
    expect(teamInitials('  leones ')).toBe('LE')
    expect(teamInitials('')).toBe('?')
  })

  it('conflictCopy: archivado y horario tomado usan el copy de §2; el resto, el mensaje', () => {
    expect(conflictCopy('Uno de los equipos está archivado')).toBe(
      'Este desafío ya no se puede responder. Uno de los equipos está archivado.',
    )
    expect(conflictCopy('Ese horario ya lo tomó otro partido en esta cancha')).toBe(
      'Ese horario ya lo tomó otro partido en esta cancha. El desafío sigue pendiente.',
    )
    expect(conflictCopy('Ese horario ya lo tomó otro partido.')).toBe(
      'Ese horario ya lo tomó otro partido. El desafío sigue pendiente.',
    )
    expect(conflictCopy('El partido ya no está pendiente de respuesta')).toBe(
      'El partido ya no está pendiente de respuesta',
    )
  })
})
