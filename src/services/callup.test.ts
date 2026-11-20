import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCallup } from '../test/callup-fixtures'
import { ApiError, INVALID_RESPONSE_MESSAGE } from './api'
import { getCallup, parseCallup, respondCallup, saveCallup } from './callup'

const BASE = 'https://api.fenix.example'

function ok(body: unknown) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) }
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

describe('servicio de convocatoria (CONTRATO gestión deportiva §4, SCRUM-227)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('getCallup: GET con Bearer y signal, sin teamId no agrega query → data', async () => {
    const data = makeCallup()
    const fetchMock = mockFetch(ok({ status: 'success', data }))
    const controller = new AbortController()

    await expect(getCallup('at-1', 'm 1', null, controller.signal)).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/matches/m%201/callup`)
    expect(init.method).toBe('GET')
    expect(init.signal).toBe(controller.signal)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
  })

  it('getCallup con teamId lo manda en la query', async () => {
    const fetchMock = mockFetch(ok({ status: 'success', data: makeCallup() }))

    await getCallup('at-1', 'm-1', 'team-2')
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches/m-1/callup?teamId=team-2`)
  })

  it('saveCallup: PUT con { players } y, si hay, teamId en el cuerpo', async () => {
    const fetchMock = mockFetch(ok({ status: 'success', data: makeCallup() }))
    const players = [{ userId: 'usr-2', role: 'banca' as const }]

    await saveCallup('at-1', 'm-1', players)
    expect(lastCall(fetchMock).init.method).toBe('PUT')
    expect(JSON.parse(String(lastCall(fetchMock).init.body))).toEqual({ players })

    await saveCallup('at-1', 'm-1', players, 'team-1')
    expect(JSON.parse(String(lastCall(fetchMock).init.body))).toEqual({ players, teamId: 'team-1' })
  })

  it('respondCallup: POST /response con { response } y teamId opcional', async () => {
    const fetchMock = mockFetch(ok({ status: 'success', data: makeCallup() }))

    await respondCallup('at-1', 'm-1', 'no_puedo')
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/matches/m-1/callup/response`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ response: 'no_puedo' })

    await respondCallup('at-1', 'm-1', 'voy', 'team-2')
    expect(JSON.parse(String(lastCall(fetchMock).init.body))).toEqual({ response: 'voy', teamId: 'team-2' })
  })

  it('el código de error del BE llega en ApiError.code (TEAM_REQUIRED)', async () => {
    mockFetch(fail(400, { status: 'error', message: 'Falta teamId', errors: [{ field: 'teamId', message: 'x', code: 'TEAM_REQUIRED' }] }))

    const error = await getCallup('at-1', 'm-1').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 400, code: 'TEAM_REQUIRED' })
  })

  it('un 200 sin data es respuesta inválida (no revienta al leer)', async () => {
    mockFetch(ok({ status: 'success' }))

    await expect(getCallup('at-1', 'm-1')).rejects.toMatchObject({ kind: 'parse', message: INVALID_RESPONSE_MESSAGE })
  })

  it('parseCallup normaliza valores raros sin perder lo válido', () => {
    const parsed = parseCallup({
      teamId: 't',
      players: [
        { userId: 'a', name: 'A', role: 'banca', response: 'voy', isCaptain: true, respondedAt: 'x' },
        { userId: 'b', role: 'otro', response: 'quizas' },
        { name: 'sin id' },
        null,
      ],
      counts: { titulares: -1, banca: 2.7 },
      mine: { role: 'banca', response: 'no_puedo' },
      notConvened: [{ userId: 'c', name: 'C' }, { nope: true }],
    })
    expect(parsed.players).toEqual([
      { userId: 'a', name: 'A', isCaptain: true, role: 'banca', response: 'voy', respondedAt: 'x' },
      { userId: 'b', name: '', isCaptain: false, role: 'titular', response: null, respondedAt: null },
    ])
    expect(parsed.counts).toEqual({ titulares: 0, banca: 2, voy: 0, noPuedo: 0, sinResponder: 0 })
    expect(parsed.mine).toEqual({ role: 'banca', response: 'no_puedo' })
    expect(parsed.notConvened).toEqual([{ userId: 'c', name: 'C' }])
    expect(parsed).toMatchObject({ teamName: '', canEdit: false, closed: false })
    expect(parseCallup({ teamId: 't', players: [], counts: null, mine: null, notConvened: null })).toMatchObject({
      mine: null,
      notConvened: null,
    })
  })
})
