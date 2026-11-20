import type { MatchDetail, MatchListData, MatchSummary, MatchViewer } from '../services/matches'
import type { RivalTeam, RivalsPage } from '../services/teams'
import type { VenueListData, VenueSummary } from '../services/venues'

/** Fixtures compartidas de los tests de partidos (excluidas de cobertura). */

export const NO_VIEWER: MatchViewer = {
  isOwner: false,
  myTeamSide: null,
  canAccept: false,
  canReject: false,
  canCancel: false,
}

export function makeMatch(overrides: Partial<MatchSummary> = {}): MatchSummary {
  return {
    id: 'm-1',
    sport: 'futbol',
    status: 'propuesto',
    // 18:00–19:30 en Chile (UTC−3), explícito: la UI muestra la hora de Chile (SCRUM-127).
    startAt: '2030-10-26T21:00:00.000Z',
    endAt: '2030-10-26T22:30:00.000Z',
    createdAt: '2026-10-20T00:00:00.000Z',
    venue: { id: 'v-1', name: 'Cancha Ñuñoa', address: 'Av. Grecia 2001', city: 'Santiago' },
    teams: [
      { id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: 'proponente' },
      { id: 'team-2', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'rival' },
    ],
    ownerId: 'usr-1',
    viewer: { ...NO_VIEWER },
    ...overrides,
  }
}

export function makeMatchDetail(overrides: Partial<MatchDetail> = {}): MatchDetail {
  return {
    ...makeMatch(),
    updatedAt: '2026-10-20T00:00:00.000Z',
    owner: { id: 'usr-1', name: 'Ana' },
    cancellation: null,
    ...overrides,
  }
}

export function matchPage(matches: MatchSummary[], total = matches.length, offset = 0): MatchListData {
  return { matches, total, limit: 20, offset }
}

export function makeRival(id: string, name: string, sharedComunas = 0): RivalTeam {
  return {
    id,
    name,
    sport: 'futbol',
    logoUrl: null,
    comunas: sharedComunas > 0 ? [{ id: 'nunoa', nombre: 'Ñuñoa' }] : [{ id: 'maipu', nombre: 'Maipú' }],
    sharedComunas,
  }
}

export function rivalsPage(teams: RivalTeam[], total = teams.length, offset = 0, teamHasComunas = true): RivalsPage {
  return { teams, total, limit: 20, offset, teamHasComunas }
}

export function makeVenue(id: string, name: string, inTeamComunas?: boolean): VenueSummary {
  return {
    id,
    name,
    sports: ['futbol'],
    city: 'Santiago',
    address: 'Av. Grecia 2001',
    photos: [],
    lat: null,
    lng: null,
    createdAt: '2026-10-20T00:00:00.000Z',
    comuna: { id: 'nunoa', nombre: 'Ñuñoa' },
    ...(inTeamComunas === undefined ? {} : { inTeamComunas }),
  }
}

export function venuesPage(venues: VenueSummary[], total = venues.length, offset = 0): VenueListData {
  return { venues, total, limit: 10, offset }
}
