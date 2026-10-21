import { describe, expect, it } from 'vitest'
import { formatDate, formatErrorMessage } from './format'

describe('formatErrorMessage', () => {
  it('usa el message de Error', () => {
    expect(formatErrorMessage(new Error('boom'))).toBe('boom')
  })

  it('usa el string tal cual', () => {
    expect(formatErrorMessage('falló')).toBe('falló')
  })

  it('usa mensaje genérico para valores desconocidos', () => {
    expect(formatErrorMessage({})).toBe('Error desconocido')
  })
})

describe('formatDate', () => {
  it('formatea una fecha ISO legible (es-AR)', () => {
    const result = formatDate('2026-10-05T00:00:00.000Z')
    expect(result).toBeTruthy()
    expect(result).toContain('2026')
  })

  it('devuelve "—" para fechas inválidas', () => {
    expect(formatDate('no-es-fecha')).toBe('—')
  })
})
