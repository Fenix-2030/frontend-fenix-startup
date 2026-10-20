import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { login, logout, refresh, register } from './auth'

const BASE = 'https://api.fenix.example'

const userFixture = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

function successResponse(status: number, body: unknown) {
  return {
    ok: true,
    status,
    statusText: status === 201 ? 'Created' : 'OK',
    text: async () => JSON.stringify(body),
  }
}

function errorResponse(status: number, body: unknown) {
  return {
    ok: false,
    status,
    statusText: 'Error',
    json: async () => body,
  }
}

describe('cliente auth (contrato /api/auth)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('register: POST con credentials include y devuelve user + accessToken', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(201, { status: 'success', data: { user: userFixture, accessToken: 'at-1' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const payload = { email: 'ana@example.com', password: 'password123', nombre: 'Ana' }
    const data = await register(payload)

    expect(data).toEqual({ user: userFixture, accessToken: 'at-1' })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/auth/register`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify(payload))
  })

  it('login: POST con credentials include y devuelve el mismo shape que register', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: { user: userFixture, accessToken: 'at-2' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const data = await login({ email: 'ana@example.com', password: 'password123' })

    expect(data).toEqual({ user: userFixture, accessToken: 'at-2' })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/auth/login`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
  })

  it('login 401: lanza ApiError con el mensaje único "Credenciales inválidas"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(errorResponse(401, { status: 'error', message: 'Credenciales inválidas' })),
    )

    await expect(login({ email: 'nadie@example.com', password: 'incorrecta1' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Credenciales inválidas',
    })
  })

  it('register 409: lanza ApiError con "El email ya está registrado"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(errorResponse(409, { status: 'error', message: 'El email ya está registrado' })),
    )

    await expect(register({ email: 'ana@example.com', password: 'password123', nombre: 'Ana' })).rejects.toMatchObject(
      {
        name: 'ApiError',
        status: 409,
        message: 'El email ya está registrado',
      },
    )
  })

  it('register 400: expone errors[] por campo en ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        errorResponse(400, {
          status: 'error',
          message: 'Datos de registro inválidos',
          errors: [
            { field: 'email', message: 'El email es inválido' },
            { field: 'password', message: 'La contraseña debe tener entre 8 y 72 bytes' },
          ],
        }),
      ),
    )

    const error = await register({ email: 'mal', password: '123', nombre: 'A' }).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).errors).toEqual([
      { field: 'email', message: 'El email es inválido' },
      { field: 'password', message: 'La contraseña debe tener entre 8 y 72 bytes' },
    ])
  })

  it('refresh: POST sin body con credentials include y devuelve solo el accessToken', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: { accessToken: 'at-fresh' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const data = await refresh()

    expect(data).toEqual({ accessToken: 'at-fresh' })
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/auth/refresh`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
  })

  it('logout: 204 sin body resuelve undefined (idempotente)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      statusText: 'No Content',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(logout()).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/auth/logout`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
  })

  it('error de red: lanza ApiError sin status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(login({ email: 'ana@example.com', password: 'password123' })).rejects.toBeInstanceOf(ApiError)
  })
})
