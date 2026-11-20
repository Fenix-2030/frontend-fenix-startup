import { describe, expect, it } from 'vitest'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../../services/api'
import type { Attendance, AttendancePlayer } from '../../services/attendance'
import type { MatchClosure } from '../../services/matches'
import { makeMatchDetail } from '../../test/matches-fixtures'
import {
  LOAD_ERROR,
  SAVE_ERROR,
  attendanceAvailable,
  hasChanges,
  initialMarks,
  liveCounts,
  loadFailure,
  marksPayload,
  matchLine,
  parseAttendance,
  playerInitials,
  readOnlyMark,
  roleLabel,
  saveFailure,
  savedCounts,
  teamChoices,
} from './asistencia'

const players: AttendancePlayer[] = [
  { userId: 'u1', name: 'Maikol', role: 'titular', attended: true },
  { userId: 'u2', name: 'Seba', role: 'banca', attended: false },
  { userId: 'u3', name: 'Nico', role: null, attended: null },
]

const attendance = (over: Partial<Attendance> = {}): Attendance => ({
  teamId: 'team-1',
  canEdit: true,
  saved: true,
  players,
  counts: { attended: 1, missed: 1 },
  ...over,
})

const apiError = (status: number, code?: string) => new ApiError('mensaje del servidor', status, [], 'http', code)

describe('asistencia · textos', () => {
  it('rol: Titular, Banca o nada sin convocatoria', () => {
    expect(roleLabel('titular')).toBe('Titular')
    expect(roleLabel('banca')).toBe('Banca')
    expect(roleLabel(null)).toBeNull()
  })

  it('iniciales de la ficha', () => {
    expect(playerInitials('Ana Pérez')).toBe('AP')
    expect(playerInitials('seba')).toBe('SE')
    expect(playerInitials('   ')).toBe('?')
  })

  it('marca en solo lectura', () => {
    expect(readOnlyMark(true)).toBe('Llegó')
    expect(readOnlyMark(false)).toBe('Faltó')
    expect(readOnlyMark(null)).toBe('Sin marcar')
  })
})

describe('asistencia · parseAttendance', () => {
  it('acepta la forma del contrato', () => {
    expect(parseAttendance(attendance())).toEqual(attendance())
  })

  it('sin counts legibles los calcula desde la lista; canEdit/saved ausentes = false', () => {
    const parsed = parseAttendance({ teamId: 't', players, counts: { attended: -1, missed: 'x' } })
    expect(parsed).toEqual({ teamId: 't', canEdit: false, saved: false, players, counts: { attended: 1, missed: 1 } })
    expect(parseAttendance({ teamId: 't', players: [] })?.counts).toEqual({ attended: 0, missed: 0 })
  })

  it('nombre vacío pasa a "Jugador"', () => {
    expect(parseAttendance({ ...attendance(), players: [{ userId: 'u', name: ' ', role: null, attended: null }] })?.players[0].name).toBe('Jugador')
  })

  it.each([
    ['null', null],
    ['texto', 'hola'],
    ['sin teamId', { players }],
    ['players no es lista', { teamId: 't', players: {} }],
    ['jugador sin userId', { teamId: 't', players: [{ name: 'A', role: null, attended: null }] }],
    ['rol desconocido', { teamId: 't', players: [{ userId: 'u', name: 'A', role: 'arquero', attended: null }] }],
    ['attended no booleano', { teamId: 't', players: [{ userId: 'u', name: 'A', role: null, attended: 'si' }] }],
    ['jugador null', { teamId: 't', players: [null] }],
  ])('rechaza una forma inesperada: %s', (_label, raw) => {
    expect(parseAttendance(raw)).toBeNull()
  })
})

