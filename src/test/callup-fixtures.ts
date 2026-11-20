import type { Callup, CallupPlayer } from '../services/callup'

/** Fixtures de la convocatoria (SCRUM-227; excluidas de cobertura). */

export function callupPlayer(overrides: Partial<CallupPlayer> = {}): CallupPlayer {
  return {
    userId: 'usr-2',
    name: 'Beto',
    isCaptain: false,
    role: 'titular',
    response: null,
    respondedAt: null,
    ...overrides,
  }
}

/** Ana (usr-1) capitanea Halcones; Beto titular que va, Caro titular sin responder, Dani en banca que no puede. */
export function makeCallup(overrides: Partial<Callup> = {}): Callup {
  const players = overrides.players ?? [
    callupPlayer({ userId: 'usr-1', name: 'Ana', isCaptain: true, role: 'titular', response: 'voy', respondedAt: '2026-11-18T12:00:00.000Z' }),
    callupPlayer({ userId: 'usr-2', name: 'Beto', role: 'titular', response: 'voy', respondedAt: '2026-11-18T12:00:00.000Z' }),
    callupPlayer({ userId: 'usr-3', name: 'Caro', role: 'titular' }),
    callupPlayer({ userId: 'usr-4', name: 'Dani', role: 'banca', response: 'no_puedo', respondedAt: '2026-11-18T12:00:00.000Z' }),
  ]
  return {
    teamId: 'team-1',
    teamName: 'Halcones',
    canEdit: true,
    closed: false,
    players,
    counts: { titulares: 3, banca: 1, voy: 2, noPuedo: 1, sinResponder: 1 },
    mine: { role: 'titular', response: 'voy' },
    notConvened: [{ userId: 'usr-5', name: 'Eli' }],
    ...overrides,
  }
}

/** La misma convocatoria vista por Caro (jugadora titular, sin responder). */
export function playerCallup(overrides: Partial<Callup> = {}): Callup {
  return makeCallup({ canEdit: false, notConvened: null, mine: { role: 'titular', response: null }, ...overrides })
}
