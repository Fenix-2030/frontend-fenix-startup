/**
 * Fechas de partidos (SCRUM-32): formato local es-CL y validación del horario
 * en el cliente. El wire usa ISO 8601 UTC; los inputs `datetime-local` usan
 * hora local sin zona ("2026-10-25T18:00").
 */

const LOCALE = 'es-CL'

/** Duración permitida en el cliente (el BE solo exige fin > inicio). */
export const MATCH_MIN_DURATION_MINUTES = 15
export const MATCH_MAX_DURATION_MINUTES = 6 * 60
/** Duración sugerida al elegir el inicio con el fin vacío. */
export const MATCH_DEFAULT_DURATION_MINUTES = 90

export const START_REQUIRED_ERROR = 'Elige la fecha y hora de inicio'
/** Horizonte máximo del inicio (SCRUM-93 en el BE: `startAt <= now + 365 d`, inclusivo). */
export const MATCH_MAX_START_DAYS = 365
const MATCH_MAX_START_MS = MATCH_MAX_START_DAYS * 24 * 60 * 60 * 1000
export const START_PAST_ERROR = 'El inicio debe ser en el futuro'
export const START_HORIZON_ERROR = 'El partido debe ser dentro del próximo año'
/** Mensaje del BE (SCRUM-93) para el tope de 1 año; se mapea a `START_HORIZON_ERROR`. */
export const BACKEND_START_HORIZON_MESSAGE = 'startAt no puede superar 1 año desde hoy'
export const END_REQUIRED_ERROR = 'Elige la fecha y hora de fin'
export const END_BEFORE_START_ERROR = 'El fin debe ser posterior al inicio'
export const DURATION_ERROR = 'La duración debe ser entre 15 minutos y 6 horas'

const dayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const longDayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

function parse(iso: string): Date | null {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "sáb 25 oct" (sin comas ni puntos de abreviatura). */
export function formatShortDay(date: Date): string {
  return dayFormat
    .formatToParts(date)
    .filter((part) => part.type !== 'literal')
    .map((part) => part.value.replace(/\.$/, ''))
    .join(' ')
}

/** "18:00" (24 h, hora local). */
export function formatTime(date: Date): string {
  return timeFormat.format(date)
}

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/**
 * Rango local compacto para cards: "sáb 25 oct · 18:00–19:30". Si termina otro
 * día: "sáb 25 oct · 23:00 – dom 26 oct · 01:00". '—' si alguna fecha es inválida.
 */
export function formatMatchRange(startIso: string, endIso: string): string {
  const start = parse(startIso)
  const end = parse(endIso)
  if (start === null || end === null) {
    return '—'
  }
  if (sameLocalDay(start, end)) {
    return `${formatShortDay(start)} · ${formatTime(start)}–${formatTime(end)}`
  }
  return `${formatShortDay(start)} · ${formatTime(start)} – ${formatShortDay(end)} · ${formatTime(end)}`
}

/** Solo horas para el detalle: "18:00–19:30" (o "23:00 – dom 26 oct · 01:00" si termina otro día). */
export function formatTimeRange(startIso: string, endIso: string): string {
  const start = parse(startIso)
  const end = parse(endIso)
  if (start === null || end === null) {
    return '—'
  }
  if (sameLocalDay(start, end)) {
    return `${formatTime(start)}–${formatTime(end)}`
  }
  return `${formatTime(start)} – ${formatShortDay(end)} · ${formatTime(end)}`
}

/** "domingo, 25 de octubre de 2026" (detalle). */
export function formatLongDay(iso: string): string {
  const date = parse(iso)
  return date === null ? '—' : longDayFormat.format(date)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Date → valor de `datetime-local` en hora local ("2026-10-25T18:00"). */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`
}

/** Valor de `datetime-local` → Date local (null si vacío/inválido). */
export function parseLocalInput(value: string): Date | null {
  if (value.trim() === '') {
    return null
  }
  return parse(value)
}

/** Valor de `datetime-local` → ISO UTC para el wire (`new Date(local).toISOString()`). */
export function localInputToIso(value: string): string {
  return new Date(value).toISOString()
}

/** Suma minutos a un valor `datetime-local` (para sugerir el fin). '' si el valor es inválido. */
export function addMinutesToLocalInput(value: string, minutes: number): string {
  const date = parseLocalInput(value)
  if (date === null) {
    return ''
  }
  return toLocalInputValue(new Date(date.getTime() + minutes * 60_000))
}

export interface ScheduleErrors {
  startAt?: string
  endAt?: string
}

/** Tope de `max` del input de inicio: hoy + 365 d (los segundos se truncan, queda bajo el límite del BE). */
export function maxStartLocalValue(now: Date = new Date()): string {
  return toLocalInputValue(new Date(now.getTime() + MATCH_MAX_START_MS))
}

/**
 * Validación del horario: inicio requerido y futuro, fin requerido y posterior,
 * duración de 15 min a 6 h. `now` inyectable para tests deterministas.
 */
export function validateSchedule(startValue: string, endValue: string, now: Date = new Date()): ScheduleErrors {
  const errors: ScheduleErrors = {}
  const start = parseLocalInput(startValue)
  const end = parseLocalInput(endValue)
  if (start === null) {
    errors.startAt = START_REQUIRED_ERROR
  } else if (start.getTime() <= now.getTime()) {
    errors.startAt = START_PAST_ERROR
  } else if (start.getTime() > now.getTime() + MATCH_MAX_START_MS) {
    errors.startAt = START_HORIZON_ERROR
  }
  if (end === null) {
    errors.endAt = END_REQUIRED_ERROR
  } else if (start !== null) {
    const minutes = (end.getTime() - start.getTime()) / 60_000
    if (minutes <= 0) {
      errors.endAt = END_BEFORE_START_ERROR
    } else if (minutes < MATCH_MIN_DURATION_MINUTES || minutes > MATCH_MAX_DURATION_MINUTES) {
      errors.endAt = DURATION_ERROR
    }
  }
  return errors
}
