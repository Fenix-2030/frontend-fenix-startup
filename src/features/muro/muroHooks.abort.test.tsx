import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../context/auth-context'
import type { AuthContextValue } from '../../context/auth-context'
import { ApiError } from '../../services/api'
import { listMatches } from '../../services/matches'
import { listTeams } from '../../services/teams'
import { getMe } from '../../services/users'
import { useMuroContext } from './useMuroContext'
import { usePendingResults } from './usePendingResults'

/*
 * SCRUM-190 · Ramas de cancelación y 401 de los hooks del muro. Antes las cubrían de rebote los tests
 * del router (la página se desmontaba con pedidos en vuelo); con las rutas diferidas ese rebote ya no
 * ocurre, así que se prueban de forma directa.
 */

vi.mock('../../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/matches')>()),
  listMatches: vi.fn(),
}))
vi.mock('../../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/teams')>()),
  listTeams: vi.fn(),
}))
vi.mock('../../services/users', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/users')>()),
  getMe: vi.fn(),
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

beforeEach(() => {
  vi.mocked(listMatches).mockReset()
  vi.mocked(listTeams).mockReset()
  vi.mocked(getMe).mockReset()
  logout.mockClear()
})

describe('usePendingResults · cancelación y 401 (SCRUM-190)', () => {
  it('un 401 cierra la sesión', async () => {
    vi.mocked(listMatches).mockRejectedValue(new ApiError('No autenticado', 401))
    renderHook(() => usePendingResults('at-1'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('si se desmonta con el pedido en vuelo, ni la respuesta ni el error se aplican', async () => {
    const ok = deferred<Awaited<ReturnType<typeof listMatches>>>()
    vi.mocked(listMatches).mockReturnValueOnce(ok.promise)
    const first = renderHook(() => usePendingResults('at-1'), { wrapper })
    first.unmount()
    await act(async () => ok.resolve({ matches: [] } as unknown as Awaited<ReturnType<typeof listMatches>>))

    const fail = deferred<Awaited<ReturnType<typeof listMatches>>>()
    vi.mocked(listMatches).mockReturnValueOnce(fail.promise)
    const second = renderHook(() => usePendingResults('at-1'), { wrapper })
    second.unmount()
    await act(async () => fail.reject(new ApiError('No autenticado', 401)))
    expect(logout).not.toHaveBeenCalled()
  })
})

describe('useMuroContext · cancelación (SCRUM-190)', () => {
  it('si se desmonta con los pedidos en vuelo, un error posterior no cierra la sesión ni cambia el estado', async () => {
    const me = deferred<Awaited<ReturnType<typeof getMe>>>()
    const teams = deferred<Awaited<ReturnType<typeof listTeams>>>()
    const matches = deferred<Awaited<ReturnType<typeof listMatches>>>()
    vi.mocked(getMe).mockReturnValue(me.promise)
    vi.mocked(listTeams).mockReturnValue(teams.promise)
    vi.mocked(listMatches).mockReturnValue(matches.promise)

    const { result, unmount } = renderHook(() => useMuroContext('at-1'), { wrapper })
    expect(result.current.me).toEqual({ status: 'loading' })
    unmount()
    await act(async () => {
      me.reject(new ApiError('No autenticado', 401))
      teams.resolve([])
      matches.reject(new Error('red'))
    })

    expect(logout).not.toHaveBeenCalled()
    expect(result.current.me).toEqual({ status: 'loading' })
  })
})
