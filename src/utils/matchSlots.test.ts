import { describe, expect, it } from 'vitest'
import {
  FIRST_START_MINUTES,
  LAST_START_MINUTES,
  MATCH_DURATIONS,
  SLOT_GROUPS,
  SLOT_PAST_LABEL,
  addDaysToKey,
  availabilityLabel,
  blocksForDay,
  buildDaySlots,
  dayBounds,
  formatSantiagoRange,
  formatSantiagoTime,
  occupiedLabel,
  santiagoDayKey,
  santiagoDayStart,
  santiagoWallTimeToDate,
  slotAvailability,
  slotEnd,
  slotGroup,
} from './matchSlots'
import type { OccupancyBlock } from './matchSlots'

/*
 * Todos los instantes van en ISO UTC explícito: los tests no dependen de la zona
 * del proceso (CI corre en UTC, el dev en America/Santiago).
 * Noviembre 2030 en Chile = horario de verano (UTC−3).
 */
const DAY = '2030-11-15'
const NOW = new Date('2030-11-15T03:00:00.000Z') // 00:00 del 15-nov en Chile
// Confirmado 19:00–20:00 (Chile) = 22:00–23:00 UTC.
const BLOCK_19_20: OccupancyBlock = { startAt: '2030-11-15T22:00:00.000Z', endAt: '2030-11-15T23:00:00.000Z' }

function slotAt(dayKey: string, label: string) {
  const slot = buildDaySlots(dayKey).find((item) => item.label === label)
  if (!slot) {
    throw new Error(`no existe ${label}`)
  }
  return slot
}

function disabledLabels(duration: number, blocks: OccupancyBlock[], dayKey = DAY, now = NOW): string[] {
  return buildDaySlots(dayKey)
    .filter((slot) => slotAvailability(slot.start, duration, blocks, now).disabled)
    .map((slot) => slot.label)
}

