import type { ApiFieldError } from '../services/api'

// Límites alineados al contrato wire (email ≤254, password 8–72, nombre 2–100).
export const EMAIL_MAX_LENGTH = 254
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 72
export const NAME_MIN_LENGTH = 2
export const NAME_MAX_LENGTH = 100

// Límites del contrato de equipos (SCRUM-15): name 1–60 (trim), logoUrl ≤2048 http(s).
export const TEAM_NAME_MIN_LENGTH = 1
export const TEAM_NAME_MAX_LENGTH = 60
export const LOGO_URL_MAX_LENGTH = 2048

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw)
  if (email.length === 0) {
    return 'Ingresá tu email'
  }
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    return 'El email es inválido'
  }
  return null
}

export function validatePassword(raw: string): string | null {
  if (raw.length === 0) {
    return 'Ingresá tu contraseña'
  }
  if (raw.length < PASSWORD_MIN_LENGTH || raw.length > PASSWORD_MAX_LENGTH) {
    return 'La contraseña debe tener entre 8 y 72 caracteres'
  }
  return null
}

export function validateName(raw: string): string | null {
  const nombre = raw.trim()
  if (nombre.length === 0) {
    return 'Ingresá tu nombre'
  }
  if (nombre.length < NAME_MIN_LENGTH || nombre.length > NAME_MAX_LENGTH) {
    return 'El nombre debe tener entre 2 y 100 caracteres'
  }
  return null
}

/** Convierte los errors[] del BE en {campo: mensaje}, conservando el primer mensaje por campo. */
export function toFieldErrors(
  errors: readonly ApiFieldError[],
  allowedFields: readonly string[],
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const error of errors) {
    if (allowedFields.includes(error.field) && result[error.field] === undefined) {
      result[error.field] = error.message
    }
  }
  return result
}

/** Nombre de equipo (contrato SCRUM-15): 1–60 caracteres tras trim. */
export function validateTeamName(raw: string): string | null {
  const name = raw.trim()
  if (name.length === 0) {
    return 'Ingresá el nombre del equipo'
  }
  if (name.length < TEAM_NAME_MIN_LENGTH || name.length > TEAM_NAME_MAX_LENGTH) {
    return 'El nombre debe tener entre 1 y 60 caracteres'
  }
  return null
}

/** logoUrl opcional (contrato SCRUM-15): vacío = sin logo; si viene, http(s) ≤2048. */
export function validateLogoUrl(raw: string): string | null {
  const value = raw.trim()
  if (value.length === 0) {
    return null
  }
  if (value.length > LOGO_URL_MAX_LENGTH) {
    return 'La URL del logo debe tener hasta 2048 caracteres'
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return 'La URL del logo debe ser http:// o https://'
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return 'La URL del logo debe ser http:// o https://'
  }
  return null
}
