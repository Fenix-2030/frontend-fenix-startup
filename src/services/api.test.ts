import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  INVALID_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  getApiBaseUrl,
  httpErrorMessage,
} from './api'
import {
  expireSession,
  registerSessionRefresh,
  setSessionAccessToken,
  subscribeSessionExpired,
} from './session'

describe('getApiBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('devuelve la URL base sin slash final', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.fenix.example/')
    expect(getApiBaseUrl()).toBe('https://api.fenix.example')
  })

  it('lanza ApiError si VITE_API_URL no está configurada', () => {
    vi.stubEnv('VITE_API_URL', '')
    expect(() => getApiBaseUrl()).toThrow(ApiError)
    expect(() => getApiBaseUrl()).toThrow(expect.objectContaining({ kind: 'config' }))
  })
})

describe('apiGet', () => {
  const url = 'https://api.fenix.example/health'

  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', 'https://api.fenix.example')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('devuelve el JSON parseado cuando la petición es exitosa', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ status: 'ok' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await apiGet<{ status: string }>('/health')

    expect(data).toEqual({ status: 'ok' })
    expect(fetchMock).toHaveBeenCalledWith(
      url,
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json' },
      }),
    )
  })

  it('agrega la barra inicial al path si falta', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '{}',
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiGet('health')

    expect(fetchMock).toHaveBeenCalledWith(url, expect.anything())
  })

  it('lanza ApiError con el status cuando la respuesta no es ok', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).rejects.toMatchObject({ name: 'ApiError', status: 503 })
  })

  it('usa el message del body de error cuando viene JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      json: async () => ({ message: 'El campo nombre es obligatorio' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: 'El campo nombre es obligatorio',
    })
  })

  it('devuelve undefined para respuestas 204 sin body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      statusText: 'No Content',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).resolves.toBeUndefined()
  })

  it('devuelve undefined para 200 con body vacío', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).resolves.toBeUndefined()
  })

  it('re-lanza el AbortError tal cual (no lo envuelve en ApiError)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError')),
    )

    await expect(apiGet('/health')).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiGet('/health')).rejects.not.toBeInstanceOf(ApiError)
  })

  it('re-lanza el error original cuando la señal ya está abortada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const controller = new AbortController()
    controller.abort()

    await expect(apiGet('/health', { signal: controller.signal })).rejects.toBeInstanceOf(TypeError)
  })

  it.each([
    ['Chrome', 'Failed to fetch'],
    ['Firefox', 'NetworkError when attempting to fetch resource.'],
    ['Safari', 'Load failed'],
  ])('TypeError de red (%s) → ApiError de red con mensaje en español', async (_browser, raw) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError(raw)))

    const error = await apiGet('/health').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'network', status: 0, message: NETWORK_ERROR_MESSAGE, errors: [] })
    expect((error as ApiError).isNetworkError).toBe(true)
    expect((error as ApiError).message).not.toContain(raw)
  })

  it('cualquier otro rechazo de fetch (string / valor raro) también es error de red', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce('boom').mockRejectedValueOnce({}))

    await expect(apiGet('/health')).rejects.toMatchObject({ kind: 'network', message: NETWORK_ERROR_MESSAGE })
    await expect(apiGet('/health')).rejects.toMatchObject({ kind: 'network', message: NETWORK_ERROR_MESSAGE })
  })

  it('502 con HTML del proxy → ApiError con status y mensaje amigable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: async () => JSON.parse('<html><body>502 Bad Gateway</body></html>') as unknown,
      }),
    )

    const error = await apiGet('/health').catch((caught: unknown) => caught)

    expect(error).toMatchObject({ name: 'ApiError', kind: 'http', status: 502, message: httpErrorMessage(502) })
    expect((error as ApiError).message).toBe(
      'El servidor no respondió correctamente (código 502). Intenta de nuevo en unos minutos.',
    )
    expect((error as ApiError).isNetworkError).toBe(false)
  })

  it('error HTTP con JSON sin message usa el mensaje amigable con el código', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: 'Internal Server Error', json: async () => ({}) }),
    )

    await expect(apiGet('/health')).rejects.toMatchObject({ status: 500, message: httpErrorMessage(500) })
  })

  it('503 con message JSON conserva el mensaje del servidor', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => ({ status: 'error', message: 'Servicio en mantenimiento' }),
      }),
    )

    await expect(apiGet('/health')).rejects.toMatchObject({ status: 503, message: 'Servicio en mantenimiento' })
  })

  it('respuesta exitosa que no es JSON válido → ApiError de parseo sin texto crudo del parser', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '<html>no es json</html>',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).rejects.toMatchObject({
      kind: 'parse',
      status: 200,
      message: INVALID_RESPONSE_MESSAGE,
    })
  })
})

