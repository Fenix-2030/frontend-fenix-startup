import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, apiPost, getApiBaseUrl } from './api'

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
    expect(fetchMock).toHaveBeenCalledWith(url, {
      signal: undefined,
      headers: { Accept: 'application/json' },
    })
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

    await expect(apiGet('/health', controller.signal)).rejects.toBeInstanceOf(TypeError)
  })

  it('lanza ApiError con el mensaje cuando fetch rechaza con Error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(apiGet('/health')).rejects.toThrow('Failed to fetch')
  })

  it('lanza ApiError con el texto cuando fetch rechaza con string', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('boom'))

    await expect(apiGet('/health')).rejects.toThrow('boom')
  })

  it('lanza ApiError genérico cuando fetch rechaza con valor desconocido', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue({}))

    await expect(apiGet('/health')).rejects.toThrow('Error desconocido')
  })

  it('lanza ApiError cuando la respuesta no es JSON válido', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => 'no es json',
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).rejects.toThrow('Unexpected token')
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
