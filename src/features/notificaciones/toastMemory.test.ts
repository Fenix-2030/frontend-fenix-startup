import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markToastDismissed, wasToastDismissed } from './toastMemory'

describe('toastMemory · avisos descartados por dispositivo', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('recuerda el aviso descartado', () => {
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(false)
    markToastDismissed('usr-1', 'n-1')
    markToastDismissed('usr-1', 'n-1')
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(true)
    expect(JSON.parse(window.localStorage.getItem('fenix:avisos-descartados:usr-1') ?? '')).toEqual(['n-1'])
  })

  it('la lista es por usuario: otra cuenta en el mismo navegador no la comparte', () => {
    markToastDismissed('usr-1', 'n-1')
    expect(wasToastDismissed('usr-2', 'n-1')).toBe(false)
    markToastDismissed('usr-2', 'n-2')
    expect(wasToastDismissed('usr-1', 'n-2')).toBe(false)
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(true)
  })

  it('guarda solo los últimos 50', () => {
    for (let index = 0; index < 55; index += 1) markToastDismissed('usr-1', `n-${index}`)
    expect(wasToastDismissed('usr-1', 'n-0')).toBe(false)
    expect(wasToastDismissed('usr-1', 'n-54')).toBe(true)
  })

  it('con contenido corrupto o ajeno parte de cero', () => {
    window.localStorage.setItem('fenix:avisos-descartados:usr-1', '{no es json')
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(false)
    window.localStorage.setItem('fenix:avisos-descartados:usr-1', '{"a":1}')
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(false)
    window.localStorage.setItem('fenix:avisos-descartados:usr-1', '["n-1", 7]')
    expect(wasToastDismissed('usr-1', 'n-1')).toBe(true)
  })

  it('sin almacenamiento falla en silencio', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota')
    })
    expect(() => markToastDismissed('usr-1', 'n-9')).not.toThrow()
    expect(wasToastDismissed('usr-1', 'n-9')).toBe(false)
  })
})
