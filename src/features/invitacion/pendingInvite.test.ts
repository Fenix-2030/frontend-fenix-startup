import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PENDING_INVITE_TTL_MS,
  clearPendingInvite,
  postAuthPath,
  readPendingInvite,
  rememberPendingInvite,
} from './pendingInvite'

const KEY = 'fenix.invitacionPendiente'
const T0 = Date.UTC(2026, 10, 16, 21, 0)

describe('invitación pendiente (SCRUM-194, AC-2)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.sessionStorage.clear()
  })

  it('sin nada guardado no hay pendiente y tras entrar se va al muro', () => {
    expect(readPendingInvite(T0)).toBeNull()
    expect(postAuthPath(T0)).toBe('/muro')
  })

  it('recuerda el token y tras entrar se vuelve a /i/:token', () => {
    rememberPendingInvite('HB 7K2M', T0)
    expect(readPendingInvite(T0 + 60_000)).toBe('HB 7K2M')
    expect(postAuthPath(T0 + 60_000)).toBe('/i/HB%207K2M')
  })

  it('usa la hora actual por defecto', () => {
    rememberPendingInvite('HB-7K2M')
    expect(readPendingInvite()).toBe('HB-7K2M')
    expect(postAuthPath()).toBe('/i/HB-7K2M')
  })

  it('vence a los 30 minutos y no vale con fecha futura', () => {
    rememberPendingInvite('HB-7K2M', T0)
    expect(readPendingInvite(T0 + PENDING_INVITE_TTL_MS)).toBe('HB-7K2M')
    expect(readPendingInvite(T0 + PENDING_INVITE_TTL_MS + 1)).toBeNull()
    expect(readPendingInvite(T0 - 1)).toBeNull()
  })

  it('clearPendingInvite la borra', () => {
    rememberPendingInvite('HB-7K2M', T0)
    clearPendingInvite()
    expect(readPendingInvite(T0)).toBeNull()
  })

  it.each(['no-json', '"texto"', '{"token":"","at":1}', '{"token":"x"}', '{"token":5,"at":1}', 'null'])(
    'ignora un valor corrupto: %s',
    (raw) => {
      window.sessionStorage.setItem(KEY, raw)
      expect(readPendingInvite(1)).toBeNull()
    },
  )

  it('sin storage (bloqueado) no rompe: no recuerda nada', () => {
    const blocked = () => {
      throw new DOMException('bloqueado', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)

    expect(() => rememberPendingInvite('HB-7K2M', T0)).not.toThrow()
    expect(() => clearPendingInvite()).not.toThrow()
    expect(readPendingInvite(T0)).toBeNull()
    expect(postAuthPath(T0)).toBe('/muro')
  })
})
