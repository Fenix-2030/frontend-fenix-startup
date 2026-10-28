import { SPORT_AVATAR_CLASSES } from '../constants/teams'
import type { Sport } from '../services/teams'

export interface TeamAvatarProps {
  name: string
  sport: Sport
  logoUrl?: string | null
  /** Clases extra (p. ej. tamaño); el círculo base es 48px según spec. */
  className?: string
}

/** Avatar de equipo: logo si hay logoUrl, si no inicial sobre color por deporte. */
export function TeamAvatar({ name, sport, logoUrl, className = '' }: TeamAvatarProps) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`Logo de ${name}`}
        className={`h-12 w-12 shrink-0 rounded-full border-2 border-borde bg-superficie object-cover ${className}`}
      />
    )
  }
  // Array.from itera por code points: no parte surrogate pairs (p. ej. emoji inicial).
  const initial = (Array.from(name.trim())[0] ?? '?').toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white ${SPORT_AVATAR_CLASSES[sport]} ${className}`}
    >
      {initial}
    </span>
  )
}
