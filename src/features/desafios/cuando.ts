/**
 * SCRUM-165 · "¿Cuándo se juega?" (brief SCRUM-164, Pizarra): reglas puras de la vista del paso de
 * horario. Tira de 14 días, bloque abierto por defecto (DECISIÓN del dueño, SCRUM-164 comentario
 * 10625), contadores de libres y textos del resumen. Sin React.
 *
 * Los días son fechas de calendario de Chile ("YYYY-MM-DD"): el día de la semana y el mes salen de
 * aritmética pura, así que no dependen de la zona del navegador.
 */
import {
  MATCH_DURATIONS,
  NEXT_DAY_SUFFIX,
  SLOT_GROUPS,
  addDaysToKey,
  formatSantiagoTime,
  santiagoDayKey,
  slotAvailability,
  slotEnd,
} from '../../utils/matchSlots'
import type { DaySlot, OccupancyBlock, SlotGroupId } from '../../utils/matchSlots'

const WEEKDAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const
const WEEKDAYS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

/** Espera antes de pedir la ocupación al cambiar de día (recorrer la tira con flechas no dispara 14 peticiones). */
export const DAY_DEBOUNCE_MS = 250

/** Orden de los bloques por defecto: Noche de lunes a viernes, Tarde los sábados y domingos. */
const WEEKDAY_ORDER: readonly SlotGroupId[] = ['noche', 'tarde', 'manana']
const WEEKEND_ORDER: readonly SlotGroupId[] = ['tarde', 'noche', 'manana']

export const PICK_EMPTY_TEXT = 'Elige la hora de inicio'

interface CalendarDay {
  weekday: number
  day: number
  month: number
}

function calendar(dayKey: string): CalendarDay | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey)
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return { weekday: date.getUTCDay(), day: date.getUTCDate(), month: date.getUTCMonth() }
}

/** "vie 13" */
export function shortDayLabel(dayKey: string): string {
  const day = calendar(dayKey)
  return day ? `${WEEKDAYS_SHORT[day.weekday]} ${day.day}` : ''
}

/** "jueves 12" */
export function longDayLabel(dayKey: string): string {
  const day = calendar(dayKey)
  return day ? `${WEEKDAYS_LONG[day.weekday]} ${day.day}` : ''
}

export interface StripDay {
  key: string
  /** "jue" (o "hoy" si la sesión cruzó la medianoche y el día ya es hoy). */
  weekdayShort: string
  dayNumber: number
  /** 0 = enero. */
  month: number
  weekend: boolean
  /** "jueves 12 de noviembre" (o "hoy, jueves 12 de noviembre"). */
  ariaLabel: string
}

/** Los días de `min` a `max` (14 con `challengeDayBounds`). */
export function stripDays(min: string, max: string, now: Date): StripDay[] {
  const today = santiagoDayKey(now)
  const days: StripDay[] = []
  for (let key = min; key !== '' && key <= max && days.length < 31; key = addDaysToKey(key, 1)) {
    const day = calendar(key)
    if (day === null) break
    const isToday = key === today
    const long = `${WEEKDAYS_LONG[day.weekday]} ${day.day} de ${MONTHS[day.month]}`
    days.push({
      key,
      weekdayShort: isToday ? 'hoy' : WEEKDAYS_SHORT[day.weekday],
      dayNumber: day.day,
      month: day.month,
      weekend: day.weekday === 0 || day.weekday === 6,
      ariaLabel: isToday ? `hoy, ${long}` : long,
    })
  }
  return days
}

/** Mes (o meses) de la tira, a la derecha de la leyenda: "noviembre" o "noviembre – diciembre". */
export function stripMonths(days: readonly StripDay[]): string {
  return [...new Set(days.map((item) => MONTHS[item.month]))].join(' – ')
}

export type FreeByGroup = Record<SlotGroupId, number>

/** Inicios libres por bloque (ni tomados ni pasados). */
export function freeByGroup(
  slots: readonly DaySlot[],
  duration: number,
  blocks: readonly OccupancyBlock[],
  now: Date,
): FreeByGroup {
  const free: FreeByGroup = { manana: 0, tarde: 0, noche: 0 }
  for (const slot of slots) {
    if (!slotAvailability(slot.start, duration, blocks, now).disabled) {
      free[slot.group] += 1
    }
  }
  return free
}

/**
 * Bloque abierto por defecto (DECISIÓN del dueño): el de la hora elegida; si no hay, Noche de lunes a
 * viernes y Tarde el fin de semana; si ese no tiene libres, el siguiente en ese orden que sí tenga.
 * `free = null` (ocupación cargando o con error) → sin el paso de los libres.
 */
export function defaultBlock(dayKey: string, selectedGroup: SlotGroupId | null, free: FreeByGroup | null): SlotGroupId {
  if (selectedGroup !== null) return selectedGroup
  const weekday = calendar(dayKey)?.weekday ?? 1
  const order = weekday === 0 || weekday === 6 ? WEEKEND_ORDER : WEEKDAY_ORDER
  if (free === null) return order[0]
  return order.find((id) => free[id] > 0) ?? order[0]
}

/** Bloque con más libres distinto de `current` (para "Ver Tarde (5)"); `null` si no queda ninguno. */
export function alternativeBlock(current: SlotGroupId, free: FreeByGroup): SlotGroupId | null {
  let best: SlotGroupId | null = null
  for (const group of SLOT_GROUPS) {
    if (group.id !== current && free[group.id] > 0 && (best === null || free[group.id] > free[best])) {
      best = group.id
    }
  }
  return best
}

/** La duración más larga, menor que la elegida, que deja algún inicio libre (para "Probar 1 h"). */
export function shorterDurationWithFree(
  slots: readonly DaySlot[],
  duration: number,
  blocks: readonly OccupancyBlock[],
  now: Date,
): number | null {
  const shorter = MATCH_DURATIONS.filter((minutes) => minutes < duration).reverse()
  return (
    shorter.find((minutes) => slots.some((slot) => !slotAvailability(slot.start, minutes, blocks, now).disabled)) ??
    null
  )
}

export interface PickText {
  /** "jueves 12 · 21:00 a 22:30" */
  main: string
  /** "termina el vie 13 (día siguiente)" si cruza la medianoche. */
  nextDay: string | null
  /** Para el resumen compacto: "jue 12 · 21:00–22:30 (+1)". */
  short: string
}

/** Textos del resumen de la elección y del cartel compacto. */
export function pickText(dayKey: string, start: Date, duration: number): PickText {
  const end = slotEnd(start, duration)
  const endKey = santiagoDayKey(end)
  const crosses = endKey !== dayKey
  const startTime = formatSantiagoTime(start)
  const endTime = formatSantiagoTime(end)
  return {
    main: `${longDayLabel(dayKey)} · ${startTime} a ${endTime}`,
    nextDay: crosses ? `termina el ${shortDayLabel(endKey)} ${NEXT_DAY_SUFFIX}` : null,
    short: `${shortDayLabel(dayKey)} · ${startTime}–${endTime}${crosses ? ' (+1)' : ''}`,
  }
}
