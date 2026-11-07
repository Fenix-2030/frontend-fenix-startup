import { describe, expect, it } from 'vitest'
import { NO_VIEWER, makeMatch } from '../../test/matches-fixtures'
import {
  bandejaParams,
  durationMinutes,
  isExpired,
  isPendingFuture,
  orderReceived,
  parseBandejaTab,
  pendingCounter,
  rowLabel,
  teamInitials,
} from './bandeja'

const NOW = new Date(2026, 10, 7, 12, 0).getTime()
const future = (id: string, extra = {}) =>
  makeMatch({ id, startAt: new Date(2026, 10, 8, 18, 0).toISOString(), endAt: new Date(2026, 10, 8, 19, 30).toISOString(), ...extra })
const past = (id: string, extra = {}) =>
  makeMatch({ id, startAt: new Date(2026, 10, 6, 18, 0).toISOString(), endAt: new Date(2026, 10, 6, 19, 0).toISOString(), ...extra })

describe('bandeja (SCRUM-125)', () => {
  it('parseBandejaTab: deep links, legado y default', () => {
    expect(parseBandejaTab('recibidos')).toBe('recibidos')
    expect(parseBandejaTab('enviados')).toBe('enviados')
    expect(parseBandejaTab('confirmados')).toBe('confirmados')
    expect(parseBandejaTab('proximos')).toBe('confirmados')
    expect(parseBandejaTab('otra')).toBe('recibidos')
    expect(parseBandejaTab(null)).toBe('recibidos')
  })

  it('bandejaParams: contrato por pestaña', () => {
    expect(bandejaParams('recibidos')).toEqual({ scope: 'received' })
    expect(bandejaParams('enviados')).toEqual({ scope: 'sent' })
    expect(bandejaParams('confirmados')).toEqual({ scope: 'all', status: 'confirmado' })
  })

  it('pendiente futuro vs vencido (el inicio exacto ya cuenta como pasado)', () => {
    expect(isPendingFuture(future('a'), NOW)).toBe(true)
    expect(isExpired(future('a'), NOW)).toBe(false)
    expect(isExpired(past('b'), NOW)).toBe(true)
    const exact = makeMatch({ startAt: new Date(NOW).toISOString() })
    expect(isPendingFuture(exact, NOW)).toBe(false)
    expect(isExpired(exact, NOW)).toBe(true)
    expect(isExpired(past('c', { status: 'confirmado' }), NOW)).toBe(false)
  })

  it('orderReceived: partición estable, pendientes futuros primero', () => {
    const list = [past('p1'), future('f1'), past('p2', { status: 'rechazado' }), future('f2')]
    expect(orderReceived(list, NOW).map((m) => m.id)).toEqual(['f1', 'f2', 'p1', 'p2'])
  })

  it('rowLabel por pestaña, estado, fecha y viewer', () => {
    const captain = { ...NO_VIEWER, canAccept: true, canReject: true }
    expect(rowLabel(future('a', { viewer: captain }), 'recibidos', NOW)).toEqual({
      tone: 'desafio',
      tag: 'Te desafiaron',
      note: 'Responder',
    })
    expect(rowLabel(future('a', { viewer: { ...NO_VIEWER, canReject: true } }), 'recibidos', NOW).note).toBe('Responder')
    expect(rowLabel(future('a'), 'recibidos', NOW)).toEqual({ tone: 'desafio', tag: 'Te desafiaron', note: 'Tu capitán decide' })
    expect(rowLabel(past('a'), 'recibidos', NOW)).toEqual({ tone: 'normal', tag: 'Propuesto', note: 'La fecha ya pasó' })
    expect(rowLabel(future('a'), 'enviados', NOW)).toEqual({ tone: 'normal', tag: 'Esperando respuesta', note: null })
    expect(rowLabel(future('a', { status: 'cancelado' }), 'enviados', NOW)).toEqual({ tone: 'normal', tag: 'Cancelado', note: null })
    expect(rowLabel(future('a', { status: 'confirmado' }), 'confirmados', NOW).tag).toBe('Confirmado')
  })

  it('pendingCounter: solo futuros; "N+" si quedan páginas; null sin pendientes', () => {
    expect(pendingCounter([past('p')], 1, NOW)).toBeNull()
    expect(pendingCounter([future('a'), past('p')], 2, NOW)).toEqual({ count: 1, label: '1', partial: false })
    expect(pendingCounter([future('a'), future('b')], 60, NOW)).toEqual({ count: 2, label: '2+', partial: true })
  })

  it('teamInitials y durationMinutes', () => {
    expect(teamInitials('Halcones del Barrio')).toBe('HD')
    expect(teamInitials('leones')).toBe('LE')
    expect(teamInitials('  ')).toBe('?')
    expect(teamInitials('⚽ Club')).toBe('⚽C')
    expect(durationMinutes(future('a'))).toBe(90)
    expect(durationMinutes(makeMatch({ startAt: 'x', endAt: 'y' }))).toBeNull()
  })
})
