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
  rowPath,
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

  describe('estado del cierre en la fila (SCRUM-198, AC-5)', () => {
    const closed = (closure: unknown) => past('c', { status: 'confirmado', closure: closure as never })
    const base = { myReport: null, rivalReport: null, result: null }

    it('con `closure` la etiqueta es el estado del cierre; los que piden acción se destacan', () => {
      expect(rowLabel(closed({ ...base, status: 'PENDING' }), 'confirmados', NOW)).toEqual({ tone: 'desafio', tag: 'Falta el resultado', note: null })
      expect(rowLabel(closed({ ...base, status: 'WAITING_ME' }), 'confirmados', NOW).tag).toBe('Falta el resultado')
      expect(
        rowLabel(closed({ ...base, status: 'WAITING_RIVAL', myReport: { home: 1, away: 0, notPlayed: false } }), 'confirmados', NOW),
      ).toEqual({ tone: 'normal', tag: 'Esperando al rival', note: 'Tú cargaste 1 – 0' })
      expect(
        rowLabel(
          closed({ status: 'DISPUTED', myReport: { home: 1, away: 0, notPlayed: false }, rivalReport: { notPlayed: true }, result: null }),
          'confirmados',
          NOW,
        ),
      ).toEqual({ tone: 'desafio', tag: 'En disputa', note: 'Los marcadores no coinciden' })
      expect(rowLabel(closed({ ...base, status: 'NOT_PLAYED' }), 'confirmados', NOW)).toEqual({ tone: 'normal', tag: 'No jugado', note: null })
    })

    it('Jugado: la nota trae el marcador con el nombre de cada equipo', () => {
      expect(rowLabel(closed({ ...base, status: 'PLAYED', result: { home: 3, away: 2 } }), 'confirmados', NOW)).toEqual({
        tone: 'normal',
        tag: 'Jugado',
        note: 'Halcones 3, Leones 2',
      })
    })

    it('SCRUM-199: el rival ya cargó → nota "confirma"; la fila que pide acción va directo al cierre', () => {
      expect(rowLabel(closed({ ...base, status: 'WAITING_ME', rivalReport: { home: 2, away: 2, notPlayed: false } }), 'confirmados', NOW).note).toBe(
        'El rival ya cargó: confirma',
      )
      expect(rowPath(closed({ ...base, status: 'PENDING' }))).toBe('/partidos/c/resultado')
      expect(rowPath(closed({ ...base, status: 'WAITING_ME' }))).toBe('/partidos/c/resultado')
      expect(rowPath(closed({ ...base, status: 'PLAYED', result: { home: 1, away: 0 } }))).toBe('/partidos/c')
      expect(rowPath(past('c', { status: 'confirmado' }))).toBe('/partidos/c')
    })

    it('`closure` ausente, null o ilegible: la fila queda como antes', () => {
      expect(rowLabel(past('c', { status: 'confirmado' }), 'confirmados', NOW).tag).toBe('Confirmado')
      expect(rowLabel(closed(null), 'confirmados', NOW).tag).toBe('Confirmado')
      expect(rowLabel(closed({ status: 'PLAYED' }), 'confirmados', NOW).tag).toBe('Confirmado')
    })
  })
})