describe('matchSlots (SCRUM-63)', () => {
  it('SCRUM-165 AC-1: 31 inicios de 08:00 a 23:00 (inclusive) cada 30 min y solo 60/90/120 min de duración', () => {
    const slots = buildDaySlots(DAY)
    expect(slots).toHaveLength(31)
    expect(slots[0].label).toBe('08:00')
    expect(slots[30].label).toBe('23:00')
    expect([FIRST_START_MINUTES, LAST_START_MINUTES]).toEqual([480, 1380])
    expect(slots.some((slot) => slot.minutes < 8 * 60 || slot.minutes > 23 * 60)).toBe(false)
    expect(slots.every((slot) => slot.minutes % 30 === 0)).toBe(true)
    expect(MATCH_DURATIONS).toEqual([60, 90, 120])
    // 19:00 en Chile (UTC−3) = 22:00 UTC.
    expect(slotAt(DAY, '19:00').start.toISOString()).toBe('2030-11-15T22:00:00.000Z')
    expect(slotEnd(slotAt(DAY, '19:00').start, 90).toISOString()).toBe('2030-11-15T23:30:00.000Z')
  })

  it('SCRUM-165 AC-2: grupos Mañana 08–11:30 (8), Tarde 12–17:30 (12), Noche 18–23:00 (11); sin Madrugada', () => {
    expect(SLOT_GROUPS.map((group) => group.id)).toEqual(['manana', 'tarde', 'noche'])
    expect(slotGroup(0)).toBeNull()
    expect(slotGroup(7 * 60 + 30)).toBeNull()
    expect(slotGroup(8 * 60)).toBe('manana')
    expect(slotGroup(11 * 60 + 30)).toBe('manana')
    expect(slotGroup(12 * 60)).toBe('tarde')
    expect(slotGroup(17 * 60 + 30)).toBe('tarde')
    expect(slotGroup(18 * 60)).toBe('noche')
    expect(slotGroup(23 * 60)).toBe('noche')
    expect(slotGroup(23 * 60 + 30)).toBeNull()
    const count = (id: string) => buildDaySlots(DAY).filter((slot) => slot.group === id).length
    expect([count('manana'), count('tarde'), count('noche')]).toEqual([8, 12, 11])
  })

  it('SCRUM-165 AC-1 y AC-3: 23:00 existe y está libre con 60, 90 y 120 min; con 120 termina a la 01:00 del día siguiente', () => {
    const at23 = slotAt(DAY, '23:00')
    for (const duration of MATCH_DURATIONS) {
      expect(slotAvailability(at23.start, duration, [], NOW).disabled).toBe(false)
    }
    expect(formatSantiagoRange(at23.start, slotEnd(at23.start, 120))).toBe('vie 15 nov · 23:00 – sáb 16 nov · 01:00')
  })

  describe('AC-02: confirmado 19:00–20:00', () => {
    const around = (labels: string[]) =>
      labels.filter((label) => ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'].includes(label))

    it('60 min: 18:30, 19:00 y 19:30 deshabilitados; 18:00 y 20:00 habilitados', () => {
      expect(around(disabledLabels(60, [BLOCK_19_20]))).toEqual(['18:30', '19:00', '19:30'])
    })

    it('90 min: 18:00 a 19:30 deshabilitados; 17:30 y 20:00 habilitados', () => {
      expect(around(disabledLabels(90, [BLOCK_19_20]))).toEqual(['18:00', '18:30', '19:00', '19:30'])
    })

    it('120 min: 17:30 a 19:30 deshabilitados; 17:00 y 20:00 habilitados', () => {
      expect(around(disabledLabels(120, [BLOCK_19_20]))).toEqual(['17:30', '18:00', '18:30', '19:00', '19:30'])
    })

    it('el motivo trae el bloque: "Ocupado 19:00–20:00"', () => {
      const availability = slotAvailability(slotAt(DAY, '19:30').start, 60, [BLOCK_19_20], NOW)
      expect(availability).toEqual({ disabled: true, reason: 'busy', block: BLOCK_19_20 })
      expect(availabilityLabel(availability)).toBe('Ocupado 19:00–20:00')
      expect(availabilityLabel(slotAvailability(slotAt(DAY, '20:00').start, 60, [BLOCK_19_20], NOW))).toBeNull()
    })
  })

  it('AC-03 / SCRUM-165 AC-5: un confirmado del día siguiente deshabilita los inicios de la noche que lo pisan', () => {
    const nextDay: OccupancyBlock = { startAt: '2030-11-16T03:00:00.000Z', endAt: '2030-11-16T04:00:00.000Z' } // 00:00–01:00
    expect(disabledLabels(60, [nextDay]).filter((label) => label >= '22:00')).toEqual([])
    expect(disabledLabels(120, [nextDay]).filter((label) => label >= '22:00')).toEqual(['22:30', '23:00'])
    const lateNext: OccupancyBlock = { startAt: '2030-11-16T03:30:00.000Z', endAt: '2030-11-16T04:30:00.000Z' } // 00:30–01:30
    expect(disabledLabels(120, [lateNext]).filter((label) => label >= '22:00')).toEqual(['23:00'])
    expect(disabledLabels(60, [lateNext])).toEqual([])
  })

  it('SCRUM-127 AC-5: si el bloque que deshabilita empieza el día siguiente, el motivo dice "(día siguiente)"', () => {
    const nextDay: OccupancyBlock = { startAt: '2030-11-16T03:00:00.000Z', endAt: '2030-11-16T04:00:00.000Z' } // 00:00–01:00 del 16
    const at23 = slotAvailability(slotAt(DAY, '23:00').start, 120, [nextDay], NOW)
    expect(availabilityLabel(at23, DAY)).toBe('Ocupado 00:00–01:00 (día siguiente)')
    // Un bloque del mismo día no lleva el sufijo, ni tampoco sin día (compatibilidad).
    expect(availabilityLabel(slotAvailability(slotAt(DAY, '19:30').start, 60, [BLOCK_19_20], NOW), DAY)).toBe(
      'Ocupado 19:00–20:00',
    )
    expect(availabilityLabel(at23)).toBe('Ocupado 00:00–01:00')
  })

  it('un inicio igual o anterior a ahora queda deshabilitado como "Ya pasó"', () => {
    const now = new Date('2030-11-15T21:00:00.000Z') // 18:00 en Chile
    const at18 = slotAvailability(slotAt(DAY, '18:00').start, 60, [], now)
    expect(at18).toEqual({ disabled: true, reason: 'past' })
    expect(availabilityLabel(at18)).toBe(SLOT_PAST_LABEL)
    expect(slotAvailability(slotAt(DAY, '18:30').start, 60, [], now).disabled).toBe(false)
  })

  it('ignora bloques con fechas inválidas', () => {
    const broken: OccupancyBlock = { startAt: 'x', endAt: 'y' }
    expect(disabledLabels(60, [broken], DAY, new Date('2030-11-01T00:00:00.000Z'))).toEqual([])
    expect(blocksForDay([broken], DAY)).toEqual([])
  })

  describe('cambio de horario (DST de Chile)', () => {
    it('inicio del horario de verano (dom 6-sep-2026): 00:00 y 00:30 no existen (fuera de la ventana igual)', () => {
      const slots = buildDaySlots('2026-09-06')
      expect(slots).toHaveLength(31)
      expect(slots[0].label).toBe('08:00')
      expect(slots[0].start.toISOString()).toBe('2026-09-06T11:00:00.000Z')
      expect(santiagoWallTimeToDate('2026-09-06', 30)).toBeNull()
      expect(santiagoDayStart('2026-09-06')?.toISOString()).toBe('2026-09-06T04:00:00.000Z')
      // Antes del salto (UTC−4) y después (UTC−3).
      expect(slotAt('2026-09-05', '23:00').start.toISOString()).toBe('2026-09-06T03:00:00.000Z')
      expect(slotAt('2026-09-06', '19:00').start.toISOString()).toBe('2026-09-06T22:00:00.000Z')
    })

    it('fin del horario de verano (sáb 4-abr-2026): 23:00 existe dos veces y se usa la primera', () => {
      const slots = buildDaySlots('2026-04-04')
      expect(slots).toHaveLength(31)
      expect(slotAt('2026-04-04', '23:00').start.toISOString()).toBe('2026-04-05T02:00:00.000Z')
      expect(slotAt('2026-04-04', '19:00').start.toISOString()).toBe('2026-04-04T22:00:00.000Z')
      expect(slotAt('2026-04-05', '19:00').start.toISOString()).toBe('2026-04-05T23:00:00.000Z')
    })

    it('la duración es tiempo real: 23:00 + 120 min cruza el salto de septiembre', () => {
      const start = slotAt('2026-09-05', '23:00').start
      const end = slotEnd(start, 120)
      expect(end.toISOString()).toBe('2026-09-06T05:00:00.000Z')
      expect(formatSantiagoTime(end)).toBe('02:00')
      // Un confirmado 01:00–02:00 del domingo choca con 22:30 y 23:00 (120 min) del sábado.
      const block: OccupancyBlock = { startAt: '2026-09-06T04:00:00.000Z', endAt: '2026-09-06T05:00:00.000Z' }
      const now = new Date('2026-09-01T12:00:00.000Z')
      expect(disabledLabels(120, [block], '2026-09-05', now).filter((label) => label >= '22:00')).toEqual(['22:30', '23:00'])
      expect(disabledLabels(60, [block], '2026-09-05', now)).toEqual([])
    })

    it('SCRUM-165 AC-7: en los días de cambio de hora de 2027 la ventana sigue siendo 08:00–23:00 (un solo 23:00)', () => {
      const autumn = buildDaySlots('2027-04-03')
      expect(autumn).toHaveLength(31)
      expect([autumn[0].label, autumn[30].label]).toEqual(['08:00', '23:00'])
      expect(autumn.filter((slot) => slot.label === '23:00')).toHaveLength(1)
      // 23:00 existe dos veces esa noche (02:00Z y 03:00Z): se ofrece el primer instante (−03).
      expect(slotAt('2027-04-03', '23:00').start.toISOString()).toBe('2027-04-04T02:00:00.000Z')
      expect(slotAt('2027-04-03', '08:00').start.toISOString()).toBe('2027-04-03T11:00:00.000Z')
      const spring = buildDaySlots('2027-09-05')
      expect(spring).toHaveLength(31)
      expect([spring[0].label, spring[30].label]).toEqual(['08:00', '23:00'])
      expect(slotAt('2027-09-05', '08:00').start.toISOString()).toBe('2027-09-05T11:00:00.000Z')
      expect(slotAt('2027-09-05', '23:00').start.toISOString()).toBe('2027-09-06T02:00:00.000Z')
    })
  })

  it('fecha de Chile, suma de días y límites del input (hoy y hoy + 365 d)', () => {
    // 02:00 UTC del 16 = 23:00 del 15 en Chile.
    expect(santiagoDayKey(new Date('2030-11-16T02:00:00.000Z'))).toBe('2030-11-15')
    expect(addDaysToKey('2030-12-31', 1)).toBe('2031-01-01')
    expect(addDaysToKey('nada', 1)).toBe('')
    expect(dayBounds(new Date('2031-03-01T15:00:00.000Z'))).toEqual({ min: '2031-03-01', max: '2032-02-29' })
    expect(santiagoWallTimeToDate('nada', 0)).toBeNull()
    expect(buildDaySlots('nada')).toEqual([])
  })

  it('bloques del día: incluye el que cruza la medianoche hacia o desde el día', () => {
    const before: OccupancyBlock = { startAt: '2030-11-15T02:00:00.000Z', endAt: '2030-11-15T04:00:00.000Z' } // 23:00 del 14 → 01:00
    const nextDay: OccupancyBlock = { startAt: '2030-11-16T13:00:00.000Z', endAt: '2030-11-16T14:00:00.000Z' }
    expect(blocksForDay([before, BLOCK_19_20, nextDay], DAY)).toEqual([before, BLOCK_19_20])
    expect(blocksForDay([BLOCK_19_20], 'nada')).toEqual([])
    expect(occupiedLabel(before)).toBe('Ocupado 23:00–01:00')
  })

  it('rango del resumen en hora de Chile, con el día de fin si cruza la medianoche', () => {
    const start = slotAt(DAY, '19:00').start
    expect(formatSantiagoRange(start, slotEnd(start, 90))).toBe('vie 15 nov · 19:00–20:30')
    const late = slotAt(DAY, '23:00').start
    expect(formatSantiagoRange(late, slotEnd(late, 90))).toBe('vie 15 nov · 23:00 – sáb 16 nov · 00:30')
  })
})
