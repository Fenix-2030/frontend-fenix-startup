import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  acceptMatch,
  cancelMatch,
  createMatch,
  getHeadToHead,
  getMatch,
  listMatches,
  putMatchResult,
  rejectMatch,
} from './matches'
import { listRivals } from './teams'
import { listVenues } from './venues'

const BASE = 'https://api.fenix.example'
const detail = { id: 'm 1', status: 'propuesto' }

function ok(status: number, body: unknown) {
  return { ok: true, status, text: async () => (status === 204 ? '' : JSON.stringify(body)) }
}

function fail(status: number, body: unknown) {
  return { ok: false, status, json: async () => body }
}

function mockFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function lastCall(fetchMock: ReturnType<typeof vi.fn>): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit]
  return { url, init }
}

describe('servicio de partidos (contrato /api/matches)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('createMatch: POST /api/matches con el payload y Bearer → data', async () => {
    const fetchMock = mockFetch(ok(201, { status: 'success', data: detail }))
    const payload = {
      sport: 'futbol' as const,
      venueId: 'v-1',
      startAt: '2030-10-26T21:00:00.000Z',
      endAt: '2030-10-26T22:30:00.000Z',
      proposerTeamId: 'team-1',
      rivalTeamId: 'team-2',
    }
    await expect(createMatch('at-1', payload)).resolves.toEqual(detail)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/matches`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual(payload)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
  })

  it('listMatches: arma scope/status/limit/offset y pasa el signal', async () => {
    const data = { matches: [], total: 0, limit: 20, offset: 0 }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))
    const controller = new AbortController()
    await expect(
      listMatches('at-1', { scope: 'received', status: 'propuesto', limit: 1, offset: 0 }, controller.signal),
    ).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/matches?scope=received&status=propuesto&limit=1&offset=0`)
    expect(init.signal).toBe(controller.signal)
  })

  it('listMatches: envía from (ISO) junto a scope y limit; sin from la URL no lo lleva', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { matches: [], total: 0, limit: 50, offset: 0 } }))
    await listMatches('at-1', { scope: 'all', from: '2030-10-26T21:00:00.000Z', limit: 50 })
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches?scope=all&from=2030-10-26T21%3A00%3A00.000Z&limit=50`)
    await listMatches('at-1', { scope: 'received', status: 'propuesto', limit: 1 })
    expect(lastCall(fetchMock).url).not.toContain('from=')
  })

  it('listMatches sin parámetros no agrega query string', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { matches: [], total: 0, limit: 20, offset: 0 } }))
    await listMatches('at-1', {})
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches`)
  })

  it('getMatch entrega cancellation del detalle (SCRUM-19) tal cual', async () => {
    const cancelled = {
      ...detail,
      status: 'cancelado',
      cancellation: { byTeamSide: 'rival', at: '2030-10-26T12:00:00.000Z', late: true },
    }
    mockFetch(ok(200, { status: 'success', data: cancelled }))
    await expect(getMatch('at-1', 'm-1')).resolves.toMatchObject({
      cancellation: { byTeamSide: 'rival', at: '2030-10-26T12:00:00.000Z', late: true },
    })
  })

  it('getMatch codifica el id', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: detail }))
    await expect(getMatch('at-1', 'm 1/x')).resolves.toEqual(detail)
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches/m%201%2Fx`)
  })

  it('acceptMatch y rejectMatch: POST a /accept y /reject → MatchDetail', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: detail }))
    await expect(acceptMatch('at-1', 'm-1')).resolves.toEqual(detail)
    expect(lastCall(fetchMock)).toMatchObject({ url: `${BASE}/api/matches/m-1/accept`, init: { method: 'POST' } })
    await expect(rejectMatch('at-1', 'm-1')).resolves.toEqual(detail)
    expect(lastCall(fetchMock)).toMatchObject({ url: `${BASE}/api/matches/m-1/reject`, init: { method: 'POST' } })
  })

  it('cancelMatch: DELETE → 204 sin body', async () => {
    const fetchMock = mockFetch(ok(204, null))
    await expect(cancelMatch('at-1', 'm-1')).resolves.toBeUndefined()
    expect(lastCall(fetchMock)).toMatchObject({ url: `${BASE}/api/matches/m-1`, init: { method: 'DELETE' } })
  })

  it('un 409 llega como ApiError con el message del BE', async () => {
    mockFetch(fail(409, { status: 'error', message: 'El partido ya no está pendiente de respuesta' }))
    const error = await acceptMatch('at-1', 'm-1').catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, message: 'El partido ya no está pendiente de respuesta' })
  })

  it('listRivals: omite q vacío o solo espacios', async () => {
    const data = { teams: [], total: 0, limit: 20, offset: 0, teamHasComunas: true }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))
    await expect(listRivals('at-1', 'team-1', { q: '   ', limit: 20, offset: 0 })).resolves.toEqual(data)
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/teams/team-1/rivals?limit=20&offset=0`)
    await listRivals('at-1', 'team-1', { q: ' Leo ' })
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/teams/team-1/rivals?q=Leo`)
    await listRivals('at-1', 'team-1', {})
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/teams/team-1/rivals`)
  })

  it('listVenues: envía forTeamId junto al deporte', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { venues: [], total: 0, limit: 10, offset: 0 } }))
    await listVenues({ forTeamId: 'team-1', sport: 'futbol', limit: 10, offset: 0 }, 'at-1')
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/venues?sport=futbol&forTeamId=team-1&limit=10&offset=0`)
  })

  describe('cierre del partido (SCRUM-198, CONTRATO SCRUM-192 §3)', () => {
    const closure = { status: 'WAITING_RIVAL', myReport: { home: 3, away: 2, notPlayed: false }, rivalReport: null, result: null }

    it('putMatchResult: PUT /api/matches/:id/result con el reporte y Bearer → closure (con envelope)', async () => {
      const fetchMock = mockFetch(ok(200, { status: 'success', data: { closure } }))
      await expect(putMatchResult('at-1', 'm 1', { home: 3, away: 2, notPlayed: false })).resolves.toEqual(closure)
      const { url, init } = lastCall(fetchMock)
      expect(url).toBe(`${BASE}/api/matches/m%201/result`)
      expect(init.method).toBe('PUT')
      expect(JSON.parse(String(init.body))).toEqual({ home: 3, away: 2, notPlayed: false })
      expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
    })

    it('putMatchResult: acepta el body del contrato sin envelope y el reporte "no se jugó"', async () => {
      const fetchMock = mockFetch(ok(200, { closure }))
      await expect(putMatchResult('at-1', 'm-1', { notPlayed: true })).resolves.toEqual(closure)
      expect(JSON.parse(String(lastCall(fetchMock).init.body))).toEqual({ notPlayed: true })
    })

    it.each(['MATCH_NOT_CONFIRMED', 'MATCH_NOT_FINISHED', 'MATCH_ALREADY_CLOSED'])(
      'putMatchResult: 409 %s llega como ApiError con su código',
      async (code) => {
        mockFetch(fail(409, { status: 'error', message: 'Conflicto', code }))
        const error = await putMatchResult('at-1', 'm-1', { notPlayed: true }).catch((err: unknown) => err)
        expect(error).toBeInstanceOf(ApiError)
        expect(error).toMatchObject({ status: 409, code })
      },
    )

    it('getHeadToHead: GET /api/matches/head-to-head?teamA=&teamB= con signal → data', async () => {
      const data = { teamAWins: 3, teamBWins: 1, draws: 0, played: 4 }
      const fetchMock = mockFetch(ok(200, { status: 'success', data }))
      const controller = new AbortController()
      await expect(getHeadToHead('at-1', 'team 1', 'team-2', controller.signal)).resolves.toEqual(data)
      const { url, init } = lastCall(fetchMock)
      expect(url).toBe(`${BASE}/api/matches/head-to-head?teamA=team+1&teamB=team-2`)
      expect(init.signal).toBe(controller.signal)
      mockFetch(ok(200, data))
      await expect(getHeadToHead('at-1', 'a', 'b')).resolves.toEqual(data)
    })

    it('listMatches: pendingResult=true viaja en la query; false no', async () => {
      const fetchMock = mockFetch(ok(200, { status: 'success', data: { matches: [], total: 0, limit: 20, offset: 0 } }))
      await listMatches('at-1', { pendingResult: true })
      expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches?pendingResult=true`)
      await listMatches('at-1', { pendingResult: false })
      expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches`)
    })
  })
})
