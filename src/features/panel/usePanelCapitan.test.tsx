import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../context/auth-context'
import type { AuthContextValue } from '../../context/auth-context'
import { ApiError } from '../../services/api'
import { getTeamAvailability } from '../../services/availability'
import { listMatches } from '../../services/matches'
import type { MatchListParams, MatchSummary } from '../../services/matches'
import { makeTeamAvailability } from '../../test/availability-fixtures'
import { makeMatch } from '../../test/matches-fixtures'
import { usePanelCapitan } from './usePanelCapitan'

vi.mock('../../services/availability', () => ({ getTeamAvailability: vi.fn() }))
vi.mock('../../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/matches')>()),
  listMatches: vi.fn(),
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

const AVAILABILITY = makeTeamAvailability({ '6-noche': 9 })

/** Partido jugado y cerrado del equipo, que terminó hace `daysAgo` días. */
function playedMatch(id: string, daysAgo: number): MatchSummary {
  const end = Date.now() - daysAgo * 24 * 60 * 60 * 1000 - 60_000
  return makeMatch({
    id,
    status: 'confirmado',
    startAt: new Date(end - 90 * 60_000).toISOString(),
    endAt: new Date(end).toISOString(),
    teams: [
      { id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: 'proponente' },
      { id: 'team-2', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'rival' },
    ],
    closure: { status: 'PLAYED', myReport: null, rivalReport: null, result: { home: 1, away: 0 } },
  })
}

const challenge = (name: string) =>
  makeMatch({
    id: `m-${name}`,
    teams: [
      { id: `t-${name}`, name, sport: 'futbol', logoUrl: null, side: 'proponente' },
      { id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: 'rival' },
    ],
  })

function mockMatches(options: { received?: MatchSummary[]; receivedTotal?: number; confirmed?: MatchSummary[] } = {}) {
  const received = options.received ?? []
  const confirmed = options.confirmed ?? []
  vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) =>
    params.scope === 'received'
      ? { matches: received, total: options.receivedTotal ?? received.length, limit: 3, offset: 0 }
      : { matches: confirmed, total: confirmed.length, limit: 50, offset: 0 },
  )
}

beforeEach(() => {
  vi.mocked(getTeamAvailability).mockReset()
  vi.mocked(listMatches).mockReset()
  logout.mockClear()
  vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
  mockMatches()
})