describe('apiPost', () => {
  const baseUrl = 'https://api.fenix.example'

  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', baseUrl)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('envía POST con Content-Type JSON y parsea la respuesta exitosa', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ status: 'success', data: { id: 1 } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const body = { email: 'ana@example.com', password: 'password123' }
    const data = await apiPost<{ status: string; data: { id: number } }>('/api/auth/login', body)

    expect(data).toEqual({ status: 'success', data: { id: 1 } })
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/auth/login`,
      expect.objectContaining({
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
  })

  it('usa credentials include cuando se indica (refresh viaja en cookie httpOnly)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ status: 'success', data: { accessToken: 'at' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiPost('/api/auth/refresh', undefined, { credentials: 'include' })

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/auth/refresh`,
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it('no envía Content-Type ni body cuando no hay payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      statusText: 'No Content',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiPost('/api/auth/logout')

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/auth/logout`,
      expect.objectContaining({
        headers: { Accept: 'application/json' },
        body: undefined,
      }),
    )
  })

  it('SCRUM-198: expone el código de máquina del error (del body o de errors[]); sin código queda undefined', async () => {
    const respond = (body: unknown) =>
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => body }))

    respond({ status: 'error', message: 'Aún no termina', code: 'MATCH_NOT_FINISHED' })
    await expect(apiPost('/api/x', {})).rejects.toMatchObject({ status: 409, code: 'MATCH_NOT_FINISHED', kind: 'http' })

    respond({ status: 'error', message: 'Cerrado', errors: [{ field: 'match', message: 'Cerrado', code: 'MATCH_ALREADY_CLOSED' }] })
    await expect(apiPost('/api/x', {})).rejects.toMatchObject({ code: 'MATCH_ALREADY_CLOSED' })

    respond({ status: 'error', message: 'Conflicto', code: '' })
    const error = await apiPost('/api/x', {}).catch((err: unknown) => err)
    expect((error as { code?: string }).code).toBeUndefined()
  })

  it('lanza ApiError con errors[] cuando el 400 trae errores por campo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        status: 'error',
        message: 'Datos de registro inválidos',
        errors: [{ field: 'email', message: 'El email es inválido' }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiPost('/api/auth/register', {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'Datos de registro inválidos',
      errors: [{ field: 'email', message: 'El email es inválido' }],
    })
  })

  it('usa el message del body de error cuando viene JSON sin errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ status: 'error', message: 'Credenciales inválidas' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiPost('/api/auth/login', {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Credenciales inválidas',
      errors: [],
    })
  })

  it('devuelve undefined para respuestas 204 sin body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      statusText: 'No Content',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiPost('/api/auth/logout')).resolves.toBeUndefined()
  })

  it('lanza ApiError cuando fetch rechaza por red', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(apiPost('/api/auth/login', {})).rejects.toBeInstanceOf(ApiError)
  })

  it('re-lanza el AbortError tal cual', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The user aborted a request.', 'AbortError')),
    )
    const controller = new AbortController()

    await expect(apiPost('/api/auth/login', {}, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
})

describe('authToken (endpoints protegidos)', () => {
  const baseUrl = 'https://api.fenix.example'

  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', baseUrl)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('envía Authorization Bearer cuando se pasa authToken', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ status: 'success', data: { teams: [] } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiGet('/api/teams', { authToken: 'at-123' })

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/teams`,
      expect.objectContaining({
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer at-123' },
      }),
    )
  })

  it('no envía Authorization si authToken es vacío', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '{}',
    })
    vi.stubGlobal('fetch', fetchMock)

    await apiGet('/api/teams', { authToken: '' })

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/teams`,
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })
})

describe('apiPatch', () => {
  const baseUrl = 'https://api.fenix.example'

  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', baseUrl)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('envía PATCH con body JSON y authToken', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ status: 'success', data: { id: 't-1' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const body = { name: 'Nuevo nombre' }
    const data = await apiPatch<{ status: string; data: { id: string } }>('/api/teams/t-1', body, {
      authToken: 'at-1',
    })

    expect(data).toEqual({ status: 'success', data: { id: 't-1' } })
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/teams/t-1`,
      expect.objectContaining({
        method: 'PATCH',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: 'Bearer at-1',
        },
        body: JSON.stringify(body),
      }),
    )
  })

  it('lanza ApiError con el message del body en errores', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        json: async () => ({ status: 'error', message: 'Solo el capitán puede realizar esta acción' }),
      }),
    )

    await expect(apiPatch('/api/teams/t-1', { name: 'X' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Solo el capitán puede realizar esta acción',
    })
  })
})

