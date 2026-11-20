import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../context/auth-context'
import type { AuthContextValue } from '../../context/auth-context'
import { ApiError } from '../../services/api'
import { getTeamAvailability } from '../../services/availability'
import { getHeadToHead, listMatches } from '../../services/matches'
import { getTeam } from '../../services/teams'
import { makeTeamAvailability } from '../../test/availability-fixtures'
import { makeMatch } from '../../test/matches-fixtures'
import { makeTeamDetail } from '../../test/teams-fixtures'
import {
  useHeadToHead,
  useReceivedChallenges,
  useRoster,
  useRosterState,
  useTeamAvailability,
  useTeamAvailabilityState,
} from './useGestion'

vi.mock('../../services/availability', () => ({ getTeamAvailability: vi.fn() }))
vi.mock('../../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/matches')>()),
  listMatches: vi.fn(),
  getHeadToHead: vi.fn(),
}))
vi.mock('../../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/teams')>()),
  getTeam: vi.fn(),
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
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const AVAILABILITY = makeTeamAvailability({ '6-noche': 9 })
const H2H = { teamAWins: 1, teamBWins: 0, draws: 1, played: 2 }

beforeEach(() => {
  vi.mocked(getTeamAvailability).mockReset()
  vi.mocked(listMatches).mockReset()
  vi.mocked(getHeadToHead).mockReset()
  vi.mocked(getTeam).mockReset()
  logout.mockClear()
})

