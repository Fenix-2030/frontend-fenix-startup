import type { AvailabilitySlot, TeamAvailability } from '../../services/availability'
import type { HeadToHead, MatchSummary } from '../../services/matches'
import type { VenuePrice } from '../../services/venues'
import { matchCost } from '../canchas/precio'
import { balanceText, bestSlotOf, countAt, weekdayOf } from '../panel/panel'
import { DAYS, SLOTS } from '../disponibilidad/disponibilidad'

/**
 * Épica SCRUM-213 · "Lanzar desafío" con datos de gestión (SCRUM-235 rival con ficha, SCRUM-236
 * fecha y cancha). Sin React. Regla de la épica: cada función devuelve `null` cuando la app no
 * tiene el dato, y ese paso se pinta como la vista normal (SCRUM-212), sin cifra inventada.
 */

/** Lo que el flujo sabe del equipo que desafía. */
export interface Crew {
  availability: TeamAvailability
  /** Jugadores por lado del formato del equipo; `null` sin formato. */
  needed: number | null
}

/** Disponibilidad utilizable: alguien del equipo marcó sus días. Si nadie lo hizo, no hay dato. */
export function toCrew(availability: TeamAvailability | null, needed: number | null): Crew | null {
  return availability !== null && availability.membersAnswered > 0 ? { availability, needed } : null
}

/**
 * Franja de disponibilidad (contrato §3: mañana 08–13, tarde 13–19, noche 19–23) de una hora de
 * inicio, en minutos desde la medianoche en Chile.
 */
export function availabilitySlotOf(minutes: number): AvailabilitySlot {
  if (minutes < 13 * 60) return 'manana'
  return minutes < 19 * 60 ? 'tarde' : 'noche'
}

export interface DayCrew {
  /** Cuántos pueden en la franja con más gente de ese día de la semana. */
  count: number
  slot: AvailabilitySlot | null
}

/** Disponibles de una fecha ("YYYY-MM-DD"): los de su día de la semana, en su mejor franja. */
export function dayCrew(crew: Crew, dayKey: string): DayCrew | null {
  const day = weekdayOf(dayKey)
  return day === null ? null : bestSlotOf(crew.availability, day)
}

/** Disponibles de una fecha a una hora de inicio (minutos desde la medianoche). */
export function crewAt(crew: Crew, dayKey: string, minutes: number): number | null {
  const day = weekdayOf(dayKey)
  return day === null ? null : countAt(crew.availability, day, availabilitySlotOf(minutes))
}

/** Si alcanza para el formato: "sobra" | "justo" | "falta"; `null` sin formato. */
export type CrewFit = 'sobra' | 'justo' | 'falta'

export function crewFit(count: number, needed: number | null): CrewFit | null {
  if (needed === null) return null
  return count > needed ? 'sobra' : count === needed ? 'justo' : 'falta'
}

/** "Te sobran 2." · "Llegas justo." · "Te faltan 2." (`null` sin formato). */
export function fitSentence(count: number, needed: number | null): string | null {
  if (needed === null) return null
  if (count === needed) return 'Llegas justo.'
  const text = balanceText(count, needed)
  return count > needed ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : `Te ${text}.`
}

/** "sábado" (en minúscula) de una fecha "YYYY-MM-DD". */
export function weekdayName(dayKey: string): string | null {
  const day = weekdayOf(dayKey)
  return DAYS.find((item) => item.day === day)?.name.toLowerCase() ?? null
}

const SLOT_PHRASES: Record<AvailabilitySlot, string> = {
  manana: 'en la mañana',
  tarde: 'en la tarde',
  noche: 'en la noche',
}

/** "8–13" de una franja, para aclarar a qué horas corresponde el conteo. */
export function slotHours(slot: AvailabilitySlot): string {
  return SLOTS.find((item) => item.slot === slot)?.hours ?? ''
}