describe('apiDelete', () => {
  const baseUrl = 'https://api.fenix.example'

  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', baseUrl)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('envía DELETE y resuelve undefined en 204 sin body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      statusText: 'No Content',
      text: async () => '',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiDelete('/api/teams/t-1', { authToken: 'at-1' })).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/teams/t-1`,
      expect.objectContaining({
        method: 'DELETE',
        headers: { Accept: 'application/json', Authorization: 'Bearer at-1' },
        body: undefined,
      }),
    )
  })

  it('lanza ApiError con el message del body en errores', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: async () => ({ status: 'error', message: 'Transfiere la capitanía o elimina el equipo' }),
      }),
    )

    await expect(apiDelete('/api/teams/t-1/members/usr-1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Transfiere la capitanía o elimina el equipo',
    })
  })

  describe('renovación automática de sesión', () => {
    const baseUrl = 'https://api.fenix.example'
    let unregisterRefresh: (() => void) | undefined
    let unsubscribeExpired: (() => void) | undefined

    beforeEach(() => {
      vi.stubEnv('VITE_API_URL', baseUrl)
      setSessionAccessToken('at-expired')
    })

    afterEach(() => {
      unregisterRefresh?.()
      unsubscribeExpired?.()
      unregisterRefresh = undefined
      unsubscribeExpired = undefined
      expireSession()
      setSessionAccessToken(null)
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    })

    it('renueva y reintenta una mutación una sola vez; refresh usa cookie y no entra en recursión', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 401,
          json: async () => ({ message: 'Sesión inválida o expirada' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'success', data: { accessToken: 'at-renewed' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          text: async () => JSON.stringify({ status: 'success', data: { id: 'match-1' } }),
        })
      vi.stubGlobal('fetch', fetchMock)
      unregisterRefresh = registerSessionRefresh(async () => {
        const envelope = await apiPost<{ data: { accessToken: string } }>(
          '/api/auth/refresh',
          undefined,
          { credentials: 'include' },
        )
        return envelope.data.accessToken
      })

      await expect(
        apiPost<{ data: { id: string } }>('/api/matches', { name: 'Partido' }, { authToken: 'at-expired' }),
      ).resolves.toEqual({ status: 'success', data: { id: 'match-1' } })

      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        `${baseUrl}/api/matches`,
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer at-expired' }) }),
      )
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        `${baseUrl}/api/auth/refresh`,
        expect.objectContaining({ credentials: 'include', headers: { Accept: 'application/json' } }),
      )
      expect(fetchMock).toHaveBeenNthCalledWith(
        3,
        `${baseUrl}/api/matches`,
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ Authorization: 'Bearer at-renewed' }),
          body: JSON.stringify({ name: 'Partido' }),
        }),
      )
    })

    it('comparte una única renovación cuando varias peticiones reciben 401 al mismo tiempo', async () => {
      const unauthorized = {
        ok: false,
        status: 401,
        json: async () => ({ message: 'Sesión inválida o expirada' }),
      }
      const success = {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'success', data: [] }),
      }
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(unauthorized)
        .mockResolvedValueOnce(unauthorized)
        .mockResolvedValueOnce(success)
        .mockResolvedValueOnce(success)
      vi.stubGlobal('fetch', fetchMock)
      const refresh = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
        return 'at-renewed'
      })
      unregisterRefresh = registerSessionRefresh(refresh)

      await Promise.all([
        apiGet('/api/teams', { authToken: 'at-expired' }),
        apiGet('/api/matches', { authToken: 'at-expired' }),
      ])

      expect(refresh).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledTimes(4)
    })

    it('limpia la sesión y no repite el request si el refresh falla', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: 'Sesión inválida o expirada' }),
      })
      vi.stubGlobal('fetch', fetchMock)
      const refresh = vi.fn().mockRejectedValue(new Error('refresh rechazado'))
      unregisterRefresh = registerSessionRefresh(refresh)
      const onExpired = vi.fn()
      unsubscribeExpired = subscribeSessionExpired(onExpired)

      await expect(apiGet('/api/teams', { authToken: 'at-expired' })).rejects.toMatchObject({ status: 401 })

      expect(refresh).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(onExpired).toHaveBeenCalledTimes(1)
    })

    it('no hace una segunda renovación si la petición repetida también devuelve 401', async () => {
      const unauthorized = {
        ok: false,
        status: 401,
        json: async () => ({ message: 'Sesión inválida o expirada' }),
      }
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(unauthorized)
        .mockResolvedValueOnce(unauthorized)
      vi.stubGlobal('fetch', fetchMock)
      const refresh = vi.fn().mockResolvedValue('at-renewed')
      unregisterRefresh = registerSessionRefresh(refresh)
      const onExpired = vi.fn()
      unsubscribeExpired = subscribeSessionExpired(onExpired)

      await expect(apiGet('/api/teams', { authToken: 'at-expired' })).rejects.toMatchObject({ status: 401 })

      expect(refresh).toHaveBeenCalledTimes(1)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(onExpired).toHaveBeenCalledTimes(1)
    })
  })
})
