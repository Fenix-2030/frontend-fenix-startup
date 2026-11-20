import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPanelShape, writePanelShape } from './panelMemory'

describe('panelMemory (SCRUM-234)', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('sin dato reserva el panel; guarda una palabra por usuario', () => {
    expect(readPanelShape('usr-1')).toBe('panel')
    writePanelShape('usr-1', 'sin')
    expect(readPanelShape('usr-1')).toBe('sin')
    expect(window.localStorage.getItem('fenix.muro.panel:usr-1')).toBe('sin')
    expect(readPanelShape('usr-2')).toBe('panel')
    writePanelShape('usr-1', 'panel')
    expect(readPanelShape('usr-1')).toBe('panel')
  })

  it('un valor desconocido o sin usuario vale panel y no escribe nada', () => {
    window.localStorage.setItem('fenix.muro.panel:usr-1', 'otra-cosa')
    expect(readPanelShape('usr-1')).toBe('panel')
    writePanelShape(null, 'sin')
    expect(readPanelShape(null)).toBe('panel')
    expect(window.localStorage.length).toBe(1)
  })

  it('sin almacenamiento disponible no falla', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota')
    })
    expect(() => writePanelShape('usr-1', 'sin')).not.toThrow()
    expect(readPanelShape('usr-1')).toBe('panel')
  })
})
