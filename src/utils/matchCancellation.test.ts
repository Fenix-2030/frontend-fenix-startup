import { describe, expect, it } from 'vitest'
import { ApiError } from '../services/api'
import {
  actionErrorNeedsRefetch,
  cancellationLabel,
  cancellationWhen,
  isConflictError,
  isLateCancellation,
} from './matchCancellation'
import { formatLongDay, formatTime } from './matchSchedule'

describe('matchCancellation (SCRUM-63)', () => {
  const now = new Date('2030-10-20T12:00:00.000Z')

  it('tardía solo para confirmados a menos de 24 h del inicio', () => {
    expect(isLateCancellation({ status: 'confirmado', startAt: '2030-10-21T11:59:00.000Z' }, now)).toBe(true)
    expect(isLateCancellation({ status: 'confirmado', startAt: '2030-10-21T12:00:00.000Z' }, now)).toBe(false)
    expect(isLateCancellation({ status: 'propuesto', startAt: '2030-10-20T13:00:00.000Z' }, now)).toBe(false)
    expect(isLateCancellation({ status: 'confirmado', startAt: 'no-es-fecha' }, now)).toBe(false)
  })

  it('textos de la cancelación por lado y tardía', () => {
    const at = '2030-10-20T12:00:00.000Z'
    expect(cancellationLabel({ byTeamSide: 'rival', at, late: true })).toBe(
      'Cancelado por el equipo rival · cancelación tardía',
    )
    expect(cancellationLabel({ byTeamSide: 'proponente', at, late: false })).toBe('Cancelado por el equipo que propuso')
    expect(cancellationWhen({ byTeamSide: 'rival', at, late: false })).toBe(
      `${formatLongDay(at)} · ${formatTime(new Date(at))} h`,
    )
    expect(cancellationWhen({ byTeamSide: 'rival', at: 'x', late: false })).toBe('—')
  })

  it('409 es conflicto; 409 y 403 piden releer el detalle; el resto no', () => {
    expect(isConflictError(new ApiError('x', 409))).toBe(true)
    expect(isConflictError(new ApiError('x', 400))).toBe(false)
    expect(isConflictError(new Error('x'))).toBe(false)
    expect(actionErrorNeedsRefetch(new ApiError('x', 409))).toBe(true)
    expect(actionErrorNeedsRefetch(new ApiError('x', 403))).toBe(true)
    expect(actionErrorNeedsRefetch(new ApiError('x', 500))).toBe(false)
    expect(actionErrorNeedsRefetch(null)).toBe(false)
  })
})
