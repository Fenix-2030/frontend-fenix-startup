import type { MemberView, TeamDetail, TeamSummary } from '../services/teams'

/**
 * Fixtures compartidas de los tests de equipos (excluidas de cobertura).
 * El access token simulado es un JWT real en forma (header.payload.signature,
 * payload base64url) para que decodeJwtSubject pueda leer el `sub`.
 */

export const CAPTAIN_ID = 'usr-1'
export const PLAYER_ID = 'usr-2'

export function makeAccessToken(sub = CAPTAIN_ID): string {
  const payload = btoa(JSON.stringify({ sub, email: 'ana@example.com', type: 'access' }))
  return `header.${payload}.signature`
}

export const teamSummary: TeamSummary = {
  id: 'team-1',
  name: 'Los Pumas',
  sport: 'futbol',
  logoUrl: null,
  memberCount: 2,
  myRole: 'capitan',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [{ id: 'nunoa', nombre: 'Ñuñoa' }],
}

export const secondTeamSummary: TeamSummary = {
  id: 'team-2',
  name: 'Rápidos',
  sport: 'basquetbol',
  logoUrl: 'https://cdn.example/rapidos.png',
  memberCount: 5,
  myRole: 'jugador',
  createdAt: '2026-10-02T00:00:00.000Z',
  comunas: [],
}

export const captainMember: MemberView = {
  userId: CAPTAIN_ID,
  role: 'capitan',
  joinedAt: '2026-10-01T00:00:00.000Z',
  user: { id: CAPTAIN_ID, email: 'ana@example.com', name: 'Ana' },
}

export const playerMember: MemberView = {
  userId: PLAYER_ID,
  role: 'jugador',
  joinedAt: '2026-10-05T00:00:00.000Z',
  user: { id: PLAYER_ID, email: 'bob@example.com', name: 'Bob' },
}

export function makeTeamDetail(overrides: Partial<TeamDetail> = {}): TeamDetail {
  return {
    id: 'team-1',
    name: 'Los Pumas',
    sport: 'futbol',
    logoUrl: null,
    archived: false,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    members: [captainMember, playerMember],
    comunas: [],
    ...overrides,
  }
}
