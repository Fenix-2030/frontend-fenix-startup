/**
 * SCRUM-118 · Reglas puras del detalle de cancha (SPEC SCRUM-74 §6 y §9).
 */
import type { SportToken } from '../../constants/sports'
import type { TeamSummary } from '../../services/teams'
import type { VenueSummary } from '../../services/venues'

export type PlayPlan =
  /** "Jugar aquí": a proponer partido con este equipo (null = elegirlo en NewMatch). */
  | { kind: 'play'; teamId: string | null; sport: SportToken }
  /** "Arma tu equipo para jugar aquí": no capitanea un equipo de un deporte de la cancha. */
  | { kind: 'team'; sport: SportToken }

/**
 * Deporte con el que se juega: el que se filtró en el selector si la cancha lo tiene; si no, el
 * primero de la cancha. Equipo: el que capitanea de ese deporte; si no, cualquiera que capitanee
 * de otro deporte de la cancha. Si los equipos no se pudieron leer (`null`), "Jugar aquí" igual
 * (NewMatch pide el equipo).
 */
export function playPlan(
  venue: Pick<VenueSummary, 'sports'>,
  teams: readonly TeamSummary[] | null,
  filterSport: SportToken | null,
): PlayPlan {
  const preferred: SportToken =
    filterSport && venue.sports.includes(filterSport) ? filterSport : (venue.sports[0] ?? 'futbol')
  if (teams === null) return { kind: 'play', teamId: null, sport: preferred }
  const captain = teams.filter((t) => t.myRole === 'capitan')
  const same = captain.find((t) => t.sport === preferred)
  if (same) return { kind: 'play', teamId: same.id, sport: preferred }
  const other = captain.find((t) => venue.sports.includes(t.sport))
  if (other) return { kind: 'play', teamId: other.id, sport: other.sport }
  return { kind: 'team', sport: preferred }
}

/** "Cómo llegar": Google Maps por lat/lng si existen; si no, por dirección (SPEC §6). */
export function mapsUrl(v: Pick<VenueSummary, 'lat' | 'lng' | 'address' | 'city' | 'comuna'>): string {
  const base = 'https://www.google.com/maps/search/?api=1&query='
  if (v.lat !== null && v.lng !== null) return `${base}${v.lat},${v.lng}`
  const parts = [v.address, v.comuna?.nombre, v.city].filter(Boolean).join(', ')
  return `${base}${encodeURIComponent(parts)}`
}