describe('usePanelCapitan (SCRUM-234)', () => {
  it('sin equipo no pide nada y queda cargando', () => {
    const { result } = renderHook(() => usePanelCapitan('at-1', null), { wrapper })
    expect(result.current.availability.status).toBe('loading')
    expect(getTeamAvailability).not.toHaveBeenCalled()
    expect(listMatches).not.toHaveBeenCalled()
  })

  it('pide disponibilidad, recibidos y último jugado en paralelo, una vez', async () => {
    mockMatches({
      received: [challenge('Atlético Dávila'), challenge('Villa Sur FC')],
      receivedTotal: 4,
      confirmed: [playedMatch('m-a', 40), playedMatch('m-b', 18)],
    })
    const { result, rerender } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    expect(result.current).toEqual({
      availability: { status: 'loading' },
      received: { status: 'loading' },
      sincePlayed: { status: 'loading' },
    })
    await waitFor(() => expect(result.current.sincePlayed.status).toBe('ready'))
    await waitFor(() => expect(result.current.received.status).toBe('ready'))
    await waitFor(() => expect(result.current.availability.status).toBe('ready'))
    expect(result.current).toEqual({
      availability: { status: 'ready', value: AVAILABILITY },
      received: { status: 'ready', value: { total: 4, names: ['Atlético Dávila', 'Villa Sur FC'] } },
      sincePlayed: { status: 'ready', value: 18 },
    })
    expect(getTeamAvailability).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))
    expect(listMatches).toHaveBeenCalledWith(
      'at-1',
      { scope: 'received', status: 'propuesto', limit: 3 },
      expect.any(AbortSignal),
    )
    expect(listMatches).toHaveBeenCalledWith(
      'at-1',
      { scope: 'all', status: 'confirmado', limit: 50 },
      expect.any(AbortSignal),
    )
    rerender()
    expect(getTeamAvailability).toHaveBeenCalledTimes(1)
    expect(listMatches).toHaveBeenCalledTimes(2)
  })

  it('con más de 50 confirmados lee la última página (la lista viene por fecha ascendente)', async () => {
    vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => {
      if (params.scope === 'received') return { matches: [], total: 0, limit: 3, offset: 0 }
      return params.offset === undefined
        ? { matches: [playedMatch('m-viejo', 200)], total: 72, limit: 50, offset: 0 }
        : { matches: [playedMatch('m-nuevo', 3)], total: 72, limit: 50, offset: params.offset }
    })
    const { result } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(result.current.sincePlayed).toEqual({ status: 'ready', value: 3 }))
    expect(listMatches).toHaveBeenCalledWith(
      'at-1',
      { scope: 'all', status: 'confirmado', limit: 50, offset: 22 },
      expect.any(AbortSignal),
    )
  })

  it('nunca jugó un partido cerrado → null', async () => {
    mockMatches({ confirmed: [makeMatch({ status: 'confirmado' })] })
    const { result } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(result.current.sincePlayed).toEqual({ status: 'ready', value: null }))
  })

  it('cada pedido falla por separado', async () => {
    vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('caído', 500))
    vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => {
      if (params.scope === 'received') throw new ApiError('caído', 500)
      return { matches: [playedMatch('m-a', 5)], total: 1, limit: 50, offset: 0 }
    })
    const { result } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(result.current.availability.status).toBe('error'))
    await waitFor(() => expect(result.current.received.status).toBe('error'))
    await waitFor(() => expect(result.current.sincePlayed).toEqual({ status: 'ready', value: 5 }))
    expect(logout).not.toHaveBeenCalled()
  })

  it('si falla el último jugado, ese bloque queda en error', async () => {
    vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => {
      if (params.scope === 'received') return { matches: [], total: 0, limit: 3, offset: 0 }
      throw new ApiError('caído', 500)
    })
    const { result } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(result.current.sincePlayed.status).toBe('error'))
    expect(result.current.received).toEqual({ status: 'ready', value: { total: 0, names: [] } })
  })

  it('un 401 cierra la sesión y no pinta error', async () => {
    vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('No autenticado', 401))
    vi.mocked(listMatches).mockRejectedValue(new ApiError('No autenticado', 401))
    const { result } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(result.current.availability.status).toBe('loading')
    expect(result.current.received.status).toBe('loading')
  })

  it('al desmontar cancela los pedidos y descarta lo que llegue después', async () => {
    const availability = deferred<typeof AVAILABILITY>()
    vi.mocked(getTeamAvailability).mockReturnValue(availability.promise)
    const pending = deferred<never>()
    vi.mocked(listMatches).mockReturnValue(pending.promise)
    const { result, unmount } = renderHook(() => usePanelCapitan('at-1', 'team-1'), { wrapper })
    const signal = vi.mocked(getTeamAvailability).mock.calls[0][2] as AbortSignal
    unmount()
    expect(signal.aborted).toBe(true)
    availability.resolve(AVAILABILITY)
    pending.reject(new ApiError('caído', 500))
    await Promise.resolve()
    expect(result.current.availability.status).toBe('loading')
    expect(logout).not.toHaveBeenCalled()
  })

  it('al cambiar de equipo vuelve a cargar y no mezcla datos del anterior', async () => {
    const { result, rerender } = renderHook(({ teamId }: { teamId: string }) => usePanelCapitan('at-1', teamId), {
      wrapper,
      initialProps: { teamId: 'team-1' },
    })
    await waitFor(() => expect(result.current.availability.status).toBe('ready'))
    const second = deferred<typeof AVAILABILITY>()
    vi.mocked(getTeamAvailability).mockReturnValue(second.promise)
    rerender({ teamId: 'team-9' })
    expect(result.current.availability.status).toBe('loading')
    second.resolve(makeTeamAvailability({ '2-tarde': 3 }))
    await waitFor(() => expect(result.current.availability.status).toBe('ready'))
    expect(getTeamAvailability).toHaveBeenLastCalledWith('at-1', 'team-9', expect.any(AbortSignal))
  })
})
