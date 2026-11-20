import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  cheerPost,
  createComment,
  createPost,
  deleteComment,
  deletePost,
  isOffensiveContent,
  listComments,
  listPosts,
  uncheerPost,
} from './posts'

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

const OFFENSIVE = 'Eso no se publica. Se comenta como en la cancha: con respeto y sin funar a nadie.'

describe('servicio del muro (contrato /api/posts, SCRUM-169 slice 1)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('listPosts: GET /api/posts con filter, limit y cursor, Bearer y signal → data', async () => {
    const data = { items: [], nextCursor: 'abc' }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))
    const controller = new AbortController()

    await expect(listPosts('at-1', { filter: 'team', limit: 20, cursor: 'c_1' }, controller.signal)).resolves.toEqual(data)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/posts?filter=team&limit=20&cursor=c_1`)
    expect(init.method).toBe('GET')
    expect(init.signal).toBe(controller.signal)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer at-1' })
  })

  it('listPosts: sin parámetros no agrega query (cursor null tampoco)', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { items: [], nextCursor: null } }))
    await listPosts('at-1', { cursor: null })
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/posts`)
  })

  it('createPost: POST /api/posts con el payload exacto → 201 PostView', async () => {
    const post = { id: 'p-1' }
    const fetchMock = mockFetch(ok(201, { status: 'success', data: post }))
    const payload = { body: 'Hola', audience: { type: 'team' as const, id: 't-1' }, matchId: 'm-1' }

    await expect(createPost('at-1', payload)).resolves.toEqual(post)
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/posts`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual(payload)
  })

  it('createPost: 422 OFFENSIVE_CONTENT → ApiError con el code (isOffensiveContent)', async () => {
    mockFetch(
      fail(422, {
        status: 'error',
        message: OFFENSIVE,
        errors: [{ field: 'body', code: 'OFFENSIVE_CONTENT', message: OFFENSIVE }],
      }),
    )
    const error = await createPost('at-1', { body: 'x', audience: { type: 'comuna', id: 'c-1' } }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).message).toBe(OFFENSIVE)
    expect(isOffensiveContent(error)).toBe(true)
  })

  it('isOffensiveContent: falso para otros errores', () => {
    expect(isOffensiveContent(new ApiError('x', 422, [{ field: 'body', message: 'largo' }]))).toBe(false)
    expect(isOffensiveContent(new ApiError('x', 400, [{ field: 'body', code: 'OFFENSIVE_CONTENT', message: 'x' }]))).toBe(false)
    expect(isOffensiveContent(new Error('x'))).toBe(false)
  })

  it('deletePost: DELETE /api/posts/:postId (id codificado) → 204', async () => {
    const fetchMock = mockFetch(ok(204, null))
    await expect(deletePost('at-1', 'p 1/2')).resolves.toBeUndefined()
    const { url, init } = lastCall(fetchMock)
    expect(url).toBe(`${BASE}/api/posts/p%201%2F2`)
    expect(init.method).toBe('DELETE')
  })

  it('cheerPost / uncheerPost: PUT y DELETE /api/posts/:id/cheer → contadores', async () => {
    const fetchMock = mockFetch(ok(200, { status: 'success', data: { cheersCount: 3, cheeredByMe: true } }))
    await expect(cheerPost('at-1', 'p-1')).resolves.toEqual({ cheersCount: 3, cheeredByMe: true })
    let call = lastCall(fetchMock)
    expect(call.url).toBe(`${BASE}/api/posts/p-1/cheer`)
    expect(call.init.method).toBe('PUT')
    expect(call.init.body).toBeUndefined()

    mockFetch(ok(200, { status: 'success', data: { cheersCount: 2, cheeredByMe: false } }))
    const fetchMock2 = vi.mocked(fetch)
    await expect(uncheerPost('at-1', 'p-1')).resolves.toEqual({ cheersCount: 2, cheeredByMe: false })
    call = lastCall(fetchMock2 as unknown as ReturnType<typeof vi.fn>)
    expect(call.init.method).toBe('DELETE')
  })

  it('listComments: GET /api/posts/:id/comments con limit y cursor; sin query si no hay', async () => {
    const data = { items: [], nextCursor: null }
    const fetchMock = mockFetch(ok(200, { status: 'success', data }))
    await expect(listComments('at-1', 'p-1', { limit: 20, cursor: 'k' })).resolves.toEqual(data)
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/posts/p-1/comments?limit=20&cursor=k`)
    await listComments('at-1', 'p-1', {})
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/posts/p-1/comments`)
  })

  it('createComment: POST { body } → 201 CommentView; deleteComment: DELETE → 204', async () => {
    const fetchMock = mockFetch(ok(201, { status: 'success', data: { id: 'k-1' } }))
    await expect(createComment('at-1', 'p-1', 'hola')).resolves.toEqual({ id: 'k-1' })
    expect(lastCall(fetchMock).url).toBe(`${BASE}/api/posts/p-1/comments`)
    expect(JSON.parse(String(lastCall(fetchMock).init.body))).toEqual({ body: 'hola' })

    const del = mockFetch(ok(204, null))
    await expect(deleteComment('at-1', 'p-1', 'k 1')).resolves.toBeUndefined()
    expect(lastCall(del).url).toBe(`${BASE}/api/posts/p-1/comments/k%201`)
    expect(lastCall(del).init.method).toBe('DELETE')
  })
})
