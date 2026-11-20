import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  addMember,
  archiveTeam,
  changeRole,
  createTeam,
  getTeam,
  listTeams,
  removeMember,
  updateTeam,
} from './teams'

const BASE = 'https://api.fenix.example'

const teamSummaryFixture = {
  id: 'team-1',
  name: 'Los Pumas',
  sport: 'futbol',
  logoUrl: null,
  memberCount: 2,
  myRole: 'capitan',
  createdAt: '2026-10-01T00:00:00.000Z',
}

const teamDetailFixture = {
  ...teamSummaryFixture,
  archived: false,
  updatedAt: '2026-10-01T00:00:00.000Z',
  members: [
    {
      userId: 'usr-1',
      role: 'capitan',
      joinedAt: '2026-10-01T00:00:00.000Z',
      user: { id: 'usr-1', email: 'ana@example.com', name: 'Ana' },
    },
  ],
}

function successResponse(status: number, body: unknown) {
  return {
    ok: true,
    status,
    statusText: status === 201 ? 'Created' : status === 204 ? 'No Content' : 'OK',
    text: async () => (status === 204 ? '' : JSON.stringify(body)),
  }
}

function errorResponse(status: number, body: unknown) {
  return {
    ok: false,
    status,
    statusText: 'Error',
    json: async () => body,
  }
}

function expectBearerCall(fetchMock: ReturnType<typeof vi.fn>, url: string, method: string) {
  expect(fetchMock).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      method,
      headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
    }),
  )
}

describe('cliente teams (contrato /api/teams, envelope {status:"success",data})', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('listTeams: GET /api/teams con Bearer y devuelve data.teams', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: { teams: [teamSummaryFixture] } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const teams = await listTeams('at-1')

    expect(teams).toEqual([teamSummaryFixture])
    expectBearerCall(fetchMock, `${BASE}/api/teams`, 'GET')
  })

  it('getTeam: GET /api/teams/:id y devuelve data (TeamDetail)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: teamDetailFixture }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const detail = await getTeam('at-1', 'team-1')

    expect(detail).toEqual(teamDetailFixture)
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1`, 'GET')
  })

  it('createTeam: POST con payload y devuelve data (201 TeamDetail)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(201, { status: 'success', data: teamDetailFixture }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const payload = { name: 'Los Pumas', sport: 'futbol' as const, logoUrl: null }
    const detail = await createTeam('at-1', payload)

    expect(detail).toEqual(teamDetailFixture)
    expectBearerCall(fetchMock, `${BASE}/api/teams`, 'POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify(payload))
  })

  it('updateTeam: PATCH parcial con payload y devuelve data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: { ...teamDetailFixture, name: 'Nuevo' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const detail = await updateTeam('at-1', 'team-1', { name: 'Nuevo' })

    expect(detail.name).toBe('Nuevo')
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1`, 'PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ name: 'Nuevo' }))
  })

  it('SCRUM-221 · createTeam envía `format` en el cuerpo y devuelve el que responde el backend', async () => {
    const created = { ...teamDetailFixture, format: 'f7' }
    const fetchMock = vi.fn().mockResolvedValue(successResponse(201, { status: 'success', data: created }))
    vi.stubGlobal('fetch', fetchMock)

    const detail = await createTeam('at-1', { name: 'Los Pumas', sport: 'futbol', logoUrl: null, format: 'f7' })

    expect(detail.format).toBe('f7')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      name: 'Los Pumas',
      sport: 'futbol',
      logoUrl: null,
      format: 'f7',
    })
  })

  it('SCRUM-221 · updateTeam envía `format` (token o null) tal cual', async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse(200, { status: 'success', data: teamDetailFixture }))
    vi.stubGlobal('fetch', fetchMock)

    await updateTeam('at-1', 'team-1', { format: 'f11' })
    await updateTeam('at-1', 'team-1', { format: null })

    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ format: 'f11' }))
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ format: null }))
  })

  it('SCRUM-221 · un backend que aún no devuelve `format` no rompe las vistas (clave ausente)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(successResponse(200, { status: 'success', data: { teams: [teamSummaryFixture] } }))
      .mockResolvedValueOnce(successResponse(200, { status: 'success', data: teamDetailFixture }))
    vi.stubGlobal('fetch', fetchMock)

    const [summary] = await listTeams('at-1')
    const detail = await getTeam('at-1', 'team-1')

    expect(summary.format).toBeUndefined()
    expect(detail.format).toBeUndefined()
  })

  it('archiveTeam: DELETE /api/teams/:id y resuelve undefined en 204', async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse(204, undefined))
    vi.stubGlobal('fetch', fetchMock)

    await expect(archiveTeam('at-1', 'team-1')).resolves.toBeUndefined()
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1`, 'DELETE')
  })

  it('addMember: POST members con {email} y devuelve MemberView', async () => {
    const member = {
      userId: 'usr-2',
      role: 'jugador',
      joinedAt: '2026-10-05T00:00:00.000Z',
      user: { id: 'usr-2', email: 'bob@example.com', name: 'Bob' },
    }
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(201, { status: 'success', data: member }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await addMember('at-1', 'team-1', 'bob@example.com')

    expect(result).toEqual(member)
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1/members`, 'POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ email: 'bob@example.com' }))
  })

  it('changeRole: PATCH members/:userId con {role} y devuelve TeamDetail', async () => {
    const updated = {
      ...teamDetailFixture,
      members: [
        { ...teamDetailFixture.members[0], role: 'jugador' },
        {
          userId: 'usr-2',
          role: 'capitan',
          joinedAt: '2026-10-05T00:00:00.000Z',
          user: { id: 'usr-2', email: 'bob@example.com', name: 'Bob' },
        },
      ],
    }
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse(200, { status: 'success', data: updated }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const detail = await changeRole('at-1', 'team-1', 'usr-2', 'capitan')

    expect(detail.members.find((m) => m.userId === 'usr-2')?.role).toBe('capitan')
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1/members/usr-2`, 'PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ role: 'capitan' }))
  })

  it('removeMember: DELETE members/:userId y resuelve undefined en 204', async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse(204, undefined))
    vi.stubGlobal('fetch', fetchMock)

    await expect(removeMember('at-1', 'team-1', 'usr-2')).resolves.toBeUndefined()
    expectBearerCall(fetchMock, `${BASE}/api/teams/team-1/members/usr-2`, 'DELETE')
  })

  it('404 de detalle: lanza ApiError con status y message del body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        errorResponse(404, { status: 'error', message: 'Equipo no encontrado' }),
      ),
    )

    await expect(getTeam('at-1', 'team-1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Equipo no encontrado',
    })
  })

  it('409 al agregar miembro: lanza ApiError con el message del body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        errorResponse(409, { status: 'error', message: 'El usuario ya es miembro del equipo' }),
      ),
    )

    await expect(addMember('at-1', 'team-1', 'bob@example.com')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'El usuario ya es miembro del equipo',
    })
  })

  it('400 de creación: expone errors[] por campo en ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        errorResponse(400, {
          status: 'error',
          message: 'Datos de equipo inválidos',
          errors: [{ field: 'name', message: 'El nombre debe tener entre 1 y 60 caracteres' }],
        }),
      ),
    )

    const error = await createTeam('at-1', {
      name: '',
      sport: 'futbol',
      logoUrl: null,
    }).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).errors).toEqual([
      { field: 'name', message: 'El nombre debe tener entre 1 y 60 caracteres' },
    ])
  })
})
