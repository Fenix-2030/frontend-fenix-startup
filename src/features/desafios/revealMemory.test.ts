import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRevealSeen, wasRevealSeen } from './revealMemory'

describe('revealMemory', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('recuerda la revelación por partido', () => {
    expect(wasRevealSeen('m-1')).toBe(false)
    markRevealSeen('m-1')
    expect(wasRevealSeen('m-1')).toBe(true)
    expect(wasRevealSeen('m-2')).toBe(false)
  })

  it('sin almacenamiento: no se da por vista y marcar no lanza', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(() => markRevealSeen('m-1')).not.toThrow()
    expect(wasRevealSeen('m-1')).toBe(false)
  })
})
