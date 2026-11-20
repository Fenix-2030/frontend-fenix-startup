import { describe, expect, it } from 'vitest'
import type { MemberView } from '../../services/teams'
import { makeMatch } from '../../test/matches-fixtures'
import {
  FORMAT_SLOTS,
  callupPath,
  formatSlots,
  orderedMembers,
  pizarraModel,
  readinessSteps,
  rivalName,
  roleOf,
  shortName,
  teamFormat,
  upcomingTeamMatches,
} from './panel'

function m(id: string, role: MemberView['role'] = 'jugador', joinedAt = '2026-10-10T00:00:00.000Z'): MemberView {
  return { userId: id, role, joinedAt, user: { id, name: `Nombre ${id}` } }
}

describe('teamFormat / formatSlots (AC5)', () => {
  it('cupos por formato: f5=5, f7=7, f11=11', () => {
    expect(FORMAT_SLOTS).toEqual({ f5: 5, f7: 7, f11: 11 })
    expect(formatSlots('f7')).toBe(7)
    expect(formatSlots(null)).toBeNull()
  })

  it('solo fútbol con token válido; ausente, null o desconocido = sin formato', () => {
    expect(teamFormat({ sport: 'futbol', format: 'f11' })).toBe('f11')
    expect(teamFormat({ sport: 'futbol' })).toBeNull()
    expect(teamFormat({ sport: 'futbol', format: null })).toBeNull()
    expect(teamFormat({ sport: 'futbol', format: 'f9' })).toBeNull()
    expect(teamFormat({ sport: 'basquetbol', format: 'f5' })).toBeNull()
  })
})

describe('orderedMembers', () => {
  it('capitán primero y luego por fecha de ingreso', () => {
    const list = [m('b', 'jugador', '2026-10-03'), m('c', 'capitan', '2026-10-09'), m('a', 'jugador', '2026-10-01')]
    expect(orderedMembers(list).map((x) => x.userId)).toEqual(['c', 'a', 'b'])
  })
})

describe('pizarraModel', () => {
  it('F7 con 2 miembros: 2 ubicados (capitán primero), 5 cupos libres numerados', () => {
    const model = pizarraModel('f7', [m('p'), m('c', 'capitan')])
    expect(model.slots).toHaveLength(7)
    expect(model.placed).toBe(2)
    expect(model.free).toBe(5)
    expect(model.extra).toBe(0)
    expect(model.slots[0]).toMatchObject({ kind: 'player', member: { userId: 'c' } })
    expect(model.slots.filter((s) => s.kind === 'free').map((s) => (s.kind === 'free' ? s.index : 0))).toEqual([1, 2, 3, 4, 5])
    expect(model.description).toBe('Pizarra Fútbol 7: 2 jugadores ubicados y 5 cupos libres.')
  })

  it('más miembros que cupos: sin cupos libres y el resto cuenta como extra (no hay tope)', () => {
    const members = Array.from({ length: 7 }, (_, i) => m(`u${i}`))
    const model = pizarraModel('f5', members)
    expect(model.free).toBe(0)
    expect(model.extra).toBe(2)
    expect(model.description).toBe('Pizarra Fútbol 5: 5 jugadores ubicados y 0 cupos libres.')
  })

  it('singular: 1 jugador ubicado y 1 cupo libre', () => {
    const members = Array.from({ length: 10 }, (_, i) => m(`u${i}`))
    expect(pizarraModel('f11', members).description).toBe('Pizarra Fútbol 11: 10 jugadores ubicados y 1 cupo libre.')
    expect(pizarraModel('f5', [m('c', 'capitan')]).description).toBe('Pizarra Fútbol 5: 1 jugador ubicado y 4 cupos libres.')
  })

  it('posiciones dentro de la cancha (0–100) y arquero abajo', () => {
    const model = pizarraModel('f11', [])
    for (const slot of model.slots) {
      expect(slot.left).toBeGreaterThan(0)
      expect(slot.left).toBeLessThan(100)
      expect(slot.top).toBeGreaterThan(0)
      expect(slot.top).toBeLessThan(100)
    }
    expect(model.slots[0].top).toBe(89)
    expect(Math.max(...model.slots.map((s) => s.top))).toBeLessThanOrEqual(90)
  })
})