/** "9" → "pueden 9", "1" → "puede 1". */
function canText(count: number): string {
  return count === 1 ? 'puede 1' : `pueden ${count}`
}

/**
 * Frase del día elegido, sin hora: "Los sábados pueden 9 en la noche. Te sobran 2." La
 * disponibilidad es semanal (lo que cada uno marcó para ese día de la semana), y la frase lo dice.
 */
export function dayLine(crew: Crew, dayKey: string): string | null {
  const name = weekdayName(dayKey)
  const best = dayCrew(crew, dayKey)
  if (name === null || best === null) return null
  const plural = /s$/.test(name) ? name : `${name}s`
  if (best.count === 0 || best.slot === null) return `Los ${plural} nadie marcó que puede.`
  const fit = fitSentence(best.count, crew.needed)
  return `Los ${plural} ${canText(best.count)} ${SLOT_PHRASES[best.slot]}.${fit ? ` ${fit}` : ''}`
}

/** Frase de la hora elegida: "A las 20:00 pueden 9. Te sobran 2." */
export function startLine(crew: Crew, dayKey: string, minutes: number, label: string): string | null {
  const count = crewAt(crew, dayKey, minutes)
  if (count === null) return null
  if (count === 0) return `A las ${label} nadie marcó que puede.`
  const fit = fitSentence(count, crew.needed)
  return `A las ${label} ${canText(count)}.${fit ? ` ${fit}` : ''}`
}

/** Nombre accesible del chip de un día: "…, 9 disponibles, te sobran 2". */
export function dayCrewAria(count: number, needed: number | null): string {
  const base = count === 1 ? '1 disponible' : `${count} disponibles`
  return needed === null ? base : `${base}, ${balanceText(count, needed)}`
}

/** "Los Pumas · 9 disponibles el sábado": contexto bajo el título de los pasos. */
export function crewContext(teamName: string, crew: Crew, dayKey: string): string | null {
  const name = weekdayName(dayKey)
  const best = dayCrew(crew, dayKey)
  if (name === null || best === null) return null
  return `${teamName} · ${best.count === 1 ? '1 disponible' : `${best.count} disponibles`} el ${name}`
}

/** La cuota se cobra en billetes: se redondea hacia arriba a $100 para que alcance a cubrir el total. */
export const SHARE_STEP = 100

export interface VenueCost {
  /** Costo de la cancha por la duración del partido. */
  total: number
  /** Cuota de cada uno entre los disponibles; `null` sin disponibilidad (o si nadie puede). */
  perPlayer: number | null
  /** Entre cuántos se reparte. */
  players: number | null
}

/**
 * Costo de la cancha: `perHour` × duración y, con disponibles, la cuota de cada uno redondeada
 * hacia arriba a $100. `null` si la cancha no tiene precio. Se reparte solo entre los de mi equipo:
 * dividir la cancha con el rival no está acordado en la app (fuera de alcance de SCRUM-236).
 */
export function venueCost(price: VenuePrice | null, minutes: number, players: number | null): VenueCost | null {
  if (price === null) return null
  const total = matchCost(price.perHour, minutes)
  if (players === null || players <= 0) return { total, perPlayer: null, players: null }
  return { total, perPlayer: Math.ceil(total / players / SHARE_STEP) * SHARE_STEP, players }
}

/** "1-1-0": ganados, empatados y perdidos de mi equipo (A) contra el rival; `null` sin partidos jugados. */
export function headToHeadRecord(data: HeadToHead | null): string | null {
  if (data === null || data.played <= 0) return null
  return `${data.teamAWins}-${data.draws}-${data.teamBWins}`
}

/** El desafío sin responder que ese rival me mandó (yo soy el lado rival), o `null`. */
export function pendingFrom(received: readonly MatchSummary[], rivalId: string): MatchSummary | null {
  return (
    received.find(
      (match) =>
        match.status === 'propuesto' && match.teams.some((team) => team.side === 'proponente' && team.id === rivalId),
    ) ?? null
  )
}
