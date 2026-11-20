import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHiddenResults } from './useHiddenResults'

describe('useHiddenResults (SCRUM-205, AC-2.6)', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('marca por usuario y partido en sessionStorage (solo un flag "1")', () => {
    const { result } = renderHook(() => useHiddenResults('usr-1'))
    expect(result.current.isHidden('m-1')).toBe(false)
    act(() => result.current.hide('m-1'))
    expect(result.current.isHidden('m-1')).toBe(true)
    expect(result.current.isHidden('m-2')).toBe(false)
    expect(window.sessionStorage.getItem('fenix.muro.franja-oculta:usr-1:m-1')).toBe('1')

    // Otro usuario en la misma pestaña no hereda la marca.
    const other = renderHook(() => useHiddenResults('usr-2'))
    expect(other.result.current.isHidden('m-1')).toBe(false)
  })

  it('sin usuario conocido, oculta solo en memoria y no escribe nada', () => {
    const { result } = renderHook(() => useHiddenResults(null))
    act(() => result.current.hide('m-1'))
    expect(result.current.isHidden('m-1')).toBe(true)
    expect(window.sessionStorage.length).toBe(0)
  })
})
