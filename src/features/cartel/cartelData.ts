import type { MatchDetail } from '../../services/matches'
import { matchSides } from '../../utils/matchTeams'
import { venueComuna, versusDay, versusHour } from '../desafios/versusText'

/**
 * SCRUM-81 · datos del cartel del partido (SPEC SCRUM-78 §1 "Cartel"). Solo datos públicos del
 * partido: equipos, cancha, comuna, día y hora (AC-2). Nunca emails, jugadores, ids ni la URL
 * del partido.
 */

export type CartelFormat = 'post' | 'story'

export const CARTEL_FORMATS: readonly CartelFormat[] = ['post', 'story']

/** Plantillas "Cartel A": publicación 4:5 e historia 9:16. */
export const CARTEL_SIZES: Record<CartelFormat, { width: number; height: number }> = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
}

export const CARTEL_FORMAT_LABELS: Record<CartelFormat, string> = {
  post: 'Publicación · 1080×1350',
  story: 'Historia · 1080×1920',
}

export interface CartelTeam {
  name: string
  logoUrl: string | null
}

export interface CartelData {
  proponente: CartelTeam
  rival: CartelTeam
  venue: string
  comuna: string
  day: string
  hour: string
}

/** El cartel existe para un partido `confirmado` con rival y visto por un miembro de un equipo. */
export function cartelData(match: MatchDetail): CartelData | null {
  const { proponente, rival } = matchSides(match.teams)
  if (match.status !== 'confirmado' || match.viewer.myTeamSide === null || !proponente || !rival) {
    return null
  }
  return {
    proponente: { name: proponente.name, logoUrl: proponente.logoUrl },
    rival: { name: rival.name, logoUrl: rival.logoUrl },
    venue: match.venue.name,
    comuna: venueComuna(match.venue),
    day: versusDay(match.startAt),
    hour: versusHour(match.startAt),
  }
}

/** `alt` de la imagen exportada con los mismos datos que el cartel (SPEC §7, AC-5). */
export function cartelAlt(data: CartelData): string {
  return (
    `Cartel del partido: ${data.proponente.name} contra ${data.rival.name}, ` +
    `en ${data.venue}, ${data.comuna}, ${data.day} a las ${data.hour}. Fénix.`
  )
}

/** Landing con `utm_source=cartel` (AC-2): nunca la URL del partido. */
export function cartelLandingUrl(origin: string): string {
  return `${origin}/?utm_source=cartel`
}

/** Título y texto del menú nativo de compartir. */
export function cartelShareText(data: CartelData, origin: string): { title: string; text: string } {
  return {
    title: `${data.proponente.name} vs ${data.rival.name}`,
    text:
      `¡Se juega! ${data.proponente.name} vs ${data.rival.name}, ${data.day} a las ${data.hour}. ` +
      `Arma tu partido en Fénix: ${cartelLandingUrl(origin)}`,
  }
}

/** Nombre del PNG, sin ids ni nombres (lo ven otras apps). */
export function cartelFileName(format: CartelFormat): string {
  return format === 'post' ? 'cartel-fenix-1080x1350.png' : 'cartel-fenix-1080x1920.png'
}
