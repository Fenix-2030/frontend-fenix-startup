import type { InviteJoined, InviteLink, InviteView } from '../services/invites'

/** Fixtures de la invitación por enlace (SCRUM-194), con los datos de ejemplo del lienzo. */
const DAY_MS = 24 * 60 * 60_000

export const INVITE_TOKEN = 'HB-7K2M'

export function makeInviteLink(overrides: Partial<InviteLink> = {}): InviteLink {
  return {
    token: INVITE_TOKEN,
    url: `https://fenix.app/i/${INVITE_TOKEN}`,
    // 6,5 días: se lee "Vence en 7 días" sin depender del milisegundo en que corre el test.
    expiresAt: new Date(Date.now() + 6.5 * DAY_MS).toISOString(),
    slotsLeft: 3,
    createdAt: new Date(Date.now() - 0.5 * DAY_MS).toISOString(),
    ...overrides,
  }
}

export const joinedPeople: InviteJoined[] = [
  { userId: 'usr-8', name: 'Tomás Fuentes', joinedAt: '2026-11-10T19:20:00.000Z' },
  { userId: 'usr-9', name: 'Seba Araya', joinedAt: '2026-11-09T15:00:00.000Z' },
]

export function makeInviteView(overrides: Partial<InviteView> = {}): InviteView {
  return {
    team: { id: 'team-1', name: 'Halcones del Barrio', sport: 'futbol', comuna: 'Providencia', memberCount: 5, maxMembers: 8 },
    invitedBy: { name: 'Marcela Vidal' },
    nextMatch: { rivalName: 'Deportivo Ñuñoa', startAt: '2026-11-21T23:00:00.000Z', venueName: 'Sintética Pedro de Valdivia' },
    expiresAt: '2026-11-23T18:00:00.000Z',
    slotsLeft: 3,
    ...overrides,
  }
}
