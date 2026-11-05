import { describe, expect, it } from 'vitest'
import {
  DURATION_ERROR,
  END_BEFORE_START_ERROR,
  END_REQUIRED_ERROR,
  MATCH_MAX_START_DAYS,
  START_HORIZON_ERROR,
  START_PAST_ERROR,
  maxStartLocalValue,
  START_REQUIRED_ERROR,
  addMinutesToLocalInput,
  formatLongDay,
  formatMatchRange,
  formatShortDay,
  formatTimeRange,
  localInputToIso,
  parseLocalInput,
  toLocalInputValue,
  validateSchedule,
} from './matchSchedule'

const iso = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo, d, h, mi).toISOString()

describe('matchSchedule', () => {
  it('formatea el rango local es-CL: "dom 25 oct · 18:00–19:30"', () => {
    expect(formatMatchRange(iso(2026, 9, 25, 18), iso(2026, 9, 25, 19, 30))).toBe('dom 25 oct · 18:00–19:30')
  })

  it('si termina otro día muestra ambas fechas', () => {
    expect(formatMatchRange(iso(2026, 9, 25, 23), iso(2026, 9, 26, 1))).toBe(
      'dom 25 oct · 23:00 – lun 26 oct · 01:00',
    )
    expect(formatTimeRange(iso(2026, 9, 25, 23), iso(2026, 9, 26, 1))).toBe('23:00 – lun 26 oct · 01:00')
  })

  it('fechas inválidas → "—"', () => {
    expect(formatMatchRange('nope', iso(2026, 9, 25, 18))).toBe('—')
    expect(formatTimeRange('nope', 'nope')).toBe('—')
    expect(formatLongDay('nope')).toBe('—')
  })

  it('quita puntos de abreviatura ("sept." → "sept") y formatea el día largo', () => {
    expect(formatShortDay(new Date(2026, 8, 3))).toBe('jue 3 sept')
    expect(formatLongDay(iso(2026, 9, 25, 18))).toBe('domingo, 25 de octubre de 2026')
    expect(formatTimeRange(iso(2026, 9, 25, 18), iso(2026, 9, 25, 19, 30))).toBe('18:00–19:30')
  })

  it('convierte datetime-local ↔ Date ↔ ISO UTC', () => {
    const local = toLocalInputValue(new Date(2026, 9, 25, 8, 5))
    expect(local).toBe('2026-10-25T08:05')
    expect(parseLocalInput(local)?.getTime()).toBe(new Date(2026, 9, 25, 8, 5).getTime())
    expect(parseLocalInput('  ')).toBeNull()
    expect(localInputToIso(local)).toBe(new Date(2026, 9, 25, 8, 5).toISOString())
    expect(addMinutesToLocalInput(local, 90)).toBe('2026-10-25T09:35')
    expect(addMinutesToLocalInput('', 90)).toBe('')
  })

  describe('validateSchedule', () => {
    const now = new Date(2026, 9, 20, 12, 0)

    it('exige inicio y fin', () => {
      expect(validateSchedule('', '', now)).toEqual({ startAt: START_REQUIRED_ERROR, endAt: END_REQUIRED_ERROR })
    })

    it('el inicio debe ser futuro', () => {
      expect(validateSchedule('2026-10-20T11:00', '2026-10-20T12:30', now).startAt).toBe(START_PAST_ERROR)
    })

    it('SCRUM-115 AC-3: tope de 1 año inclusivo (+365 d ok; +365 d y 1 min → error)', () => {
      const limit = new Date(now.getTime() + MATCH_MAX_START_DAYS * 24 * 60 * 60 * 1000)
      const at = (date: Date) => toLocalInputValue(date)
      const end = (date: Date) => toLocalInputValue(new Date(date.getTime() + 90 * 60_000))
      expect(validateSchedule(at(limit), end(limit), now).startAt).toBeUndefined()
      const over = new Date(limit.getTime() + 60_000)
      expect(validateSchedule(at(over), end(over), now).startAt).toBe(START_HORIZON_ERROR)
      expect(maxStartLocalValue(now)).toBe(at(limit))
    })

    it('el fin debe ser posterior al inicio', () => {
      expect(validateSchedule('2026-10-21T18:00', '2026-10-21T18:00', now).endAt).toBe(END_BEFORE_START_ERROR)
    })

    it('duración entre 15 minutos y 6 horas', () => {
      expect(validateSchedule('2026-10-21T18:00', '2026-10-21T18:10', now).endAt).toBe(DURATION_ERROR)
      expect(validateSchedule('2026-10-21T18:00', '2026-10-22T00:01', now).endAt).toBe(DURATION_ERROR)
      expect(validateSchedule('2026-10-21T18:00', '2026-10-21T18:15', now)).toEqual({})
      expect(validateSchedule('2026-10-21T18:00', '2026-10-22T00:00', now)).toEqual({})
    })
  })
})
