import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { getAttendance, putAttendance } from './attendance'

const BASE = 'https://api.fenix.example'
const data = { teamId: 'team-1', canEdit: true, saved: false, players: [], counts: { attended: 0, missed: 0 } }

function ok(body: unknown) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) }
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

describe('servicio de asistencia (CONTRATO §5, SCRUM-229)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('GET con Bearer, sin teamId; devuelve `data` del envelope', async () => {
    const fetchMock = mockFetch(ok({ status: 'success', data }))
    await expect(getAttendance('at-1', 'm 1')).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/matches/m%201/attendance`)
    expect(init.method).toBe('GET')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer at-1')
  })

  it('GET con teamId en la query; acepta el cuerpo sin envelope', async () => {
    const fetchMock = mockFetch(ok(data))
    await expect(getAttendance('at-1', 'm-1', 'team-2')).resolves.toEqual(data)
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/matches/m-1/attendance?teamId=team-2`)
  })

  it('PUT con la lista; teamId solo si se eligió', async () => {
    const fetchMock = mockFetch(ok({ status: 'success', data }))
    const players = [{ userId: 'u1', attended: true }]
    await putAttendance('at-1', 'm-1', players)
    expect(lastCall(fetchMock).init.method).toBe('PUT')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ players })
    await putAttendance('at-1', 'm-1', players, 'team-2')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({ teamId: 'team-2', players })
  })

  it('el código del error viaja en errors[0].code', async () => {
    mockFetch({
      ok: false,
      status: 409,
      json: async () => ({ status: 'error', message: 'No disponible', errors: [{ field: 'match', message: 'x', code: 'ATTENDANCE_NOT_AVAILABLE' }] }),
    })
    const error = await getAttendance('at-1', 'm-1').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, code: 'ATTENDANCE_NOT_AVAILABLE' })
  })
})
