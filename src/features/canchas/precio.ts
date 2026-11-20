/**
 * SCRUM-223 · Precio de la cancha (CONTRATO de gestión deportiva §2, SPEC "Precio de la cancha").
 * Funciones puras: leer lo que llega del backend, leer lo que escribe el dueño, calcular lo que
 * verá el capitán y armar el cuerpo del PATCH. Los montos son pesos chilenos, siempre enteros.
 */
import { playersOnPitch, toFootballFormat } from '../../constants/formats'
import type { FootballFormat } from '../../constants/formats'
import type { VenuePrice, VenuePricePayload } from '../../services/venues'

/** Límites del contrato: `perHour` entero de 1 a 1.000.000; `note` de 1 a 80 caracteres tras trim. */
export const PRICE_MIN = 1
export const PRICE_MAX = 1_000_000
export const PRICE_NOTE_MAX = 80

/** El partido de ejemplo de la vista previa dura 90 minutos (precio por hora × 1,5). */
export const PREVIEW_MINUTES = 90

export const PRICE_INVALID_ERROR = 'Escribe el precio en pesos, solo con números. Por ejemplo: 25000.'
export const PRICE_RANGE_ERROR = 'El precio por hora va de $1 a $1.000.000.'
export const PRICE_NOTE_ERROR = `El detalle puede tener hasta ${PRICE_NOTE_MAX} caracteres.`

/** "$25.000": punto de miles y sin decimales, igual en todos los navegadores (sin Intl). */
export function formatCLP(amount: number): string {
  const digits = String(Math.round(Math.abs(amount))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${amount < 0 ? '-' : ''}$${digits}`
}

/**
 * Lo que llega del backend → precio válido o `null`. Un backend anterior a SCRUM-216 no envía
 * `price`; uno nuevo lo envía en `null` si la cancha no tiene. Cualquier otra forma que no se
 * entienda (sin `perHour` entero y positivo) también es "sin precio": el detalle no debe romperse.
 */
export function toVenuePrice(value: unknown): VenuePrice | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as { perHour?: unknown; format?: unknown; note?: unknown }
  if (typeof raw.perHour !== 'number' || !Number.isInteger(raw.perHour) || raw.perHour < PRICE_MIN) return null
  const note = typeof raw.note === 'string' ? raw.note.trim() : ''
  return { perHour: raw.perHour, format: toFootballFormat(raw.format), note: note === '' ? null : note }
}

export type PriceInput =
  /** Campo vacío: quitar el precio. */
  | { kind: 'empty' }
  | { kind: 'valid'; perHour: number }
  | { kind: 'invalid'; message: string }

/**
 * Lee el campo "Precio por hora". Acepta lo que la gente escribe de verdad: `25000`, `25.000`,
 * `$25.000` o `$ 25 000`. No acepta decimales ni letras (los pesos no llevan centavos).
 */
export function parsePriceInput(raw: string): PriceInput {
  const text = raw.trim()
  if (text === '') return { kind: 'empty' }
  const compact = text.replace(/^\$/, '').replace(/\s/g, '')
  // Solo dígitos, o dígitos con el punto de miles bien puesto ("25.000"; "25.5" no es un precio).
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(compact)) return { kind: 'invalid', message: PRICE_INVALID_ERROR }
  const perHour = Number(compact.replace(/\./g, ''))
  if (perHour < PRICE_MIN || perHour > PRICE_MAX) return { kind: 'invalid', message: PRICE_RANGE_ERROR }
  return { kind: 'valid', perHour }
}

/** Costo de un partido de `minutes` minutos. Medio peso se redondea hacia arriba. */
export function matchCost(perHour: number, minutes: number = PREVIEW_MINUTES): number {
  return Math.ceil((perHour * minutes) / 60)
}

/** Cuota por jugador: se redondea hacia arriba para que entre todos alcance a cubrir el total. */
export function sharePerPlayer(total: number, players: number): number {
  return Math.ceil(total / players)
}

export interface PricePreview {
  /** Costo del partido de 90 minutos. */
  total: number
  /** Jugadores entre los que se reparte (10, 14 o 22); `null` sin formato. */
  players: number | null
  /** Cuota de cada jugador; `null` sin formato. */
  perPlayer: number | null
}

/** Lo que verá el capitán: total de 90 min y, con formato, la cuota entre 2 × jugadores por lado. */
export function pricePreview(perHour: number, format: FootballFormat | null): PricePreview {
  const total = matchCost(perHour)
  if (format === null) return { total, players: null, perPlayer: null }
  const players = playersOnPitch(format)
  return { total, players, perPlayer: sharePerPlayer(total, players) }
}

/**
 * Cuerpo de `price` para el PATCH. Campo vacío → `null` (quitar). `format` y `note` solo viajan
 * si tienen valor: el contrato los define como opcionales, no como anulables.
 */
export function pricePayload(perHour: number | null, format: FootballFormat | null, note: string): VenuePricePayload {
  if (perHour === null) return null
  const payload: NonNullable<VenuePricePayload> = { perHour }
  if (format !== null) payload.format = format
  const trimmed = note.trim()
  if (trimmed !== '') payload.note = trimmed
  return payload
}

/** true si lo que se va a guardar es lo mismo que ya tiene la cancha (no hace falta el PATCH). */
export function samePrice(current: VenuePrice | null, next: VenuePricePayload): boolean {
  if (current === null || next === null) return current === null && next === null
  return (
    current.perHour === next.perHour &&
    current.format === (next.format ?? null) &&
    (current.note ?? '') === (next.note ?? '')
  )
}
