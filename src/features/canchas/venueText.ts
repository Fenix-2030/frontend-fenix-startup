/**
 * SCRUM-76 · Textos del selector de canchas (SPEC SCRUM-74 §4 y §8). Funciones puras.
 */
import type { SportToken } from '../../constants/sports'
import type { VenueSummary } from '../../services/venues'

/** Etiqueta corta de los chips (el diseño usa "Básquet"). */
export const SPORT_CHIP: Record<SportToken, string> = { futbol: 'Fútbol', basquetbol: 'Básquet', otro: 'Otro' }

const SPORT_DE: Record<SportToken, string> = {
  futbol: 'de fútbol',
  basquetbol: 'de básquet',
  otro: 'de otros deportes',
}

export const NO_COMUNA = 'Comuna sin indicar'

export const comunaLabel = (v: Pick<VenueSummary, 'comuna'>) => v.comuna?.nombre ?? NO_COMUNA

/** Deporte de la ilustración: el del filtro si la cancha lo tiene; si no, su primero. */
export function illustrationSport(v: Pick<VenueSummary, 'sports'>, filter: SportToken): SportToken {
  return v.sports.includes(filter) ? filter : (v.sports[0] ?? filter)
}

/** "Fútbol", "Fútbol y Básquet", "Fútbol, Básquet y Otro". */
export function sportsList(sports: readonly SportToken[]): string {
  const labels = sports.map((s) => SPORT_CHIP[s])
  if (labels.length <= 1) return labels[0] ?? ''
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`
}

/** Nombre accesible del botón de cada tarjeta (SPEC §8). */
export function venueLabel(v: Pick<VenueSummary, 'name' | 'comuna' | 'sports' | 'inTeamComunas'>): string {
  return `${v.name}, ${comunaLabel(v)}, ${sportsList(v.sports)}${v.inTeamComunas ? ', en tus comunas' : ''}`
}

/** Línea de resultado y anuncio del filtro (SPEC §4.1). */
export function resultText(opts: { total: number; sport: SportToken; comunaName: string | null; teamHasComunas: boolean }): string {
  const { total, sport, comunaName, teamHasComunas } = opts
  const head = `${total} ${total === 1 ? 'cancha' : 'canchas'} ${SPORT_DE[sport]}`
  if (comunaName) return `${head} en ${comunaName}`
  return `${head}${teamHasComunas ? ' · tus comunas primero' : ' en todas las comunas'}`
}

/** Título del estado vacío. */
export function emptyTitle(sport: SportToken, comunaName: string | null): string {
  return `Aún no hay canchas ${SPORT_DE[sport]}${comunaName ? ` en ${comunaName}` : ''}`
}