describe('asistencia · conteos y marcas', () => {
  it('lo guardado: los sin marcar no cuentan', () => {
    expect(savedCounts(players)).toEqual({ attended: 1, missed: 1 })
  })

  it('marcas iniciales: solo `true` queda marcado', () => {
    expect(initialMarks(players)).toEqual({ u1: true, u2: false, u3: false })
  })

  it('en vivo: toda casilla vacía cuenta como faltó', () => {
    expect(liveCounts(players, { u1: true, u2: false, u3: false })).toEqual({ attended: 1, missed: 2 })
    expect(liveCounts(players, { u1: true, u2: true, u3: true })).toEqual({ attended: 3, missed: 0 })
  })

  it('cuerpo del PUT: la lista completa en booleanos', () => {
    expect(marksPayload(players, { u1: true })).toEqual([
      { userId: 'u1', attended: true },
      { userId: 'u2', attended: false },
      { userId: 'u3', attended: false },
    ])
  })

  it('cambios pendientes', () => {
    expect(hasChanges(attendance({ saved: false }), initialMarks(players))).toBe(true)
    const saved = attendance({ players: players.slice(0, 2) })
    expect(hasChanges(saved, { u1: true, u2: false })).toBe(false)
    expect(hasChanges(saved, { u1: false, u2: false })).toBe(true)
  })
})

describe('asistencia · errores', () => {
  it('carga: 409 ATTENDANCE_NOT_AVAILABLE, 400 TEAM_REQUIRED, 404 y red', () => {
    expect(loadFailure(apiError(409, 'ATTENDANCE_NOT_AVAILABLE'))).toEqual({ kind: 'not-available' })
    expect(loadFailure(apiError(400, 'TEAM_REQUIRED'))).toEqual({ kind: 'team-required' })
    expect(loadFailure(apiError(404))).toEqual({ kind: 'error', message: 'No encontramos la asistencia de este partido.', notFound: true })
    expect(loadFailure(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))).toEqual({ kind: 'error', message: NETWORK_ERROR_MESSAGE, notFound: false })
    expect(loadFailure(new TypeError('boom'))).toEqual({ kind: 'error', message: LOAD_ERROR, notFound: false })
    // Un 409 con otro código no es "no disponible".
    expect(loadFailure(apiError(409, 'OTRO')).kind).toBe('error')
  })

  it('guardado: cada código con su salida', () => {
    expect(saveFailure(apiError(409, 'ATTENDANCE_NOT_AVAILABLE'))).toEqual({ kind: 'not-available' })
    expect(saveFailure(apiError(400, 'TEAM_REQUIRED'))).toEqual({ kind: 'team-required' })
    expect(saveFailure(apiError(422, 'NOT_IN_LIST'))).toMatchObject({ kind: 'notice', refetch: true })
    expect(saveFailure(apiError(403, 'NOT_CAPTAIN'))).toMatchObject({ kind: 'notice', refetch: true })
    expect(saveFailure(apiError(404))).toMatchObject({ kind: 'notice', refetch: false })
    expect(saveFailure(new Error('x'))).toEqual({ kind: 'notice', message: SAVE_ERROR, refetch: false })
  })
})

describe('asistencia · partido', () => {
  const closure = (over: Partial<MatchClosure>): MatchClosure => ({ status: 'PENDING', myReport: null, rivalReport: null, result: null, ...over })

  it('línea del encabezado con resultado confirmado o con "vs"', () => {
    const played = makeMatchDetail({ startAt: '2026-11-14T21:00:00.000Z', closure: closure({ status: 'PLAYED', result: { home: 3, away: 2 } }) })
    expect(matchLine(played)).toBe('Halcones 3 – 2 Leones · sábado 14 de noviembre')
    expect(matchLine(makeMatchDetail({ startAt: '2026-11-14T21:00:00.000Z' }))).toBe('Halcones vs Leones · sábado 14 de noviembre')
    expect(matchLine(makeMatchDetail({ startAt: '2026-11-14T21:00:00.000Z', teams: [] }))).toBe('sábado 14 de noviembre')
    expect(matchLine(null)).toBeNull()
  })

  it('equipos para elegir', () => {
    expect(teamChoices(makeMatchDetail())).toEqual([
      { id: 'team-1', name: 'Halcones' },
      { id: 'team-2', name: 'Leones' },
    ])
    expect(teamChoices(null)).toEqual([])
  })

  it('acceso: con cierre y salvo "no se jugó"', () => {
    expect(attendanceAvailable({ closure: closure({}) })).toBe(true)
    expect(attendanceAvailable({ closure: closure({ status: 'PLAYED', result: { home: 1, away: 0 } }) })).toBe(true)
    expect(attendanceAvailable({ closure: closure({ status: 'NOT_PLAYED' }) })).toBe(false)
    expect(attendanceAvailable({ closure: null })).toBe(false)
    expect(attendanceAvailable({})).toBe(false)
  })
})
