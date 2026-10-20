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

/** Fondo del avatar según deporte (spec: futbol verde, basquetbol naranja, otro gris). */
export const SPORT_AVATAR_CLASSES: Record<Sport, string> = {
  futbol: 'bg-green-600',
  basquetbol: 'bg-orange-500',
  otro: 'bg-gray-500',
}
