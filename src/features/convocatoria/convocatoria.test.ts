import { describe, expect, it } from 'vitest'
import { ApiError } from '../../services/api'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import { callupPlayer, makeCallup } from '../../test/callup-fixtures'
import {
  CLOSED_TEXT,
  callupFailure,
  callupWhen,
  confirmedText,
  draftCounts,
  draftFrom,
  draftSelection,
  formatClp,
  isDirty,
  isTeamRequired,
  listNames,
  perPlayerFee,
  placePlayer,
  responseLabel,
  venuePerHour,
  weekdayName,
} from './convocatoria'

describe('convocatoria · borrador del capitán (SCRUM-227 AC3)', () => {
  it('draftFrom copia jugadores y no convocados', () => {
    const draft = draftFrom(makeCallup())
    expect(draft.players.map((player) => player.userId)).toEqual(['usr-1', 'usr-2', 'usr-3', 'usr-4'])
    expect(draft.notConvened).toEqual([{ userId: 'usr-5', name: 'Eli' }])
    expect(draftFrom(makeCallup({ notConvened: null })).notConvened).toEqual([])
  })

  it('mover entre titular y banca conserva la respuesta; quitar lo deja en No convocados', () => {
    const draft = draftFrom(makeCallup())
    const moved = placePlayer(draft, 'usr-2', 'banca')
    expect(moved.players.find((player) => player.userId === 'usr-2')).toMatchObject({ role: 'banca', response: 'voy' })

    const removed = placePlayer(moved, 'usr-2', null)
    expect(removed.players.some((player) => player.userId === 'usr-2')).toBe(false)
    expect(removed.notConvened).toContainEqual({ userId: 'usr-2', name: 'Beto' })
  })

  it('convocar desde No convocados agrega sin respuesta; quitar a alguien de afuera no hace nada', () => {
    const draft = draftFrom(makeCallup())
    const added = placePlayer(draft, 'usr-5', 'banca')
    expect(added.players.at(-1)).toEqual({ userId: 'usr-5', name: 'Eli', isCaptain: false, role: 'banca', response: null })
    expect(added.notConvened).toEqual([])
    expect(placePlayer(draft, 'usr-5', null)).toBe(draft)
    expect(placePlayer(draft, 'nadie', 'titular')).toBe(draft)
  })

  it(`no deja pasar de ${CALLUP_MAX_PLAYERS} convocados`, () => {
    const players = Array.from({ length: CALLUP_MAX_PLAYERS }, (_, index) => callupPlayer({ userId: `u-${index}`, name: `J${index}` }))
    const draft = draftFrom(makeCallup({ players }))
    expect(placePlayer(draft, 'usr-5', 'titular')).toBe(draft)
  })

  it('conteos, cuerpo del PUT y cambios sin guardar', () => {
    const callup = makeCallup()
    const draft = draftFrom(callup)
    expect(draftCounts(draft)).toEqual({ titulares: 3, banca: 1, sinResponder: 1 })
    expect(draftSelection(draft)).toEqual([
      { userId: 'usr-1', role: 'titular' },
      { userId: 'usr-2', role: 'titular' },
      { userId: 'usr-3', role: 'titular' },
      { userId: 'usr-4', role: 'banca' },
    ])
    expect(isDirty(draft, callup)).toBe(false)
    expect(isDirty(placePlayer(draft, 'usr-3', 'banca'), callup)).toBe(true)
    expect(isDirty(placePlayer(draft, 'usr-5', 'banca'), callup)).toBe(true)
  })
})

