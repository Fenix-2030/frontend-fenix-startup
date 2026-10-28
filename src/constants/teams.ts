import type { Role, Sport } from '../services/teams'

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
