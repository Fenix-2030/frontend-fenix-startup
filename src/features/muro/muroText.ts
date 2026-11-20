/**
 * SCRUM-172 · Textos puros del muro (SPEC SCRUM-169). Todo en hora de Chile, sin depender de
 * la zona del navegador.
 */
import type { MatchSummary } from '../../services/matches'
import type { PostAudience, PostFilter, PostMatch } from '../../services/posts'
import { teamInitials } from '../desafios/bandeja'
import { formatShortDay, formatTime } from '../../utils/matchSchedule'
import { addDaysToKey, santiagoDayKey } from '../../utils/matchSlots'

export const FILTER_LABELS: Record<PostFilter, string> = {
  all: 'Todo',
  team: 'Mi equipo',
  comunas: 'Mis comunas',
}

/** El contador del composer aparece al acercarse al límite. */
export const COUNTER_FROM = 400

/** "A" · "A y B" · "A, B y C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** Eyebrow del saludo: "Muro · Ñuñoa y Macul" o solo "Muro" sin comunas. */
export function muroEyebrow(comunas: readonly string[]): string {
  return comunas.length > 0 ? `Muro · ${joinNames(comunas)}` : 'Muro'
}

/** Iniciales de una persona (mismo criterio que los escudos: 2 letras). */
export function personInitials(name: string): string {
  return teamInitials(name)
}

/** "Equipo X" o el nombre de la comuna, para la línea del autor. */
export function audienceLabel(audience: PostAudience): string {
  return audience.type === 'team' ? audience.team.name : audience.comuna.name
}

/** "ahora" · "hace 20 min" · "hace 3 h" · "ayer" · "sáb 25 oct". */
export function relativeTime(iso: string, now: number): string {
  const date = new Date(iso)
  const time = date.getTime()
  if (Number.isNaN(time)) return ''
  const minutes = Math.floor((now - time) / 60_000)
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const today = santiagoDayKey(new Date(now))
  const day = santiagoDayKey(date)
  if (day === today) return `hace ${Math.floor(minutes / 60)} h`
  if (day === addDaysToKey(today, -1)) return 'ayer'
  return formatShortDay(date)
}

/** "sáb 25 oct · 18:00 · Cancha Ñuñoa" (hora de Chile). */
export function matchLine(match: { startAt: string; venue: { name: string } }): string {
  const start = new Date(match.startAt)
  if (Number.isNaN(start.getTime())) return match.venue.name
  return `${formatShortDay(start)} · ${formatTime(start)} · ${match.venue.name}`
}

export type StampKind = 'confirmado' | 'propuesto' | null

/** Sello de la tarjeta versus: confirmado ✓, propuesto en contorno; el resto sin sello. */
export function stampFor(status: PostMatch['status']): StampKind {
  if (status === 'confirmado') return 'confirmado'
  if (status === 'propuesto') return 'propuesto'
  return null
}

export const STAMP_TEXT: Record<Exclude<StampKind, null>, string> = {
  confirmado: 'CONFIRMADO ✓',
  propuesto: 'POR CONFIRMAR',
}

/** "Comentar" · "1 comentario" · "N comentarios". */
export function commentsLabel(count: number): string {
  if (count <= 0) return 'Comentar'
  return count === 1 ? '1 comentario' : `${count} comentarios`
}

/** Nombre de un lado de un partido del muro ("Por definir" si aún no hay equipo). */
export function sideName(team: { name: string } | null): string {
  return team?.name ?? 'Por definir'
}

/** Equipos de un MatchSummary (lista ordenada) con la forma `{ proponente, rival }` del muro. */
export function summarySides(match: MatchSummary): PostMatch['teams'] {
  const proponente = match.teams.find((team) => team.side === 'proponente') ?? match.teams[0] ?? null
  const rival = match.teams.find((team) => team.side === 'rival') ?? match.teams.find((team) => team !== proponente) ?? null
  return {
    proponente: proponente ? { id: proponente.id, name: proponente.name } : null,
    rival: rival ? { id: rival.id, name: rival.name } : null,
  }
}

/** Partidos que se pueden adjuntar: confirmados o propuestos que aún no empiezan. */
export function attachableMatches(matches: readonly MatchSummary[], now: number): MatchSummary[] {
  return matches.filter(
    (match) =>
      (match.status === 'confirmado' || match.status === 'propuesto') && new Date(match.startAt).getTime() > now,
  )
}

/** Próximo partido agendado: el primer confirmado futuro (la lista llega por `startAt asc`). */
export function nextConfirmedMatch(matches: readonly MatchSummary[], now: number): MatchSummary | null {
  return matches.find((match) => match.status === 'confirmado' && new Date(match.startAt).getTime() > now) ?? null
}

/** Etiqueta de un partido en "Adjuntar partido": "Halcones vs Leones · sáb 25 oct · 18:00". */
export function attachLabel(match: MatchSummary): string {
  const sides = summarySides(match)
  const start = new Date(match.startAt)
  const when = Number.isNaN(start.getTime()) ? '' : ` · ${formatShortDay(start)} · ${formatTime(start)}`
  return `${sideName(sides.proponente)} vs ${sideName(sides.rival)}${when}`
}
