import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../context/auth-context'
import type { AuthContextValue } from '../../context/auth-context'
import { ApiError } from '../../services/api'
import { listPosts } from '../../services/posts'
import type { PostFilter, PostPage } from '../../services/posts'
import { makePost } from '../../test/posts-fixtures'
import { matchesFilter, useFeed } from './useFeed'

vi.mock('../../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/posts')>()),
  listPosts: vi.fn(),
}))

const logout = vi.fn().mockResolvedValue(undefined)

function wrapper({ children }: { children: ReactNode }) {
  const value: AuthContextValue = {
    user: null,
    accessToken: 'at-1',
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout,
    updateUser: vi.fn(),
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const teamPost = makePost({ id: 'p-team', audience: { type: 'team', team: { id: 't', name: 'Pumas' } } })
const comunaPost = makePost({ id: 'p-comuna' })

function renderFeed(initial: PostFilter = 'all') {
  return renderHook(({ filter }: { filter: PostFilter }) => useFeed('at-1', filter), {
    wrapper,
    initialProps: { filter: initial },
  })
}

describe('useFeed (SCRUM-172)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    logout.mockResolvedValue(undefined)
  })

  it('matchesFilter: Todo incluye todo; Mi equipo solo equipos; Mis comunas solo comunas', () => {
    expect(matchesFilter(teamPost, 'all')).toBe(true)
    expect(matchesFilter(comunaPost, 'all')).toBe(true)
    expect(matchesFilter(teamPost, 'team')).toBe(true)
    expect(matchesFilter(comunaPost, 'team')).toBe(false)
    expect(matchesFilter(comunaPost, 'comunas')).toBe(true)
    expect(matchesFilter(teamPost, 'comunas')).toBe(false)
  })

  it('update() reemplaza solo la publicación indicada y remove() la quita', async () => {
    vi.mocked(listPosts).mockResolvedValue({ items: [teamPost, comunaPost], nextCursor: null })
    const { result } = renderFeed()
    await waitFor(() => expect(result.current.state.status).toBe('ready'))

    act(() => result.current.update('p-team', (post) => ({ ...post, cheersCount: 9, cheeredByMe: true })))
    const items = result.current.state.status === 'ready' ? result.current.state.items : []
    expect(items[0]).toMatchObject({ id: 'p-team', cheersCount: 9, cheeredByMe: true })
    expect(items[1]).toBe(comunaPost)

    act(() => result.current.remove('p-team'))
    expect(result.current.state).toEqual({ status: 'ready', items: [comunaPost], nextCursor: null })
  })

  it('remove() y update() sin resultado todavía no hacen nada', () => {
    vi.mocked(listPosts).mockReturnValue(new Promise(() => undefined))
    const { result } = renderFeed()
    act(() => {
      result.current.remove('x')
      result.current.update('x', (post) => post)
    })
    expect(result.current.state).toEqual({ status: 'loading' })
  })

  it('prepend(): entra arriba sin duplicar; con el filtro que no la incluye devuelve false', async () => {
    vi.mocked(listPosts).mockResolvedValue({ items: [comunaPost], nextCursor: 'c' })
    const { result, rerender } = renderFeed()
    await waitFor(() => expect(result.current.state.status).toBe('ready'))

    let shown = false
    act(() => {
      shown = result.current.prepend(teamPost)
    })
    expect(shown).toBe(true)
    act(() => {
      result.current.prepend(teamPost)
    })
    expect(result.current.state).toEqual({ status: 'ready', items: [teamPost, comunaPost], nextCursor: 'c' })

    vi.mocked(listPosts).mockResolvedValue({ items: [teamPost], nextCursor: null })
    rerender({ filter: 'team' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: null }))
    act(() => {
      shown = result.current.prepend(makePost({ id: 'p-otra-comuna' }))
    })
    expect(shown).toBe(false)
    expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: null })
  })

  it('prepend() mientras carga o tras un error deja la publicación como único ítem', async () => {
    const first = deferred<PostPage>()
    vi.mocked(listPosts).mockReturnValueOnce(first.promise).mockRejectedValueOnce(new ApiError('Caído', 500))
    const { result } = renderFeed()

    act(() => {
      result.current.prepend(comunaPost)
    })
    expect(result.current.state).toEqual({ status: 'ready', items: [comunaPost], nextCursor: null })
    // La primera página llega después y manda (ya incluye la publicación nueva).
    await act(async () => first.resolve({ items: [teamPost, comunaPost], nextCursor: null }))
    expect(result.current.state).toEqual({ status: 'ready', items: [teamPost, comunaPost], nextCursor: null })

    act(() => result.current.retry())
    await waitFor(() => expect(result.current.state).toEqual({ status: 'error', message: 'Caído' }))
    act(() => {
      result.current.prepend(teamPost)
    })
    expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: null })
  })

  it('loadMore(): sin cursor o con una página en vuelo no pide otra', async () => {
    vi.mocked(listPosts).mockResolvedValueOnce({ items: [comunaPost], nextCursor: null })
    const { result } = renderFeed()
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    act(() => result.current.loadMore())
    expect(listPosts).toHaveBeenCalledTimes(1)
  })

  it('loadMore(): con una página en vuelo ignora un segundo pedido', async () => {
    const more = deferred<PostPage>()
    vi.mocked(listPosts).mockResolvedValueOnce({ items: [comunaPost], nextCursor: 'c2' }).mockReturnValueOnce(more.promise)
    const { result } = renderFeed()
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    act(() => result.current.loadMore())
    expect(result.current.loadingMore).toBe(true)
    act(() => result.current.loadMore())
    expect(listPosts).toHaveBeenCalledTimes(2)
    await act(async () => more.resolve({ items: [teamPost], nextCursor: null }))
    expect(result.current.loadingMore).toBe(false)
  })

  it('loadMore(): un error que llega después de cambiar de filtro se descarta; 401 cierra sesión', async () => {
    const more = deferred<PostPage>()
    vi.mocked(listPosts)
      .mockResolvedValueOnce({ items: [comunaPost], nextCursor: 'c2' })
      .mockReturnValueOnce(more.promise)
      .mockResolvedValueOnce({ items: [teamPost], nextCursor: 'c3' })
      .mockRejectedValueOnce(new ApiError('Sesión expirada', 401))
    const { result, rerender } = renderFeed()
    await waitFor(() => expect(result.current.state.status).toBe('ready'))

    act(() => result.current.loadMore())
    rerender({ filter: 'team' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: 'c3' }))
    await act(async () => more.reject(new ApiError('Tarde', 500)))
    expect(result.current.moreError).toBeNull()
    expect(result.current.loadingMore).toBe(false)

    act(() => result.current.loadMore())
    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(result.current.moreError).toBeNull()
  })

  it('una primera página que llega después de cambiar de filtro se ignora', async () => {
    const stale = deferred<PostPage>()
    vi.mocked(listPosts).mockReturnValueOnce(stale.promise).mockResolvedValueOnce({ items: [teamPost], nextCursor: null })
    const { result, rerender } = renderFeed()
    rerender({ filter: 'team' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: null }))
    await act(async () => stale.resolve({ items: [comunaPost], nextCursor: null }))
    expect(result.current.state).toEqual({ status: 'ready', items: [teamPost], nextCursor: null })
  })
})
