import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { getMe, updateMyComunas } from './users'

const BASE = 'https://api.fenix.example'
const me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [{ id: 'nunoa', nombre: 'Ñuñoa' }],
}

function okResponse(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

describe('servicio de usuarios (/api/users/me)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('getMe: GET /api/users/me con Bearer y devuelve data.user', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: 'success', data: { user: me } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMe('at-1')).resolves.toEqual(me)
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/users/me`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
      }),
    )
  })

  it('updateMyComunas: PUT /api/users/me/comunas con {comunaIds} y devuelve data.user', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: 'success', data: { user: me } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateMyComunas('at-1', ['nunoa'])).resolves.toEqual(me)
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/users/me/comunas`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ comunaIds: ['nunoa'] }),
        headers: expect.objectContaining({ Authorization: 'Bearer at-1', 'Content-Type': 'application/json' }),
      }),
    )
  })

  it('updateMyComunas: un 400 expone errors[comunaIds] en el ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        status: 'error',
        message: 'Datos inválidos',
        errors: [{ field: 'comunaIds', message: 'Elige entre 1 y 5 comunas' }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const error = await updateMyComunas('at-1', []).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).errors).toEqual([{ field: 'comunaIds', message: 'Elige entre 1 y 5 comunas' }])
  })
})