describe('readinessSteps (AC2, AC5)', () => {
  const base = { sport: 'futbol' as const, comunas: [], members: [m('c', 'capitan')] }

  it('equipo recién creado: solo el primer paso', () => {
    const steps = readinessSteps({ team: { ...base, format: 'f7' }, hasMatch: false })
    expect(steps.map((s) => [s.id, s.done])).toEqual([
      ['creado', true],
      ['comuna', false],
      ['plantilla', false],
      ['partido', false],
    ])
    expect(steps[2].label).toBe('Plantilla completa · 1 de 7')
  })

  it('todo listo: comuna, plantilla completa y un partido', () => {
    const members = Array.from({ length: 5 }, (_, i) => m(`u${i}`))
    const steps = readinessSteps({
      team: { ...base, format: 'f5', members, comunas: [{ id: 'pac', nombre: 'PAC' }, { id: 'sm', nombre: 'San Miguel' }] },
      hasMatch: true,
    })
    expect(steps.every((s) => s.done)).toBe(true)
    expect(steps[1].label).toBe('Comuna definida: PAC, San Miguel')
    expect(steps[2].label).toBe('Plantilla completa · 5 de 5')
  })

  it('más miembros que cupos: N de M no pasa de M', () => {
    const members = Array.from({ length: 9 }, (_, i) => m(`u${i}`))
    expect(readinessSteps({ team: { ...base, format: 'f7', members }, hasMatch: null })[2].label).toBe(
      'Plantilla completa · 7 de 7',
    )
  })

  it('sin formato: texto neutro, hecho con capitán + 1', () => {
    expect(readinessSteps({ team: base, hasMatch: null })[2]).toEqual({
      id: 'plantilla',
      label: 'Plantilla armada · 1 miembro',
      done: false,
    })
    expect(
      readinessSteps({ team: { ...base, sport: 'basquetbol', members: [m('c', 'capitan'), m('p')] }, hasMatch: null })[2],
    ).toEqual({ id: 'plantilla', label: 'Plantilla armada · 2 miembros', done: true })
  })

  it('partidos aún sin cargar (null) = pendiente', () => {
    expect(readinessSteps({ team: base, hasMatch: null })[3].done).toBe(false)
  })
})

describe('upcomingTeamMatches / rivalName', () => {
  const now = Date.parse('2030-01-01T00:00:00Z')

  it('solo propuestos o confirmados del equipo, futuros y por fecha', () => {
    const list = [
      makeMatch({ id: 'tarde', startAt: '2030-03-01T00:00:00.000Z', status: 'confirmado' }),
      makeMatch({ id: 'pronto', startAt: '2030-02-01T00:00:00.000Z' }),
      makeMatch({ id: 'cancelado', status: 'cancelado' }),
      makeMatch({ id: 'pasado', startAt: '2029-12-01T00:00:00.000Z' }),
      makeMatch({ id: 'roto', startAt: 'no-es-fecha' }),
      makeMatch({ id: 'ajeno', teams: [{ id: 'x', name: 'X', sport: 'futbol', logoUrl: null, side: 'proponente' }] }),
    ]
    expect(upcomingTeamMatches(list, 'team-1', now).map((x) => x.id)).toEqual(['pronto', 'tarde'])
  })

  it('rival = el otro equipo; sin otro equipo, "Por definir"', () => {
    expect(rivalName(makeMatch(), 'team-1')).toBe('Leones')
    expect(rivalName(makeMatch(), 'team-2')).toBe('Halcones')
    expect(rivalName(makeMatch({ teams: [] }), 'team-1')).toBe('Por definir')
  })
})

describe('utilidades', () => {
  it('callupPath codifica el id', () => {
    expect(callupPath('m 1')).toBe('/partidos/m%201/convocatoria')
  })

  it('roleOf', () => {
    const members = [m('c', 'capitan'), m('p')]
    expect(roleOf(members, 'c')).toBe('capitan')
    expect(roleOf(members, 'p')).toBe('jugador')
    expect(roleOf(members, 'z')).toBeNull()
    expect(roleOf(members, null)).toBeNull()
  })

  it('shortName', () => {
    expect(shortName('Maikol Vidal')).toBe('Maikol')
    expect(shortName('  Seba  ')).toBe('Seba')
    expect(shortName('')).toBe('')
  })
})
