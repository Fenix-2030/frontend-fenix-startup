import { describe, expect, it } from 'vitest'
import { formatDate } from './format'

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
