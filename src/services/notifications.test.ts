import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, INVALID_RESPONSE_MESSAGE } from './api'
import { getUnreadCount, listNotifications, markNotificationsRead } from './notifications'
import { getPost } from './posts'

const BASE = 'https://api.fenix.example'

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

describe('servicio de notificaciones (contrato SCRUM-192 §2)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('listNotifications: GET con category, limit y cursor, Bearer y signal → data', async () => {
    const data = { items: [], nextCursor: 'abc' }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))
    const controller = new AbortController()

    await expect(
      listNotifications('at-1', { category: 'partidos', limit: 20, cursor: 'c_1' }, controller.signal),
    ).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/notifications?category=partidos&limit=20&cursor=c_1`)
    expect(init.method).toBe('GET')
    expect(init.signal).toBe(controller.signal)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
  })

  it('listNotifications sin parámetros no agrega query (ni cursor nulo)', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { items: [], nextCursor: null } }))

    await listNotifications('at-1', { cursor: null })
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/notifications`)
  })

  it('getUnreadCount: GET /api/notifications/unread-count → data', async () => {
    const data = { total: 3, byCategory: { partidos: 2, muro: 1, equipo: 0 } }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))

    await expect(getUnreadCount('at-1')).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/notifications/unread-count`)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
  })

  it('getUnreadCount: un 404 (backend sin desplegar) rechaza con ApiError 404', async () => {
    mockFetch(fail(404, { status: 'error', message: 'Not found' }))

    await expect(getUnreadCount('at-1')).rejects.toMatchObject({ status: 404 })
    await expect(getUnreadCount('at-1')).rejects.toBeInstanceOf(ApiError)
  })

  it('markNotificationsRead: POST /read con { ids } → 204', async () => {
    const fetchMock = mockFetch(ok(204, undefined))

    await expect(markNotificationsRead('at-1', ['n-1', 'n-2'])).resolves.toBeUndefined()
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/notifications/read`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ ids: ['n-1', 'n-2'] })
  })

  it('markNotificationsRead sin ids manda {} (todas)', async () => {
    const fetchMock = mockFetch(ok(204, undefined))

    await markNotificationsRead('at-1')
    expect(JSON.parse(lastCall(fetchMock).init.body as string)).toEqual({})
  })

  it('markNotificationsRead con ids vacío NO llama (el backend no marcaría nada y sin ids marcaría todas)', async () => {
    const fetchMock = mockFetch(ok(204, undefined))

    await expect(markNotificationsRead('at-1', [])).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('markNotificationsRead reparte de a 100 ids por llamada (tope del backend)', async () => {
    const fetchMock = mockFetch(ok(204, undefined))
    const ids = Array.from({ length: 230 }, (_, index) => `n-${index}`)

    await markNotificationsRead('at-1', ids)
    const sizes = fetchMock.mock.calls.map(([, init]) => (JSON.parse((init as RequestInit).body as string) as { ids: string[] }).ids.length)
    expect(sizes).toEqual([100, 100, 30])
  })

  it.each([
    ['sin envoltorio (cuerpo pelado)', { total: 3, byCategory: { partidos: 2, muro: 1, equipo: 0 } }],
    ['data nulo', { status: 'success', data: null }],
    ['total que no es número', { status: 'success', data: { total: '3' } }],
    ['cuerpo vacío', undefined],
  ])('getUnreadCount: un 200 con forma inesperada (%s) rechaza con ApiError, no revienta', async (_name, body) => {
    mockFetch(body === undefined ? { ok: true, status: 200, text: async () => '' } : ok(200, body))

    await expect(getUnreadCount('at-1')).rejects.toMatchObject({ kind: 'parse', message: INVALID_RESPONSE_MESSAGE })
  })

  it('getUnreadCount normaliza categorías faltantes o inválidas a 0', async () => {
    mockFetch(ok(200, { status: 'success', data: { total: 2.9, byCategory: { partidos: 2, muro: -1, equipo: 'x' } } }))
    await expect(getUnreadCount('at-1')).resolves.toEqual({ total: 2, byCategory: { partidos: 2, muro: 0, equipo: 0 } })

    mockFetch(ok(200, { status: 'success', data: { total: 1 } }))
    await expect(getUnreadCount('at-1')).resolves.toEqual({ total: 1, byCategory: { partidos: 0, muro: 0, equipo: 0 } })
  })

  it.each([
    ['sin envoltorio', { items: [], nextCursor: null }],
    ['items que no es arreglo', { status: 'success', data: { items: null } }],
    ['cuerpo vacío', undefined],
  ])('listNotifications: un 200 con forma inesperada (%s) rechaza con ApiError', async (_name, body) => {
    mockFetch(body === undefined ? { ok: true, status: 200, text: async () => '' } : ok(200, body))

    await expect(listNotifications('at-1', {})).rejects.toMatchObject({ kind: 'parse' })
  })

  it('listNotifications descarta ítems sin id y normaliza un cursor vacío o ausente a null', async () => {
    mockFetch(ok(200, { status: 'success', data: { items: [{ id: 'n-1' }, null, { type: 'X' }], nextCursor: '' } }))
    await expect(listNotifications('at-1', {})).resolves.toEqual({ items: [{ id: 'n-1' }], nextCursor: null })

    mockFetch(ok(200, { status: 'success', data: { items: [] } }))
    await expect(listNotifications('at-1', {})).resolves.toEqual({ items: [], nextCursor: null })
  })

  it('getPost: un 200 sin data rechaza con ApiError', async () => {
    mockFetch(ok(200, { status: 'success' }))
    await expect(getPost('at-1', 'p-1')).rejects.toMatchObject({ kind: 'parse' })
    mockFetch({ ok: true, status: 200, text: async () => '' })
    await expect(getPost('at-1', 'p-1')).rejects.toBeInstanceOf(ApiError)
  })

  it('getPost: GET /api/posts/:postId (id codificado) → data; 404 rechaza', async () => {
    const post = { id: 'p/1', body: 'Hola' }
    const fetchMock = mockFetch(ok(200, { status: 'success', data: post }))
    const controller = new AbortController()

    await expect(getPost('at-1', 'p/1', controller.signal)).resolves.toEqual(post)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/posts/p%2F1`)
    expect(init.method).toBe('GET')
    expect(init.signal).toBe(controller.signal)

    mockFetch(fail(404, { status: 'error', message: 'No existe' }))
    await expect(getPost('at-1', 'p-x')).rejects.toMatchObject({ status: 404 })
  })
})
