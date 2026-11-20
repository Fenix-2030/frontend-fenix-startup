/**
 * Fechas de partidos (SCRUM-32): formato es-CL. El wire usa ISO 8601 UTC y todo se
 * muestra en la hora de Chile (SCRUM-127), igual que el selector de SCRUM-63: no
 * depende de la zona del navegador.
 */

import { SANTIAGO_TIME_ZONE, santiagoDayKey } from './matchSlots'

const LOCALE = 'es-CL'

/** Duración sugerida al entrar al paso de horario. */
export const MATCH_DEFAULT_DURATION_MINUTES = 90

/** Horizonte máximo del inicio (SCRUM-93 en el BE: `startAt <= now + 365 d`, inclusivo). */
export const MATCH_MAX_START_DAYS = 365
export const START_PAST_ERROR = 'El inicio debe ser en el futuro'
export const START_HORIZON_ERROR = 'El partido debe ser dentro del próximo año'
/** Mensaje del BE (SCRUM-93) para el tope de 1 año; se mapea a `START_HORIZON_ERROR`. */
export const BACKEND_START_HORIZON_MESSAGE = 'startAt no puede superar 1 año desde hoy'
/**
 * Mensaje exacto del BE (SCRUM-166, `START_AT_WINDOW_ERROR`) cuando el inicio cae fuera de 08:00–23:00
 * en Chile. El cliente no ofrece esos inicios; si llega (reloj o zona desfasados) se muestra tal cual.
 */
export const BACKEND_START_WINDOW_MESSAGE = 'El partido debe empezar entre las 08:00 y las 23:00 (hora de Chile)'
export const END_BEFORE_START_ERROR = 'El fin debe ser posterior al inicio'

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: SANTIAGO_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: SANTIAGO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const longDayFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: SANTIAGO_TIME_ZONE,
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

/** "18:00" (24 h, hora de Chile). */
export function formatTime(date: Date): string {
  return timeFormat.format(date)
}

function sameSantiagoDay(a: Date, b: Date): boolean {
  return santiagoDayKey(a) === santiagoDayKey(b)
}

/**
 * Rango compacto (hora de Chile) para cards: "sáb 25 oct · 18:00–19:30". Si termina otro
 * día: "sáb 25 oct · 23:00 – dom 26 oct · 01:00". '—' si alguna fecha es inválida.
 */
export function formatMatchRange(startIso: string, endIso: string): string {
  const start = parse(startIso)
  const end = parse(endIso)
  if (start === null || end === null) {
    return '—'
  }
  if (sameSantiagoDay(start, end)) {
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
  if (sameSantiagoDay(start, end)) {
    return `${formatTime(start)}–${formatTime(end)}`
  }
  return `${formatTime(start)} – ${formatShortDay(end)} · ${formatTime(end)}`
}

/** "domingo, 25 de octubre de 2026" (detalle). */
export function formatLongDay(iso: string): string {
  const date = parse(iso)
  return date === null ? '—' : longDayFormat.format(date)
}
