import {
  VENUE_ADDRESS_MAX_LENGTH,
  VENUE_ADDRESS_MIN_LENGTH,
  VENUE_CITY_MAX_LENGTH,
  VENUE_LAT_RANGE,
  VENUE_LNG_RANGE,
  VENUE_NAME_MAX_LENGTH,
  VENUE_SPORTS_MAX,
} from '../constants/sports'
import type { SportToken } from '../constants/sports'
import type { ApiFieldError } from '../services/api'

/** Campos que el BE puede traer en errors[] para venues (SCRUM-16). */
export const VENUE_FIELDS = [
  'name',
  'sports',
  'address',
  'city',
  'comunaId',
  'lat',
  'lng',
  'latLng',
  'photos',
] as const

const STEPS: ReadonlyArray<readonly string[]> = [
  ['name', 'sports'],
  ['address', 'city', 'comunaId', 'lat', 'lng', 'latLng'],
  ['photos'],
]

/** Índice del primer paso (0-based) con algún error de campo del BE. */
export function firstErrorStep(errors: readonly ApiFieldError[]): number {
  for (let step = 0; step < STEPS.length; step += 1) {
    if (errors.some((error) => STEPS[step].includes(error.field))) {
      return step
    }
  }
  // Sin campo conocido (p. ej. 'body'): el error se muestra como banner en el paso final.
  return STEPS.length - 1
}

export function validateVenueName(raw: string): string | null {
  const name = raw.trim()
  if (name.length === 0) {
    return 'Ingresa el nombre de la cancha'
  }
  if (name.length > VENUE_NAME_MAX_LENGTH) {
    return `El nombre no puede superar los ${VENUE_NAME_MAX_LENGTH} caracteres`
  }
  return null
}

export function validateVenueSports(sports: readonly SportToken[]): string | null {
  if (sports.length === 0) {
    return 'Elige al menos un deporte'
  }
  if (sports.length > VENUE_SPORTS_MAX) {
    return `Puedes elegir hasta ${VENUE_SPORTS_MAX} deportes`
  }
  return null
}

export function validateVenueCity(raw: string): string | null {
  const city = raw.trim()
  if (city.length === 0) {
    return 'Ingresa la ciudad'
  }
  if (city.length > VENUE_CITY_MAX_LENGTH) {
    return `La ciudad no puede superar los ${VENUE_CITY_MAX_LENGTH} caracteres`
  }
  return null
}

/** SCRUM-47: la comuna es obligatoria (una sola). */
export function validateVenueComuna(comunaId: string): string | null {
  return comunaId.trim() === '' ? 'Elige la comuna de la cancha' : null
}

export function validateVenueAddress(raw: string): string | null {
  const address = raw.trim()
  if (address.length === 0) {
    return 'Ingresa la dirección'
  }
  if (address.length < VENUE_ADDRESS_MIN_LENGTH) {
    return `La dirección debe tener al menos ${VENUE_ADDRESS_MIN_LENGTH} caracteres`
  }
  if (address.length > VENUE_ADDRESS_MAX_LENGTH) {
    return `La dirección no puede superar los ${VENUE_ADDRESS_MAX_LENGTH} caracteres`
  }
  return null
}

export interface LatLngErrors {
  lat?: string
  lng?: string
}

/** lat/lng van juntos o ninguno, y cada uno dentro de su rango (contrato wire). */
export function validateLatLng(latRaw: string, lngRaw: string): LatLngErrors {
  const errors: LatLngErrors = {}
  const latText = latRaw.trim()
  const lngText = lngRaw.trim()
  const hasLat = latText.length > 0
  const hasLng = lngText.length > 0

  if (hasLat !== hasLng) {
    if (!hasLat) {
      errors.lat = 'La latitud y la longitud van juntas'
    }
    if (!hasLng) {
      errors.lng = 'La latitud y la longitud van juntas'
    }
    return errors
  }

  if (hasLat) {
    const lat = Number(latText)
    if (!Number.isFinite(lat)) {
      errors.lat = 'La latitud debe ser un número'
    } else if (lat < VENUE_LAT_RANGE[0] || lat > VENUE_LAT_RANGE[1]) {
      errors.lat = `La latitud debe estar entre ${VENUE_LAT_RANGE[0]} y ${VENUE_LAT_RANGE[1]}`
    }
    const lng = Number(lngText)
    if (!Number.isFinite(lng)) {
      errors.lng = 'La longitud debe ser un número'
    } else if (lng < VENUE_LNG_RANGE[0] || lng > VENUE_LNG_RANGE[1]) {
      errors.lng = `La longitud debe estar entre ${VENUE_LNG_RANGE[0]} y ${VENUE_LNG_RANGE[1]}`
    }
  }
  return errors
}

/** Convierte el texto de lat/lng del formulario en números (undefined si vacío). */
export function parseLatLng(latRaw: string, lngRaw: string): { lat?: number; lng?: number } {
  const latText = latRaw.trim()
  const lngText = lngRaw.trim()
  if (latText === '' || lngText === '') {
    return {}
  }
  return { lat: Number(latText), lng: Number(lngText) }
}

export function validatePhotoUrl(raw: string): string | null {
  const url = raw.trim()
  if (url.length === 0) {
    return 'Ingresa la URL de la foto'
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'La URL debe empezar con http:// o https://'
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'La URL debe empezar con http:// o https://'
  }
  return null
}
