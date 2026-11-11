/**
 * Horarios en bloques (SCRUM-63, contrato de SCRUM-24): inicios cada 30 min en la
 * hora de Chile, duración de 60/90/120 min y cálculo de inicios deshabilitados
 * contra la ocupación de la cancha. Todo explícito en America/Santiago (no depende
 * de la zona del navegador); al servidor va ISO UTC.
 *
 * Funciones puras y sin React: SCRUM-80 (El Desafío) las reutiliza al re-vestir el paso.
 */

import type { OccupancyBlock } from '../constants/occupancy'

// Se re-exportan para no cambiar los imports de quienes ya los toman de aquí.
export { OCCUPANCY_DAYS } from '../constants/occupancy'
export type { OccupancyBlock } from '../constants/occupancy'

export const SANTIAGO_TIME_ZONE = 'America/Santiago'
const LOCALE = 'es-CL'

export const MATCH_DURATIONS = [60, 90, 120] as const
export type MatchDuration = (typeof MATCH_DURATIONS)[number]

export const MATCH_DURATION_LABELS: Record<MatchDuration, string> = {
  60: '1 h',
  90: '1 h 30',
  120: '2 h',
}

/** Paso entre inicios (el BE exige :00 o :30). */
export const SLOT_STEP_MINUTES = 30
/** Horizonte del día elegible (SCRUM-93: `from` y `startAt` ≤ hoy + 365 d). */
export const MAX_DAY_OFFSET = 365

export const SLOT_BUSY_ERROR = 'Elige otro horario: ese se cruza con un partido confirmado'
export const SLOT_PAST_LABEL = 'Ya pasó'

const MINUTE_MS = 60_000

/**
 * Ventana de inicio (SCRUM-163, DECISIÓN del dueño, comentario 10620): de 08:00 a 23:00
 * **inclusive** en Chile, para cualquier duración; el partido puede terminar después de la
 * medianoche. El backend la valida (SCRUM-166, `START_AT_WINDOW_ERROR`).
 */
export const FIRST_START_MINUTES = 8 * 60
export const LAST_START_MINUTES = 23 * 60

export type SlotGroupId = 'manana' | 'tarde' | 'noche'

/** Bloques del día (SCRUM-165: sin Madrugada). `to` es exclusivo; Noche incluye las 23:00. */
export const SLOT_GROUPS: readonly { id: SlotGroupId; label: string; from: number; to: number }[] = [
  { id: 'manana', label: 'Mañana', from: FIRST_START_MINUTES, to: 12 * 60 },
  { id: 'tarde', label: 'Tarde', from: 12 * 60, to: 18 * 60 },
  { id: 'noche', label: 'Noche', from: 18 * 60, to: LAST_START_MINUTES + 1 },
]

export interface DaySlot {
  /** "19:30" en hora de Chile. */
  label: string
  /** Minutos desde la medianoche (reloj de pared en Chile). */
  minutes: number
  /** Instante real del inicio. */
  start: Date
  group: SlotGroupId
}

export type SlotAvailability =
  | { disabled: false }
  | { disabled: true; reason: 'past' }
  | { disabled: true; reason: 'busy'; block: OccupancyBlock }

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: SANTIAGO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: SANTIAGO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const shortDayFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: SANTIAGO_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

function wallClock(date: Date): WallClock {
  const values: Record<string, number> = {}
  for (const part of partsFormat.formatToParts(date)) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }
  return { year: values.year, month: values.month, day: values.day, hour: values.hour % 24, minute: values.minute }
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Offset de Chile en ese instante, en minutos (−180 o −240). */
function offsetMinutes(epochMs: number): number {
  const wall = wallClock(new Date(epochMs))
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute)
  return Math.round((asUtc - Math.floor(epochMs / MINUTE_MS) * MINUTE_MS) / MINUTE_MS)
}

function parseDayKey(dayKey: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey)
  if (!match) {
    return null
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
}

/** Fecha calendario en Chile ("2026-11-07") de un instante. */
export function santiagoDayKey(date: Date): string {
  const wall = wallClock(date)
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`
}

/** Suma días de calendario a una fecha "YYYY-MM-DD" (aritmética pura, sin zona). */
export function addDaysToKey(dayKey: string, days: number): string {
  const parsed = parseDayKey(dayKey)
  if (parsed === null) {
    return ''
  }
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** `min` y `max` del input de día: hoy en Chile y hoy + 365 d. */
export function dayBounds(now: Date = new Date()): { min: string; max: string } {
  const min = santiagoDayKey(now)
  return { min, max: addDaysToKey(min, MAX_DAY_OFFSET) }
}

/**
 * Hora de pared en Chile → instante real. `null` si esa hora no existe (salto del
 * cambio de horario de septiembre). Si existe dos veces (abril), la primera.
 */
export function santiagoWallTimeToDate(dayKey: string, minutesOfDay: number): Date | null {
  const parsed = parseDayKey(dayKey)
  if (parsed === null) {
    return null
  }
  const asUtc = Date.UTC(parsed.year, parsed.month - 1, parsed.day) + minutesOfDay * MINUTE_MS
  // `asUtc` codifica la hora de pared como si fuera UTC; los offsets posibles son los
  // vigentes 12 h antes y 12 h después (cubre el cambio de horario de esa noche).
  const offsets = new Set([offsetMinutes(asUtc - 12 * 60 * MINUTE_MS), offsetMinutes(asUtc + 12 * 60 * MINUTE_MS)])
  const want = {
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
    hour: Math.floor(minutesOfDay / 60),
    minute: minutesOfDay % 60,
  }
  const matches: number[] = []
  for (const offset of offsets) {
    const candidate = asUtc - offset * MINUTE_MS
    const wall = wallClock(new Date(candidate))
    if (
      wall.year === want.year &&
      wall.month === want.month &&
      wall.day === want.day &&
      wall.hour === want.hour &&
      wall.minute === want.minute
    ) {
      matches.push(candidate)
    }
  }
  return matches.length === 0 ? null : new Date(Math.min(...matches))
}

/** Bloque (Mañana, Tarde o Noche) de un inicio; `null` fuera de la ventana de 08:00 a 23:00. */
export function slotGroup(minutesOfDay: number): SlotGroupId | null {
  return SLOT_GROUPS.find((item) => minutesOfDay >= item.from && minutesOfDay < item.to)?.id ?? null
}

/**
 * Inicios del día en Chile, de 08:00 a 23:00 inclusive cada 30 min (31 inicios). Si una hora
 * existe dos veces (fin del horario de verano) se ofrece una sola vez, en su primer instante.
 */
export function buildDaySlots(dayKey: string): DaySlot[] {
  const slots: DaySlot[] = []
  for (let minutes = FIRST_START_MINUTES; minutes <= LAST_START_MINUTES; minutes += SLOT_STEP_MINUTES) {
    const start = santiagoWallTimeToDate(dayKey, minutes)
    const group = slotGroup(minutes)
    if (start !== null && group !== null) {
      slots.push({ label: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`, minutes, start, group })
    }
  }
  return slots
}

