import { describe, expect, it } from 'vitest'
import { buildDaySlots } from '../../utils/matchSlots'
import type { OccupancyBlock } from '../../utils/matchSlots'
import {
  alternativeBlock,
  defaultBlock,
  freeByGroup,
  longDayLabel,
  pickText,
  shortDayLabel,
  shorterDurationWithFree,
  stripDays,
  stripMonths,
} from './cuando'

/*
 * SCRUM-165 · reglas de la vista "¿Cuándo se juega?" (brief SCRUM-164). Instantes en ISO UTC
 * explícito: no dependen de la zona del proceso. Noviembre 2026 en Chile = UTC−3.
 */
const NOW = new Date('2026-11-11T15:00:00.000Z') // mié 11-nov, 12:00 en Chile
const THU = '2026-11-12'
const SAT = '2026-11-14'

/** Confirmado entre dos horas de pared del jueves 12 (UTC−3). */
function block(from: string, to: string, day = THU): OccupancyBlock {
  const at = (time: string) => {
    const [h, m] = time.split(':').map(Number)
    const base = Date.parse(`${day}T00:00:00.000Z`) + (h * 60 + m + 180) * 60_000
    return new Date(base).toISOString()
  }
  return { startAt: at(from), endAt: at(to) }
}

describe('cuando · tira de días', () => {
  it('14 días de mañana a mañana + 13, con día de la semana, fin de semana y nombre accesible', () => {
    const days = stripDays('2026-11-12', '2026-11-25', NOW)
    expect(days).toHaveLength(14)
    expect(days[0]).toEqual({
      key: '2026-11-12',
      weekdayShort: 'jue',
      dayNumber: 12,
      month: 10,
      weekend: false,
      ariaLabel: 'jueves 12 de noviembre',
    })
    expect(days.filter((day) => day.weekend).map((day) => day.dayNumber)).toEqual([14, 15, 21, 22])
    expect(days[13].ariaLabel).toBe('miércoles 25 de noviembre')
    expect(stripMonths(days)).toBe('noviembre')
    expect(stripDays('nada', '2026-11-25', NOW)).toEqual([])
    expect(stripDays('2026-1-1', '2026-11-25', NOW)).toEqual([])
  })

  it('si la sesión cruzó la medianoche el primer día dice "hoy"; el mes cambia en la leyenda', () => {
    const days = stripDays('2026-11-12', '2026-11-25', new Date('2026-11-12T03:30:00.000Z')) // 00:30 del 12
    expect(days[0].weekdayShort).toBe('hoy')
    expect(days[0].ariaLabel).toBe('hoy, jueves 12 de noviembre')
    expect(stripMonths(stripDays('2026-11-25', '2026-12-08', NOW))).toBe('noviembre – diciembre')
    expect(shortDayLabel('2026-11-13')).toBe('vie 13')
    expect(longDayLabel('2026-11-12')).toBe('jueves 12')
    expect(shortDayLabel('x')).toBe('')
    expect(longDayLabel('x')).toBe('')
  })
})

describe('cuando · bloque abierto por defecto (DECISIÓN del dueño, SCRUM-164 10625)', () => {
  const allFree = { manana: 8, tarde: 12, noche: 11 }

  it('Noche de lunes a viernes y Tarde los sábados y domingos (aunque Tarde tenga más libres)', () => {
    expect(defaultBlock(THU, null, allFree)).toBe('noche')
    expect(defaultBlock(SAT, null, allFree)).toBe('tarde')
    expect(defaultBlock('2026-11-15', null, allFree)).toBe('tarde')
    // Sin ocupación (cargando o error) también.
    expect(defaultBlock(THU, null, null)).toBe('noche')
    expect(defaultBlock(SAT, null, null)).toBe('tarde')
    // Un día ilegible se trata como de lunes a viernes.
    expect(defaultBlock('x', null, null)).toBe('noche')
  })

  it('si ese bloque no tiene libres, el siguiente en el orden que sí tenga; si ninguno, el preferido', () => {
    expect(defaultBlock(THU, null, { manana: 3, tarde: 0, noche: 0 })).toBe('manana')
    expect(defaultBlock(THU, null, { manana: 3, tarde: 2, noche: 0 })).toBe('tarde')
    expect(defaultBlock(SAT, null, { manana: 3, tarde: 0, noche: 1 })).toBe('noche')
    expect(defaultBlock(SAT, null, { manana: 0, tarde: 0, noche: 0 })).toBe('tarde')
  })

  it('con una hora elegida, el bloque de esa hora', () => {
    expect(defaultBlock(SAT, 'manana', allFree)).toBe('manana')
    expect(defaultBlock(THU, 'tarde', { manana: 0, tarde: 0, noche: 5 })).toBe('tarde')
  })
})

