import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { getTeamFormation, parseFormation, saveTeamFormation } from './formation'

const BASE = 'https://api.fenix.example'

const saved = {
  format: 'f5',
  base: '2-2',
  updatedAt: '2026-11-20T21:00:00.000Z',
  slots: [
    { index: 0, pos: 'ARQ', x: 6, y: 50, userId: 'usr-1' },
    { index: 1, pos: 'DEF', x: 22, y: 33.33, userId: null },
    { index: 2, pos: 'DEF', x: 22, y: 66.67, userId: null },
    { index: 3, pos: 'DEL', x: 74, y: 33.33, userId: null },
    { index: 4, pos: 'DEL', x: 74, y: 66.67, userId: null },
  ],
}

function okResponse(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

describe('services/formation (SCRUM-203)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('parseFormation: null pasa, forma válida se copia campo a campo, otra forma es ApiError parse', () => {
    expect(parseFormation(null)).toBeNull()
    expect(parseFormation({ ...saved, extra: 1 })).toEqual(saved)
    expect(() => parseFormation({ ...saved, format: 'f6' })).toThrow(ApiError)
    expect(() => parseFormation({ ...saved, slots: [{ index: 0, pos: 'ARQ', x: 120, y: 0, userId: null }] })).toThrow(ApiError)
    expect(() => parseFormation(undefined)).toThrow(ApiError)
  })

  it('GET y PUT usan /api/teams/:teamId/formation con el token', async () => {
    vi.stubEnv('VITE_API_URL', BASE)
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: 'success', data: saved }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getTeamFormation('tok', 'team 1')).resolves.toEqual(saved)
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/teams/team%201/formation`)

    await saveTeamFormation('tok', 'team-1', {
      format: 'f5',
      base: '2-2',
      slots: saved.slots.map(({ x, y, userId }) => ({ x, y, userId })),
    })
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe(`${BASE}/api/teams/team-1/formation`)
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({
      format: 'f5',
      base: '2-2',
      slots: saved.slots.map(({ x, y, userId }) => ({ x, y, userId })),
    })
  })
})