describe('convocatoria · textos', () => {
  it('respuesta bajo cada ficha', () => {
    expect([responseLabel('voy'), responseLabel('no_puedo'), responseLabel(null)]).toEqual(['Va', 'No puede', 'Sin responder'])
  })

  it('lista de nombres en español', () => {
    expect(listNames([])).toBe('')
    expect(listNames(['Ana'])).toBe('Ana')
    expect(listNames(['Ana', 'Beto'])).toBe('Ana y Beto')
    expect(listNames(['Ana', 'Beto', 'Caro'])).toBe('Ana, Beto y Caro')
  })

  it('"Ya confirmaron N de M" con nombres', () => {
    const players = makeCallup().players
    expect(confirmedText(players)).toBe('Ya confirmaron 2 de 4: Ana y Beto.')
    expect(confirmedText(players.slice(1, 3))).toBe('Ya confirmó 1 de 2: Beto.')
    expect(confirmedText(players.slice(2, 3))).toBe('Nadie ha confirmado todavía (0 de 1).')
  })

  it('día de la semana y cuándo en hora de Chile', () => {
    // 2026-11-21 23:30 UTC = sábado 20:30 en Santiago (UTC−3).
    expect(weekdayName('2026-11-21T23:30:00.000Z')).toBe('sábado')
    expect(weekdayName('no-es-fecha')).toBe('')
    expect(callupWhen('2026-11-21T23:30:00.000Z')).toBe('sáb 21 nov · 20:30')
    expect(callupWhen('x')).toBe('—')
  })
})

describe('convocatoria · cuota por jugador (AC4)', () => {
  it('lee price.perHour de la cancha y nada más', () => {
    expect(venuePerHour({ price: { perHour: 30000, format: null, note: null } })).toBe(30000)
    expect(venuePerHour({ price: null })).toBeNull()
    expect(venuePerHour({})).toBeNull()
    expect(venuePerHour({ price: { perHour: 0 } })).toBeNull()
    expect(venuePerHour({ price: 'x' })).toBeNull()
    expect(venuePerHour(null)).toBeNull()
  })

  it('precio × duración ÷ convocados, redondeado; sin precio o sin convocados no hay cuota', () => {
    const start = '2026-11-21T23:00:00.000Z'
    const end = '2026-11-22T00:30:00.000Z'
    expect(perPlayerFee(30000, start, end, 9)).toBe(5000)
    expect(perPlayerFee(25000, start, end, 7)).toBe(5357)
    expect(perPlayerFee(null, start, end, 9)).toBeNull()
    expect(perPlayerFee(30000, start, end, 0)).toBeNull()
    expect(perPlayerFee(30000, end, start, 9)).toBeNull()
  })

  it('monto con formato chileno', () => {
    expect(formatClp(25000)).toBe('$25.000')
    expect(formatClp(5357)).toBe('$5.357')
  })
})

describe('convocatoria · errores de guardar o responder', () => {
  const apiError = (status: number, code?: string) => new ApiError('mensaje del BE', status, [], 'http', code)

  it('409 CALLUP_CLOSED → solo lectura y releer', () => {
    expect(callupFailure(apiError(409, 'CALLUP_CLOSED'))).toEqual({ message: CLOSED_TEXT, closed: true, refetch: true, teamRequired: false })
  })

  it('400 TEAM_REQUIRED → elegir equipo', () => {
    expect(callupFailure(apiError(400, 'TEAM_REQUIRED')).teamRequired).toBe(true)
    expect(isTeamRequired(apiError(400, 'TEAM_REQUIRED'))).toBe(true)
    expect(isTeamRequired(apiError(400, 'OTRO'))).toBe(false)
    expect(isTeamRequired(new Error('x'))).toBe(false)
  })

  it('NOT_CONVENED, NOT_A_MEMBER, 403 y 404 releen la lista', () => {
    for (const error of [apiError(403, 'NOT_CONVENED'), apiError(422, 'NOT_A_MEMBER'), apiError(403), apiError(404)]) {
      expect(callupFailure(error)).toMatchObject({ refetch: true, closed: false })
    }
  })

  it('otros errores muestran el mensaje y no releen', () => {
    expect(callupFailure(apiError(500))).toEqual({ message: 'mensaje del BE', closed: false, refetch: false, teamRequired: false })
    expect(callupFailure(new TypeError('boom')).message).toBe('Ocurrió un error inesperado. Intenta de nuevo.')
  })
})
