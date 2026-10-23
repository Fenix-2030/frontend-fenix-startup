import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  getCachedComunas,
  getComunas,
  normalizeComunaText,
  resetComunasCache,
  sameComunaIds,
} from './comunas'

const BASE = 'https://api.fenix.example'
const catalog = [
  { id: 'nunoa', nombre: 'Ñuñoa' },
  { id: 'providencia', nombre: 'Providencia' },
]

function okResponse(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

describe('servicio de comunas (GET /api/comunas, caché de módulo)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
    resetComunasCache()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('pide el catálogo público (sin Authorization) y devuelve data.comunas', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: 'success', data: { comunas: catalog } }))
    vi.stubGlobal('fetch', fetchMock)

    expect(getCachedComunas()).toBeNull()
    await expect(getComunas()).resolves.toEqual(catalog)

    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/api/comunas`, expect.objectContaining({ method: 'GET' }))
    const headers = (fetchMock.mock.calls[0][1] as { headers: Record<string, string> }).headers
    expect(headers).not.toHaveProperty('Authorization')
    expect(getCachedComunas()).toEqual(catalog)
  })

  it('cachea para toda la sesión y comparte el pedido en vuelo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ status: 'success', data: { comunas: catalog } }))
    vi.stubGlobal('fetch', fetchMock)

    const [a, b] = await Promise.all([getComunas(), getComunas()])
    await getComunas()

    expect(a).toEqual(catalog)
    expect(b).toBe(a)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('un fallo no queda cacheado: el siguiente pedido reintenta', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okResponse({ status: 'success', data: { comunas: catalog } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getComunas()).rejects.toBeInstanceOf(ApiError)
    expect(getCachedComunas()).toBeNull()
    await expect(getComunas()).resolves.toEqual(catalog)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('utilidades de comunas', () => {
  it('normalizeComunaText quita tildes, ñ y mayúsculas', () => {
    expect(normalizeComunaText('Ñuñoa')).toBe('nunoa')
    expect(normalizeComunaText('  Peñalolén ')).toBe('penalolen')
    expect(normalizeComunaText('MAIPÚ')).toBe('maipu')
  })

  it('sameComunaIds compara conjuntos sin importar el orden', () => {
    expect(sameComunaIds(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameComunaIds(['a'], ['a', 'b'])).toBe(false)
    expect(sameComunaIds(['a', 'b'], ['a', 'c'])).toBe(false)
    expect(sameComunaIds([], [])).toBe(true)
  })
})
