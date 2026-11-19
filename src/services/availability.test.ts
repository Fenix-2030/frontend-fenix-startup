import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, INVALID_RESPONSE_MESSAGE, NETWORK_ERROR_MESSAGE } from './api'
import { AVAILABILITY_MAX_SLOTS, getMyAvailability, getTeamAvailability, saveMyAvailability } from './availability'
import type { AvailabilityCell, TeamAvailability, TeamAvailabilityCell } from './availability'

const BASE = 'https://api.fenix.example'
const MINE = `${BASE}/api/users/me/availability`

const mine = {
  slots: [
    { day: 2, slot: 'noche' },
    { day: 6, slot: 'manana' },
  ],
  updatedAt: '2026-11-18T22:30:00.000Z',
}

/** Las 21 casillas del resumen, ordenadas como dice el contrato. */
function teamSlots(members: TeamAvailabilityCell['members']): TeamAvailabilityCell[] {
  const slots: TeamAvailabilityCell[] = []
  for (const day of [1, 2, 3, 4, 5, 6, 7] as const) {
    for (const slot of ['manana', 'tarde', 'noche'] as const) {
      slots.push({ day, slot, count: members === null ? 0 : members.length, members })
    }
  }
  return slots
}

function okResponse(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

function errorResponse(status: number, body: unknown) {
  return { ok: false, status, statusText: 'Error', json: async () => body }
}

function stubFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

describe('cliente de disponibilidad (CONTRATO §3)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', BASE)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  describe('getMyAvailability', () => {
    it('GET /api/users/me/availability con Bearer y devuelve data', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: mine }))

      await expect(getMyAvailability('at-1')).resolves.toEqual(mine)
      expect(fetchMock).toHaveBeenCalledWith(
        MINE,
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
        }),
      )
    })

    it('updatedAt null = nunca la guardó', async () => {
      stubFetch(okResponse({ status: 'success', data: { slots: [], updatedAt: null } }))
      await expect(getMyAvailability('at-1')).resolves.toEqual({ slots: [], updatedAt: null })
    })

    it('pasa la señal de aborto a fetch', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: mine }))
      const controller = new AbortController()
      await getMyAvailability('at-1', controller.signal)
      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
    })

    it('deja solo los campos del contrato de cada casilla', async () => {
      stubFetch(
        okResponse({
          status: 'success',
          data: { slots: [{ day: 1, slot: 'tarde', id: 'x-1' }], updatedAt: null, extra: true },
        }),
      )
      await expect(getMyAvailability('at-1')).resolves.toEqual({ slots: [{ day: 1, slot: 'tarde' }], updatedAt: null })
    })

    it('404 (el endpoint aún no existe): ApiError con status 404', async () => {
      stubFetch(errorResponse(404, { status: 'error', message: 'Ruta no encontrada' }))
      const error = await caught(getMyAvailability('at-1'))
      expect(error.status).toBe(404)
      expect(error.kind).toBe('http')
    })

    it('fallo de red: ApiError de red con el mensaje fijo en español', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
      const error = await caught(getMyAvailability('at-1'))
      expect(error.isNetworkError).toBe(true)
      expect(error.message).toBe(NETWORK_ERROR_MESSAGE)
    })

    it.each([
      ['sin envelope', { slots: [], updatedAt: null }],
      ['data nulo', { status: 'success', data: null }],
      ['slots no es una lista', { status: 'success', data: { slots: 'ninguno', updatedAt: null } }],
      ['día fuera de 1 a 7', { status: 'success', data: { slots: [{ day: 8, slot: 'noche' }], updatedAt: null } }],
      ['día no entero', { status: 'success', data: { slots: [{ day: 1.5, slot: 'noche' }], updatedAt: null } }],
      ['día como texto', { status: 'success', data: { slots: [{ day: '1', slot: 'noche' }], updatedAt: null } }],
      ['franja desconocida', { status: 'success', data: { slots: [{ day: 1, slot: 'madrugada' }], updatedAt: null } }],
      ['casilla nula', { status: 'success', data: { slots: [null], updatedAt: null } }],
      ['falta updatedAt', { status: 'success', data: { slots: [] } }],
      ['updatedAt numérico', { status: 'success', data: { slots: [], updatedAt: 1763505000 } }],
    ])('respuesta con otra forma (%s): ApiError de formato, no un objeto a medias', async (_name, body) => {
      stubFetch(okResponse(body))
      const error = await caught(getMyAvailability('at-1'))
      expect(error.kind).toBe('parse')
      expect(error.message).toBe(INVALID_RESPONSE_MESSAGE)
    })

    it('cuerpo vacío en un 200: ApiError de formato', async () => {
      stubFetch({ ok: true, status: 200, statusText: 'OK', text: async () => '' })
      expect((await caught(getMyAvailability('at-1'))).kind).toBe('parse')
    })
  })

  describe('saveMyAvailability', () => {
    it('PUT /api/users/me/availability con { slots } y devuelve la misma forma que el GET', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: mine }))
      const slots: AvailabilityCell[] = [
        { day: 2, slot: 'noche' },
        { day: 6, slot: 'manana' },
      ]

      await expect(saveMyAvailability('at-1', slots)).resolves.toEqual(mine)
      expect(fetchMock).toHaveBeenCalledWith(
        MINE,
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ slots }),
          headers: expect.objectContaining({ Authorization: 'Bearer at-1', 'Content-Type': 'application/json' }),
        }),
      )
    })

    it('slots vacío es válido ("no puedo ningún día") y se envía tal cual', async () => {
      const saved = { slots: [], updatedAt: '2026-11-18T22:30:00.000Z' }
      const fetchMock = stubFetch(okResponse({ status: 'success', data: saved }))

      await expect(saveMyAvailability('at-1', [])).resolves.toEqual(saved)
      expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"slots":[]}')
    })

    it('el cuerpo es estricto: solo day y slot, aunque la casilla traiga otras claves', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: mine }))
      const dirty = [{ day: 2, slot: 'noche', count: 3, members: null }] as unknown as AvailabilityCell[]

      await saveMyAvailability('at-1', dirty)
      expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"slots":[{"day":2,"slot":"noche"}]}')
    })

    it('un 400 (p. ej. duplicados) expone mensaje, status y errors en el ApiError', async () => {
      stubFetch(
        errorResponse(400, {
          status: 'error',
          message: 'Datos inválidos',
          errors: [{ field: 'slots', message: 'Hay casillas repetidas' }],
        }),
      )
      const error = await caught(saveMyAvailability('at-1', [{ day: 1, slot: 'tarde' }]))
      expect(error.status).toBe(400)
      expect(error.message).toBe('Datos inválidos')
      expect(error.errors).toEqual([{ field: 'slots', message: 'Hay casillas repetidas' }])
    })

    it('respuesta con otra forma tras guardar: ApiError de formato', async () => {
      stubFetch(okResponse({ status: 'success', data: { ok: true } }))
      expect((await caught(saveMyAvailability('at-1', []))).kind).toBe('parse')
    })

    it('el tope del contrato es 21 casillas (7 días × 3 franjas)', () => {
      expect(AVAILABILITY_MAX_SLOTS).toBe(21)
    })
  })

  describe('getTeamAvailability', () => {
    const captainView: TeamAvailability = {
      membersTotal: 8,
      membersAnswered: 2,
      slots: teamSlots([
        { userId: 'usr-1', name: 'Ana' },
        { userId: 'usr-2', name: 'Bob' },
      ]),
    }
    const playerView: TeamAvailability = { membersTotal: 8, membersAnswered: 0, slots: teamSlots(null) }

    it('GET /api/teams/:teamId/availability con Bearer; al capitán le llegan los miembros', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: captainView }))

      const summary = await getTeamAvailability('at-1', 'team-1')

      expect(summary).toEqual(captainView)
      expect(summary.slots).toHaveLength(21)
      expect(summary.slots[0]).toEqual({
        day: 1,
        slot: 'manana',
        count: 2,
        members: [
          { userId: 'usr-1', name: 'Ana' },
          { userId: 'usr-2', name: 'Bob' },
        ],
      })
      expect(fetchMock).toHaveBeenCalledWith(
        `${BASE}/api/teams/team-1/availability`,
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
        }),
      )
    })

    it('a un jugador `members` le llega null en cada casilla', async () => {
      stubFetch(okResponse({ status: 'success', data: playerView }))
      const summary = await getTeamAvailability('at-1', 'team-1')
      expect(summary).toEqual(playerView)
      expect(summary.slots.every((cell) => cell.members === null)).toBe(true)
    })

    it('codifica el id del equipo en la ruta y pasa la señal de aborto', async () => {
      const fetchMock = stubFetch(okResponse({ status: 'success', data: playerView }))
      const controller = new AbortController()

      await getTeamAvailability('at-1', 'a/b c', controller.signal)

      expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/teams/a%2Fb%20c/availability`)
      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
    })

    it('sin PII: de cada miembro solo quedan userId y name', async () => {
      const leaky = {
        membersTotal: 1,
        membersAnswered: 1,
        slots: [{ day: 1, slot: 'manana', count: 1, members: [{ userId: 'usr-1', name: 'Ana', email: 'ana@example.com' }] }],
      }
      stubFetch(okResponse({ status: 'success', data: leaky }))

      const summary = await getTeamAvailability('at-1', 'team-1')
      expect(summary.slots[0]?.members).toEqual([{ userId: 'usr-1', name: 'Ana' }])
    })

    it('quien no es miembro recibe 404, igual que un equipo inexistente', async () => {
      stubFetch(errorResponse(404, { status: 'error', message: 'Equipo no encontrado' }))
      const error = await caught(getTeamAvailability('at-1', 'team-9'))
      expect(error.status).toBe(404)
      expect(error.message).toBe('Equipo no encontrado')
    })

    it.each([
      ['data nulo', null],
      ['falta membersTotal', { membersAnswered: 0, slots: [] }],
      ['membersAnswered negativo', { membersTotal: 3, membersAnswered: -1, slots: [] }],
      ['slots no es una lista', { membersTotal: 3, membersAnswered: 1, slots: {} }],
      ['casilla sin count', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'manana', members: null }] }],
      ['count no entero', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'manana', count: 0.5, members: null }] }],
      ['casilla sin members', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'manana', count: 1 }] }],
      ['members no es una lista', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'manana', count: 1, members: 'Ana' }] }],
      ['miembro sin nombre', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'manana', count: 1, members: [{ userId: 'usr-1' }] }] }],
      ['franja desconocida', { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'siesta', count: 0, members: null }] }],
    ])('respuesta con otra forma (%s): ApiError de formato', async (_name, data) => {
      stubFetch(okResponse({ status: 'success', data }))
      const error = await caught(getTeamAvailability('at-1', 'team-1'))
      expect(error.kind).toBe('parse')
      expect(error.message).toBe(INVALID_RESPONSE_MESSAGE)
    })
  })
})
