import { ApiError } from '../services/api'

/** Mensaje genérico para errores que no vienen del wrapper de la API (bugs, valores raros). */
export const UNEXPECTED_ERROR_MESSAGE = 'Ocurrió un error inesperado. Intenta de nuevo.'

/**
 * Texto apto para mostrar al usuario a partir de un error capturado.
 *
 * Solo los `ApiError` llevan mensajes pensados para el usuario (del BE o fijos en español,
 * incluido el de fallo de red). Cualquier otro error (TypeError, SyntaxError, strings…) puede
 * traer texto crudo en inglés del navegador, así que se reemplaza por `fallback`.
 */
export function errorMessage(error: unknown, fallback: string = UNEXPECTED_ERROR_MESSAGE): string {
  if (error instanceof ApiError && error.message.trim() !== '') {
    return error.message
  }
  return fallback
}
