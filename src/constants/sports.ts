/** Tokens de serialización REAL del wire (congelados en SCRUM-15/16). */
export const SPORT_TOKENS = ['futbol', 'basquetbol', 'otro'] as const

export type SportToken = (typeof SPORT_TOKENS)[number]

export function isSportToken(value: string): value is SportToken {
  return (SPORT_TOKENS as readonly string[]).includes(value)
}

export const SPORT_LABELS: Record<SportToken, string> = {
  futbol: 'Fútbol',
  basquetbol: 'Básquetbol',
  otro: 'Otro',
}

/** Límites del contrato wire de venues (SCRUM-16). */
export const VENUE_NAME_MAX_LENGTH = 80
export const VENUE_SPORTS_MIN = 1
export const VENUE_SPORTS_MAX = 3
export const VENUE_ADDRESS_MIN_LENGTH = 5
export const VENUE_ADDRESS_MAX_LENGTH = 200
export const VENUE_CITY_MAX_LENGTH = 100
export const VENUE_PHOTOS_MAX = 5
export const VENUE_LAT_RANGE: readonly [number, number] = [-90, 90]
export const VENUE_LNG_RANGE: readonly [number, number] = [-180, 180]