describe('useTeamAvailability (SCRUM-236)', () => {
  it('sin sesión o sin equipo no pide nada', () => {
    const { result } = renderHook(() => [useTeamAvailability(null, 'team-1'), useTeamAvailability('at-1', null)], {
      wrapper,
    })
    expect(result.current).toEqual([null, null])
    expect(getTeamAvailability).not.toHaveBeenCalled()
  })

  it('devuelve la disponibilidad del equipo; al cambiar de equipo vuelve a null hasta que llega la nueva', async () => {
    vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
    const { result, rerender } = renderHook(({ teamId }: { teamId: string }) => useTeamAvailability('at-1', teamId), {
      wrapper,
      initialProps: { teamId: 'team-1' },
    })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).toBe(AVAILABILITY))
    expect(getTeamAvailability).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))

    const next = deferred<typeof AVAILABILITY>()
    vi.mocked(getTeamAvailability).mockReturnValue(next.promise)
    rerender({ teamId: 'team-9' })
    expect(result.current).toBeNull()
    const other = makeTeamAvailability({ '2-tarde': 3 })
    next.resolve(other)
    await waitFor(() => expect(result.current).toBe(other))
  })

  it('si falla se queda sin dato; un 401 cierra la sesión', async () => {
    vi.mocked(getTeamAvailability).mockRejectedValueOnce(new ApiError('caído', 500))
    const first = renderHook(() => useTeamAvailability('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(getTeamAvailability).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(first.result.current).toBeNull()
    expect(logout).not.toHaveBeenCalled()

    vi.mocked(getTeamAvailability).mockRejectedValueOnce(new ApiError('No autenticado', 401))
    renderHook(() => useTeamAvailability('at-1', 'team-2'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('al desmontar cancela y descarta la respuesta', async () => {
    const pending = deferred<typeof AVAILABILITY>()
    vi.mocked(getTeamAvailability).mockReturnValue(pending.promise)
    const { result, unmount } = renderHook(() => useTeamAvailability('at-1', 'team-1'), { wrapper })
    const signal = vi.mocked(getTeamAvailability).mock.calls[0][2] as AbortSignal
    unmount()
    expect(signal.aborted).toBe(true)
    pending.resolve(AVAILABILITY)
    await Promise.resolve()
    expect(result.current).toBeNull()
  })
})

describe('useReceivedChallenges (SCRUM-235)', () => {
  it('pide una vez los desafíos recibidos sin responder', async () => {
    const matches = [makeMatch({ id: 'm-1' })]
    vi.mocked(listMatches).mockResolvedValue({ matches, total: 1, limit: 50, offset: 0 })
    const { result, rerender } = renderHook(() => useReceivedChallenges('at-1'), { wrapper })
    expect(result.current).toEqual([])
    await waitFor(() => expect(result.current).toBe(matches))
    expect(listMatches).toHaveBeenCalledWith(
      'at-1',
      { scope: 'received', status: 'propuesto', limit: 50 },
      expect.any(AbortSignal),
    )
    rerender()
    expect(listMatches).toHaveBeenCalledTimes(1)
  })

  it('sin sesión no pide; si falla queda vacío; un 401 cierra la sesión', async () => {
    const anon = renderHook(() => useReceivedChallenges(null), { wrapper })
    expect(anon.result.current).toEqual([])
    expect(listMatches).not.toHaveBeenCalled()

    vi.mocked(listMatches).mockRejectedValueOnce(new ApiError('caído', 500))
    const failed = renderHook(() => useReceivedChallenges('at-1'), { wrapper })
    await waitFor(() => expect(listMatches).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(failed.result.current).toEqual([])
    expect(logout).not.toHaveBeenCalled()

    vi.mocked(listMatches).mockRejectedValueOnce(new ApiError('No autenticado', 401))
    renderHook(() => useReceivedChallenges('at-2'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('al desmontar descarta la respuesta', async () => {
    const pending = deferred<{ matches: never[]; total: number; limit: number; offset: number }>()
    vi.mocked(listMatches).mockReturnValue(pending.promise)
    const { result, unmount } = renderHook(() => useReceivedChallenges('at-1'), { wrapper })
    unmount()
    pending.resolve({ matches: [], total: 0, limit: 50, offset: 0 })
    await Promise.resolve()
    expect(result.current).toEqual([])
  })
})

describe('useHeadToHead (SCRUM-235)', () => {
  it('sin rival no pide nada', () => {
    const { result } = renderHook(() => useHeadToHead('at-1', 'team-1', null), { wrapper })
    expect(result.current).toBeNull()
    expect(getHeadToHead).not.toHaveBeenCalled()
  })

  it('historial de mi equipo (A) contra el rival; al cambiar de rival no muestra el del anterior', async () => {
    vi.mocked(getHeadToHead).mockResolvedValue(H2H)
    const { result, rerender } = renderHook(({ rivalId }: { rivalId: string }) => useHeadToHead('at-1', 'team-1', rivalId), {
      wrapper,
      initialProps: { rivalId: 'team-2' },
    })
    await waitFor(() => expect(result.current).toBe(H2H))
    expect(getHeadToHead).toHaveBeenCalledWith('at-1', 'team-1', 'team-2', expect.any(AbortSignal))

    const next = deferred<typeof H2H>()
    vi.mocked(getHeadToHead).mockReturnValue(next.promise)
    rerender({ rivalId: 'team-3' })
    expect(result.current).toBeNull()
    const other = { teamAWins: 0, teamBWins: 2, draws: 0, played: 2 }
    next.resolve(other)
    await waitFor(() => expect(result.current).toBe(other))
  })

  it('si falla no hay historial; un 401 cierra la sesión; al desmontar se descarta', async () => {
    vi.mocked(getHeadToHead).mockRejectedValueOnce(new ApiError('Prohibido', 403))
    const failed = renderHook(() => useHeadToHead('at-1', 'team-1', 'team-2'), { wrapper })
    await waitFor(() => expect(getHeadToHead).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(failed.result.current).toBeNull()
    expect(logout).not.toHaveBeenCalled()

    vi.mocked(getHeadToHead).mockRejectedValueOnce(new ApiError('No autenticado', 401))
    renderHook(() => useHeadToHead('at-1', 'team-1', 'team-4'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))

    const pending = deferred<typeof H2H>()
    vi.mocked(getHeadToHead).mockReturnValue(pending.promise)
    const gone = renderHook(() => useHeadToHead('at-1', 'team-1', 'team-5'), { wrapper })
    gone.unmount()
    pending.resolve(H2H)
    await Promise.resolve()
    expect(gone.result.current).toBeNull()
  })
})

describe('useRoster (SCRUM-237)', () => {
  it('sin equipo no pide nada', () => {
    const { result } = renderHook(() => useRoster('at-1', null), { wrapper })
    expect(result.current).toBeNull()
    expect(getTeam).not.toHaveBeenCalled()
  })

  it('plantel del equipo; al cambiar de equipo no muestra el del anterior', async () => {
    const pumas = makeTeamDetail()
    vi.mocked(getTeam).mockResolvedValue(pumas)
    const { result, rerender } = renderHook(({ teamId }: { teamId: string }) => useRoster('at-1', teamId), {
      wrapper,
      initialProps: { teamId: 'team-1' },
    })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).toBe(pumas))
    expect(getTeam).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))

    const next = deferred<typeof pumas>()
    vi.mocked(getTeam).mockReturnValue(next.promise)
    rerender({ teamId: 'team-9' })
    expect(result.current).toBeNull()
    const other = makeTeamDetail({ id: 'team-9', name: 'Tigres' })
    next.resolve(other)
    await waitFor(() => expect(result.current).toBe(other))
  })

  it('si falla no hay plantel; un 401 cierra la sesión; al desmontar se descarta', async () => {
    vi.mocked(getTeam).mockRejectedValueOnce(new ApiError('Prohibido', 403))
    const failed = renderHook(() => useRoster('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(getTeam).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(failed.result.current).toBeNull()
    expect(logout).not.toHaveBeenCalled()

    vi.mocked(getTeam).mockRejectedValueOnce(new ApiError('No autenticado', 401))
    renderHook(() => useRoster('at-1', 'team-4'), { wrapper })
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))

    const pending = deferred<ReturnType<typeof makeTeamDetail>>()
    vi.mocked(getTeam).mockReturnValue(pending.promise)
    const gone = renderHook(() => useRoster('at-1', 'team-5'), { wrapper })
    gone.unmount()
    pending.resolve(makeTeamDetail())
    await Promise.resolve()
    expect(gone.result.current).toBeNull()
  })
})

describe('estado de carga para la página única (SCRUM-240)', () => {
  it('sin sesión o sin equipo no hay nada que esperar', () => {
    const { result } = renderHook(() => [useTeamAvailabilityState(null, 'team-1'), useRosterState('at-1', null)], {
      wrapper,
    })
    expect(result.current).toEqual([
      { value: null, settled: true },
      { value: null, settled: true },
    ])
  })

  it('la disponibilidad queda resuelta al llegar y vuelve a pendiente al cambiar de equipo', async () => {
    const first = deferred<typeof AVAILABILITY>()
    vi.mocked(getTeamAvailability).mockReturnValue(first.promise)
    const { result, rerender } = renderHook(
      ({ teamId }: { teamId: string }) => useTeamAvailabilityState('at-1', teamId),
      { wrapper, initialProps: { teamId: 'team-1' } },
    )
    expect(result.current).toEqual({ value: null, settled: false })
    first.resolve(AVAILABILITY)
    await waitFor(() => expect(result.current).toEqual({ value: AVAILABILITY, settled: true }))

    vi.mocked(getTeamAvailability).mockReturnValue(new Promise(() => {}))
    rerender({ teamId: 'team-9' })
    expect(result.current).toEqual({ value: null, settled: false })
  })

  it('si la disponibilidad falla queda resuelta sin dato', async () => {
    vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('caído', 500))
    const { result } = renderHook(() => useTeamAvailabilityState('at-1', 'team-1'), { wrapper })
    await waitFor(() => expect(result.current).toEqual({ value: null, settled: true }))
    expect(logout).not.toHaveBeenCalled()
  })

  it('el plantel queda resuelto con el equipo o, si falla, sin él', async () => {
    const team = makeTeamDetail()
    vi.mocked(getTeam).mockResolvedValueOnce(team)
    const ok = renderHook(() => useRosterState('at-1', 'team-1'), { wrapper })
    expect(ok.result.current).toEqual({ value: null, settled: false })
    await waitFor(() => expect(ok.result.current).toEqual({ value: team, settled: true }))

    vi.mocked(getTeam).mockRejectedValueOnce(new ApiError('caído', 500))
    const failed = renderHook(() => useRosterState('at-1', 'team-2'), { wrapper })
    await waitFor(() => expect(failed.result.current).toEqual({ value: null, settled: true }))
  })
})
