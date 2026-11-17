import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  acceptInvite,
  createInviteLink,
  getInvite,
  getTeamInvite,
  inviteUnavailableReason,
  rotateInviteLink,
} from './invites'

const BASE = 'https://api.fenix.example'

const link = {
  token: 'HB-7K2M',
  url: 'https://fenix.app/i/HB-7K2M',
  expiresAt: '2026-11-23T18:00:00.000Z',
  slotsLeft: 3,
  createdAt: '2026-11-16T18:00:00.000Z',
}

const view = {
  team: { id: 'team-1', name: 'Halcones del Barrio', sport: 'futbol', comuna: 'Providencia', memberCount: 5, maxMembers: 8 },
  invitedBy: { name: 'Marcela Vidal' },
  nextMatch: null,
  expiresAt: link.expiresAt,
  slotsLeft: 3,
}

function ok(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

function fail(status: number, body: unknown) {
  return { ok: false, status, statusText: 'Error', json: async () => body }
}

function stubFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('cliente invites (contrato SCRUM-192 §1)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('getTeamInvite: GET /api/teams/:teamId/invite-link con Bearer; desenvuelve el envelope', async () => {
    const joined = [{ userId: 'usr-9', name: 'Tomás Fuentes', joinedAt: '2026-11-16T19:20:00.000Z' }]
    const fetchMock = stubFetch(ok({ status: 'success', data: { link, joined } }))

    await expect(getTeamInvite('at-1', 'team 1')).resolves.toEqual({ link, joined })

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/teams/team%201/invite-link`,
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer at-1' }) }),
    )
  })

  it('getTeamInvite: acepta el cuerpo sin envelope y completa link/joined ausentes', async () => {
    stubFetch(ok({}))
    await expect(getTeamInvite('at-1', 'team-1')).resolves.toEqual({ link: null, joined: [] })
  })

  it('createInviteLink: POST /api/teams/:teamId/invite-link sin cuerpo', async () => {
    const fetchMock = stubFetch(ok({ status: 'success', data: link }))

    await expect(createInviteLink('at-1', 'team-1')).resolves.toEqual(link)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${BASE}/api/teams/team-1/invite-link`)
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
  })

  it('rotateInviteLink: POST …/invite-link/rotate y devuelve el enlace nuevo', async () => {
    const fresh = { ...link, token: 'HB-NEW', url: 'https://fenix.app/i/HB-NEW' }
    const fetchMock = stubFetch(ok(fresh))

    await expect(rotateInviteLink('at-1', 'team-1')).resolves.toEqual(fresh)

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/teams/team-1/invite-link/rotate`,
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer at-1' }) }),
    )
  })

  it('getInvite: GET /api/invites/:token público (sin Authorization)', async () => {
    const fetchMock = stubFetch(ok({ status: 'success', data: view }))

    await expect(getInvite('HB/7K2M')).resolves.toEqual(view)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${BASE}/api/invites/HB%2F7K2M`)
    expect(init.headers).not.toHaveProperty('Authorization')
  })

  it('acceptInvite: POST /api/invites/:token/accept con Bearer', async () => {
    const fetchMock = stubFetch(ok({ status: 'success', data: { teamId: 'team-1', alreadyMember: false } }))

    await expect(acceptInvite('at-1', 'HB-7K2M')).resolves.toEqual({ teamId: 'team-1', alreadyMember: false })

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/invites/HB-7K2M/accept`,
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer at-1' }) }),
    )
  })

  it.each([
    [404, 'INVITE_NOT_FOUND', 'not_found'],
    [410, 'INVITE_EXPIRED', 'expired'],
    [410, 'INVITE_REVOKED', 'revoked'],
    [409, 'TEAM_FULL', 'team_full'],
  ])('un %i %s del BE se lee como "%s"', async (status, code, reason) => {
    stubFetch(fail(status, { status: 'error', message: 'x', errors: [{ field: 'token', message: 'x', code }] }))

    const error = await getInvite('HB-7K2M').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(inviteUnavailableReason(error)).toBe(reason)
  })

  it.each([
    [404, 'not_found'],
    [410, 'gone'],
    [409, 'team_full'],
  ])('sin código, el status %i se lee como "%s"', (status, reason) => {
    expect(inviteUnavailableReason(new ApiError('x', status))).toBe(reason)
    // Un código que no es de invitaciones no cambia la lectura por status.
    expect(inviteUnavailableReason(new ApiError('x', status, [{ field: 'f', message: 'm', code: 'OTRO' }]))).toBe(reason)
  })

  it('red, 401, 500 y errores que no son de la API no son "enlace no disponible"', () => {
    expect(inviteUnavailableReason(new ApiError('x', 0, [], 'network'))).toBeNull()
    expect(inviteUnavailableReason(new ApiError('x', 401))).toBeNull()
    expect(inviteUnavailableReason(new ApiError('x', 500))).toBeNull()
    expect(inviteUnavailableReason(new ApiError('x', undefined, [], 'config'))).toBeNull()
    expect(inviteUnavailableReason(new TypeError('x'))).toBeNull()
    // El código manda solo junto a un status de invitación.
    expect(inviteUnavailableReason(new ApiError('x', 500, [{ field: 'f', message: 'm', code: 'TEAM_FULL' }]))).toBeNull()
  })
})
