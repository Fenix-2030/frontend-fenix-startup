/**
 * SCRUM-194 · Textos puros de la invitación por enlace (SPEC SCRUM-192, fila 1). Todo en hora de
 * Chile, sin depender de la zona del navegador.
 */
import { SPORT_LABELS } from '../../constants/teams'
import type { InviteNextMatch, InviteUnavailableReason } from '../../services/invites'
import { formatShortDay, formatTime } from '../../utils/matchSchedule'
import { addDaysToKey, santiagoDayKey } from '../../utils/matchSlots'
import { longDayLabel } from '../desafios/cuando'

const DAY_MS = 24 * 60 * 60_000

/** Cupos punteados que se dibujan como máximo (el número exacto va siempre en el texto). */
export const MAX_SLOT_DOTS = 12

/** "fenix.app/i/HB-7K2M": la URL sin protocolo, como se lee en pantalla. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '')
}

/** Texto prearmado para WhatsApp / Web Share (sin la URL). */
export function shareText(teamName: string): string {
  return `Te invito a jugar en ${teamName}. Entra con este enlace y quedas en el equipo:`
}

/** Enlace `wa.me` con el texto y la URL ya armados. */
export function whatsappUrl(teamName: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${shareText(teamName)} ${url}`)}`
}

function players(count: number): string {
  return count === 1 ? '1 jugador' : `${count} jugadores`
}

/** "5 de 8 · quedan 3 cupos"; sin tope de plantel (`slotsLeft` null), "5 jugadores". */
export function plantelSummary(memberCount: number, slotsLeft: number | null): string {
  if (slotsLeft === null) return players(memberCount)
  const total = `${memberCount} de ${memberCount + slotsLeft}`
  if (slotsLeft <= 0) return `${total} · equipo completo`
  return slotsLeft === 1 ? `${total} · queda 1 cupo` : `${total} · quedan ${slotsLeft} cupos`
}

/** "5 de 8" para la ficha del invitado; sin tope, "5 jugadores". */
export function plantelLabel(memberCount: number, maxMembers: number | null): string {
  return maxMembers === null ? players(memberCount) : `${memberCount} de ${maxMembers}`
}

/** "Vence en 7 días o cuando se llenen los 3 cupos." */
export function expiryText(expiresAt: string, slotsLeft: number | null, now: number): string {
  const expires = new Date(expiresAt).getTime()
  if (Number.isNaN(expires)) return ''
  const left = expires - now
  if (left <= 0) return 'Este enlace ya venció. Anúlalo para crear uno nuevo.'
  const days = Math.ceil(left / DAY_MS)
  const when = days <= 1 ? 'Vence en menos de un día' : `Vence en ${days} días`
  if (slotsLeft === null || slotsLeft <= 0) return `${when}.`
  return slotsLeft === 1 ? `${when} o cuando se llene el último cupo.` : `${when} o cuando se llenen los ${slotsLeft} cupos.`
}

/** "hoy, 16:20" · "ayer" · "sáb 25 oct". */
export function joinedWhen(iso: string, now: number): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const today = santiagoDayKey(new Date(now))
  const day = santiagoDayKey(date)
  if (day === today) return `hoy, ${formatTime(date)}`
  return day === addDaysToKey(today, -1) ? 'ayer' : formatShortDay(date)
}

/** "vs Deportivo Ñuñoa · sábado 14, 20:00". */
export function nextMatchLine(match: InviteNextMatch): string {
  const start = new Date(match.startAt)
  if (Number.isNaN(start.getTime())) return `vs ${match.rivalName}`
  return `vs ${match.rivalName} · ${longDayLabel(santiagoDayKey(start))}, ${formatTime(start)}`
}

/** Etiqueta del deporte; un valor que el front no conoce se muestra tal cual. */
export function sportLabel(sport: string): string {
  return (SPORT_LABELS as Record<string, string | undefined>)[sport] ?? sport
}

export interface UnavailableCopy {
  stamp: string
  text: string
}

export const UNAVAILABLE_TITLE = 'Esta invitación ya no sirve'

const UNAVAILABLE: Record<InviteUnavailableReason, UnavailableCopy> = {
  expired: { stamp: 'Enlace vencido', text: 'El enlace venció. Pídele uno nuevo a quien te invitó.' },
  revoked: { stamp: 'Enlace anulado', text: 'Quien te invitó anuló este enlace. Pídele el nuevo.' },
  team_full: { stamp: 'Equipo completo', text: 'El equipo ya completó sus cupos. Avísale a quien te invitó.' },
  not_found: { stamp: 'Enlace no válido', text: 'No encontramos esta invitación. Revisa el enlace o pídele uno nuevo a quien te invitó.' },
  gone: {
    stamp: 'Enlace vencido',
    text: 'El enlace venció o el equipo ya completó sus cupos. Pídele uno nuevo a quien te invitó.',
  },
}

export function unavailableCopy(reason: InviteUnavailableReason): UnavailableCopy {
  return UNAVAILABLE[reason]
}
