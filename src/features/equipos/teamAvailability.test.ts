import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bestCell,
  cellCount,
  dayMax,
  fetchMyAvailability,
  fetchTeamAvailability,
  parseMyAvailability,
  parseTeamAvailability,
  summarizeMyAvailability,
} from './teamAvailability'
import type { TeamAvailability } from './teamAvailability'

function team(counts: Record<string, number>): TeamAvailability {
  const slots = []
  for (let day = 1; day <= 7; day += 1) {
    for (const slot of ['manana', 'tarde', 'noche'] as const) {
      slots.push({ day, slot, count: counts[`${day}-${slot}`] ?? 0 })
    }
  }
  return { membersTotal: 6, membersAnswered: 3, slots }
}

describe('parseTeamAvailability', () => {
  it('acepta el envelope y descarta `members` (solo se usan conteos)', () => {
    const parsed = parseTeamAvailability({
      status: 'success',
      data: { membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'noche', count: 1, members: null }] },
    })
    expect(parsed).toEqual({ membersTotal: 3, membersAnswered: 1, slots: [{ day: 1, slot: 'noche', count: 1 }] })
  })

  it('forma inesperada → null (el bloque no se muestra)', () => {
    expect(parseTeamAvailability(null)).toBeNull()
    expect(parseTeamAvailability({ membersTotal: 1 })).toBeNull()
    expect(parseTeamAvailability({ membersTotal: 1, membersAnswered: 0, slots: [{ day: 8, slot: 'noche', count: 0 }] })).toBeNull()
    expect(parseTeamAvailability({ membersTotal: 1, membersAnswered: 0, slots: [{ day: 1, slot: 'madrugada', count: 0 }] })).toBeNull()
    expect(parseTeamAvailability({ membersTotal: 1, membersAnswered: 0, slots: [{ day: 1, slot: 'noche', count: -1 }] })).toBeNull()
  })
})

describe('parseMyAvailability', () => {
  it('con y sin envelope', () => {
    const data = { slots: [{ day: 6, slot: 'tarde' }], updatedAt: '2026-11-18T00:00:00.000Z' }
    expect(parseMyAvailability({ status: 'success', data })).toEqual(data)
    expect(parseMyAvailability({ slots: [], updatedAt: null })).toEqual({ slots: [], updatedAt: null })
  })

  it('forma inesperada → null', () => {
    expect(parseMyAvailability({ slots: 'x', updatedAt: null })).toBeNull()
    expect(parseMyAvailability({ slots: [], updatedAt: 5 })).toBeNull()
    expect(parseMyAvailability({ slots: [{ day: 0, slot: 'tarde' }], updatedAt: null })).toBeNull()
  })
})

describe('conteos', () => {
  const availability = team({ '6-noche': 3, '6-tarde': 1, '2-noche': 3 })

  it('cellCount, dayMax', () => {
    expect(cellCount(availability, 6, 'noche')).toBe(3)
    expect(cellCount({ ...availability, slots: [] }, 6, 'noche')).toBe(0)
    expect(dayMax(availability, 6)).toBe(3)
    expect(dayMax(availability, 1)).toBe(0)
  })

  it('bestCell: la casilla con más gente; empate → la primera de la semana; nadie → null', () => {
    expect(bestCell(availability)).toEqual({ day: 2, slot: 'noche', count: 3 })
    expect(bestCell(team({}))).toBeNull()
  })
})

describe('summarizeMyAvailability', () => {
  it('nunca la guardó / no puede ningún día', () => {
    expect(summarizeMyAvailability({ slots: [], updatedAt: null })).toBe('Aún no la marcas.')
    expect(summarizeMyAvailability({ slots: [], updatedAt: '2026-11-18T00:00:00.000Z' })).toBe('Marcaste que no puedes ningún día.')
  })

  it('agrupa días con las mismas franjas, en orden de la semana', () => {
    const updatedAt = '2026-11-18T00:00:00.000Z'
    expect(
      summarizeMyAvailability({
        updatedAt,
        slots: [
          { day: 7, slot: 'manana' },
          { day: 7, slot: 'tarde' },
          { day: 7, slot: 'noche' },
          { day: 4, slot: 'noche' },
          { day: 2, slot: 'noche' },
          { day: 6, slot: 'manana' },
          { day: 6, slot: 'tarde' },
          { day: 6, slot: 'noche' },
          { day: 5, slot: 'noche' },
        ],
      }),
    ).toBe('Mar, jue y vie noche · sáb y dom todo el día')
    expect(summarizeMyAvailability({ updatedAt, slots: [{ day: 1, slot: 'tarde' }, { day: 1, slot: 'manana' }] })).toBe(
      'Lun mañana y tarde',
    )
  })
})

describe('clientes HTTP', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', 'http://api.test')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('GET /api/teams/:teamId/availability con Bearer', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'success', data: { membersTotal: 1, membersAnswered: 0, slots: [] } }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchTeamAvailability('tok', 'team 1')).resolves.toEqual({ membersTotal: 1, membersAnswered: 0, slots: [] })
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/teams/team%201/availability')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('404 se propaga como error (el hook lo trata como "sin dato")', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'error', message: 'No' }), { status: 404 })))
    await expect(fetchTeamAvailability('tok', 'team-1')).rejects.toMatchObject({ status: 404 })
  })

  it('GET /api/users/me/availability', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'success', data: { slots: [], updatedAt: null } }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchMyAvailability('tok')).resolves.toEqual({ slots: [], updatedAt: null })
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/users/me/availability')
  })
})
