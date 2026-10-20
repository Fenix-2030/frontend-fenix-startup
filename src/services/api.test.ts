import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, getApiBaseUrl } from './api'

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
      json: async () => ({ status: 'ok' }),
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
      json: async () => ({}),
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
      json: async () => {
        throw new SyntaxError('Unexpected token')
      },
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiGet('/health')).rejects.toThrow('Unexpected token')
  })
})
