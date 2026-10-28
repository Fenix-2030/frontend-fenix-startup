import { describe, expect, it } from 'vitest'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { UNEXPECTED_ERROR_MESSAGE, errorMessage } from './errors'

describe('errorMessage', () => {
  it('usa el message de un ApiError (mensaje del BE)', () => {
    expect(errorMessage(new ApiError('Credenciales inválidas', 401))).toBe('Credenciales inválidas')
  })

  it('usa el mensaje fijo de red de un ApiError de red', () => {
    const error = new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network')
    expect(errorMessage(error, 'fallback')).toBe(NETWORK_ERROR_MESSAGE)
  })

  it('no expone el texto crudo de errores que no son ApiError', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe(UNEXPECTED_ERROR_MESSAGE)
    expect(errorMessage(new SyntaxError('Unexpected token <'))).toBe(UNEXPECTED_ERROR_MESSAGE)
    expect(errorMessage('boom')).toBe(UNEXPECTED_ERROR_MESSAGE)
    expect(errorMessage(undefined)).toBe(UNEXPECTED_ERROR_MESSAGE)
  })

  it('usa el fallback contextual cuando se indica', () => {
    expect(errorMessage(new Error('x'), 'No pudimos cargar las canchas.')).toBe('No pudimos cargar las canchas.')
  })

  it('usa el fallback si el ApiError viene con message vacío', () => {
    expect(errorMessage(new ApiError('   ', 500), 'fallback')).toBe('fallback')
  })
})
