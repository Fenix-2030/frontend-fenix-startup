import type { Role, Sport } from '../services/teams'
import { FORMAT_NAMES, toFootballFormat } from './formats'

/** Opciones del select de deporte (wire enum exacto + label legible). */
export const SPORT_OPTIONS: readonly { value: Sport; label: string }[] = [
  { value: 'futbol', label: 'Fútbol' },
  { value: 'basquetbol', label: 'Básquetbol' },
  { value: 'otro', label: 'Otro' },
]

export const SPORT_LABELS: Record<Sport, string> = {
  futbol: 'Fútbol',
  basquetbol: 'Básquetbol',
  otro: 'Otro',
}

/**
 * SCRUM-221 · Deporte con su formato para listas y cabeceras: "Fútbol 7" si el equipo de fútbol
 * tiene formato; si no (clave ausente, `null`, token desconocido u otro deporte), solo el deporte.
 */
export function teamSportLabel(team: { sport: Sport; format?: unknown }): string {
  const format = team.sport === 'futbol' ? toFootballFormat(team.format) : null
  return format === null ? SPORT_LABELS[team.sport] : FORMAT_NAMES[format]
}

export const ROLE_LABELS: Record<Role, string> = {
  capitan: 'Capitán',
  jugador: 'Jugador',
}

/** Fondo del avatar según deporte (SCRUM-49: fútbol pasto, básquetbol cono, otro tiza; inicial blanca ≥4.9:1). */
export const SPORT_AVATAR_CLASSES: Record<Sport, string> = {
  futbol: 'bg-pasto',
  basquetbol: 'bg-cono',
  otro: 'bg-tiza',
}
