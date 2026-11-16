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
    expect(wasToastDismissed('n-1')).toBe(false)
    markToastDismissed('n-1')
    markToastDismissed('n-1')
    expect(wasToastDismissed('n-1')).toBe(true)
    expect(JSON.parse(window.localStorage.getItem('fenix:avisos-descartados') ?? '')).toEqual(['n-1'])
  })

  it('guarda solo los últimos 50', () => {
    for (let index = 0; index < 55; index += 1) markToastDismissed(`n-${index}`)
    expect(wasToastDismissed('n-0')).toBe(false)
    expect(wasToastDismissed('n-54')).toBe(true)
  })

  it('con contenido corrupto o ajeno parte de cero', () => {
    window.localStorage.setItem('fenix:avisos-descartados', '{no es json')
    expect(wasToastDismissed('n-1')).toBe(false)
    window.localStorage.setItem('fenix:avisos-descartados', '{"a":1}')
    expect(wasToastDismissed('n-1')).toBe(false)
    window.localStorage.setItem('fenix:avisos-descartados', '["n-1", 7]')
    expect(wasToastDismissed('n-1')).toBe(true)
  })

  it('sin almacenamiento falla en silencio', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota')
    })
    expect(() => markToastDismissed('n-9')).not.toThrow()
    expect(wasToastDismissed('n-9')).toBe(false)
  })
})
