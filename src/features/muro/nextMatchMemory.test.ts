import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readNextMatchShape, writeNextMatchShape } from './nextMatchMemory'

describe('nextMatchMemory (SCRUM-206, AC-3)', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('sin dato asume la tarjeta versus; guarda una palabra por usuario', () => {
    expect(readNextMatchShape('usr-1')).toBe('versus')
    writeNextMatchShape('usr-1', 'vacio')
    expect(readNextMatchShape('usr-1')).toBe('vacio')
    expect(window.localStorage.getItem('fenix.muro.proximo:usr-1')).toBe('vacio')
    // Otra cuenta en el mismo navegador no hereda la forma.
    expect(readNextMatchShape('usr-2')).toBe('versus')
    writeNextMatchShape('usr-1', 'versus')
    expect(readNextMatchShape('usr-1')).toBe('versus')
  })

  it('un valor desconocido o sin usuario vale versus y no escribe nada', () => {
    window.localStorage.setItem('fenix.muro.proximo:usr-1', 'otra-cosa')
    expect(readNextMatchShape('usr-1')).toBe('versus')
    writeNextMatchShape(null, 'vacio')
    expect(readNextMatchShape(null)).toBe('versus')
    expect(window.localStorage.length).toBe(1)
  })

  it('sin almacenamiento disponible no falla', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota')
    })
    expect(() => writeNextMatchShape('usr-1', 'vacio')).not.toThrow()
    expect(readNextMatchShape('usr-1')).toBe('versus')
  })
})