/** Inicio real del día en Chile (00:00, o la primera hora existente si hubo salto). */
export function santiagoDayStart(dayKey: string): Date | null {
  for (let minutes = 0; minutes <= 2 * 60; minutes += SLOT_STEP_MINUTES) {
    const start = santiagoWallTimeToDate(dayKey, minutes)
    if (start !== null) {
      return start
    }
  }
  return null
}

function blockRange(block: OccupancyBlock): { start: number; end: number } | null {
  const start = Date.parse(block.startAt)
  const end = Date.parse(block.endAt)
  return Number.isNaN(start) || Number.isNaN(end) ? null : { start, end }
}

/**
 * Disponibilidad de un inicio: deshabilitado si `s ≤ ahora` o si
 * `s < bloque.endAt && s + duración > bloque.startAt` para algún bloque.
 */
export function slotAvailability(
  start: Date,
  durationMinutes: number,
  blocks: readonly OccupancyBlock[],
  now: Date = new Date(),
): SlotAvailability {
  const startMs = start.getTime()
  if (startMs <= now.getTime()) {
    return { disabled: true, reason: 'past' }
  }
  const endMs = startMs + durationMinutes * MINUTE_MS
  for (const block of blocks) {
    const range = blockRange(block)
    if (range !== null && startMs < range.end && endMs > range.start) {
      return { disabled: true, reason: 'busy', block }
    }
  }
  return { disabled: false }
}

/** "19:00" en hora de Chile. */
export function formatSantiagoTime(date: Date): string {
  return timeFormat.format(date)
}

/** "Ocupado 19:00–20:30" (hora de Chile). */
export function occupiedLabel(block: OccupancyBlock): string {
  return `Ocupado ${formatSantiagoTime(new Date(block.startAt))}–${formatSantiagoTime(new Date(block.endAt))}`
}

export const NEXT_DAY_SUFFIX = '(día siguiente)'

/**
 * Descripción de un inicio deshabilitado ("Ocupado 19:00–20:30" o "Ya pasó"). Con
 * `dayKey` (el día elegido), un bloque que empieza el día siguiente lo dice:
 * "Ocupado 00:00–01:00 (día siguiente)".
 */
export function availabilityLabel(availability: SlotAvailability, dayKey?: string): string | null {
  if (!availability.disabled) {
    return null
  }
  if (availability.reason === 'past') {
    return SLOT_PAST_LABEL
  }
  const label = occupiedLabel(availability.block)
  const nextDay = dayKey !== undefined && santiagoDayKey(new Date(availability.block.startAt)) > dayKey
  return nextDay ? `${label} ${NEXT_DAY_SUFFIX}` : label
}

/** Bloques que tocan el día elegido (en Chile), para la lista sobre la grilla. */
export function blocksForDay(blocks: readonly OccupancyBlock[], dayKey: string): OccupancyBlock[] {
  const dayStart = santiagoDayStart(dayKey)
  const nextStart = santiagoDayStart(addDaysToKey(dayKey, 1))
  if (dayStart === null || nextStart === null) {
    return []
  }
  return blocks.filter((block) => {
    const range = blockRange(block)
    return range !== null && range.start < nextStart.getTime() && range.end > dayStart.getTime()
  })
}

/** Fin del partido: inicio + duración (minutos reales, también en el cambio de horario). */
export function slotEnd(start: Date, durationMinutes: number): Date {
  return new Date(start.getTime() + durationMinutes * MINUTE_MS)
}

/** "sáb 15 mar" en Chile, sin puntos de abreviatura. */
export function formatSantiagoShortDay(date: Date): string {
  return shortDayFormat
    .formatToParts(date)
    .filter((part) => part.type !== 'literal')
    .map((part) => part.value.replace(/\.$/, ''))
    .join(' ')
}

/** Rango para el resumen: "sáb 15 mar · 18:00–19:30" (o con el día de fin si cruza la medianoche). */
export function formatSantiagoRange(start: Date, end: Date): string {
  const startText = `${formatSantiagoShortDay(start)} · ${formatSantiagoTime(start)}`
  if (santiagoDayKey(start) === santiagoDayKey(end)) {
    return `${startText}–${formatSantiagoTime(end)}`
  }
  return `${startText} – ${formatSantiagoShortDay(end)} · ${formatSantiagoTime(end)}`
}