describe('cuando · libres, alternativas y resumen', () => {
  const slots = buildDaySlots(THU)

  it('cuenta libres por bloque: 8 · 12 · 11 con la cancha vacía; los tomados y los pasados no cuentan', () => {
    expect(freeByGroup(slots, 90, [], NOW)).toEqual({ manana: 8, tarde: 12, noche: 11 })
    // 19:00–20:30 con 90 min deja fuera de 18:00 a 20:00 (5 inicios de la noche); 17:30 termina justo a las 19:00.
    expect(freeByGroup(slots, 90, [block('19:00', '20:30')], NOW)).toEqual({ manana: 8, tarde: 12, noche: 6 })
    // A las 12:00 del jueves la mañana ya pasó y 12:00 también.
    expect(freeByGroup(slots, 60, [], new Date('2026-11-12T15:00:00.000Z'))).toEqual({ manana: 0, tarde: 11, noche: 11 })
  })

  it('"Ver Tarde (n)": el otro bloque con más libres; ninguno si están todos llenos', () => {
    expect(alternativeBlock('noche', { manana: 2, tarde: 5, noche: 0 })).toBe('tarde')
    expect(alternativeBlock('tarde', { manana: 2, tarde: 0, noche: 2 })).toBe('manana')
    expect(alternativeBlock('noche', { manana: 0, tarde: 0, noche: 0 })).toBeNull()
  })

  it('"Probar 1 h": la duración más corta que libera algo, o null', () => {
    // Confirmados 08:00–15:00 y 16:00–00:30: con 90 o 120 min no cabe nada; con 60, las 15:00.
    const tight = [block('08:00', '15:00'), block('16:00', '24:30')]
    expect(freeByGroup(slots, 90, tight, NOW)).toEqual({ manana: 0, tarde: 0, noche: 0 })
    expect(shorterDurationWithFree(slots, 90, tight, NOW)).toBe(60)
    expect(shorterDurationWithFree(slots, 120, tight, NOW)).toBe(60)
    expect(shorterDurationWithFree(slots, 60, tight, NOW)).toBeNull()
    expect(shorterDurationWithFree(slots, 120, [block('08:00', '24:30')], NOW)).toBeNull()
  })

  it('resumen: "jueves 12 · 21:00 a 22:30" y, si cruza la medianoche, "termina el vie 13 (día siguiente)" y "(+1)"', () => {
    const at = (label: string) => slots.find((slot) => slot.label === label)?.start ?? new Date(NaN)
    expect(pickText(THU, at('21:00'), 90)).toEqual({
      main: 'jueves 12 · 21:00 a 22:30',
      nextDay: null,
      short: 'jue 12 · 21:00–22:30',
    })
    expect(pickText(THU, at('23:00'), 120)).toEqual({
      main: 'jueves 12 · 23:00 a 01:00',
      nextDay: 'termina el vie 13 (día siguiente)',
      short: 'jue 12 · 23:00–01:00 (+1)',
    })
    // 23:00 + 60 termina justo a las 00:00: ya es el día siguiente.
    expect(pickText(THU, at('23:00'), 60).nextDay).toBe('termina el vie 13 (día siguiente)')
  })
})
