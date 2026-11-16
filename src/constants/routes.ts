export const ROUTES = {
  home: '/',
  /** SCRUM-172: inicio con sesión. */
  muro: '/muro',
  login: '/login',
  register: '/registro',
  profile: '/profile',
  teams: '/teams',
  teamsNew: '/teams/new',
  teamDetail: '/teams/:teamId',
  venues: '/venues',
  venuesNew: '/venues/new',
  venueDetail: '/venues/:venueId',
  venueEdit: '/venues/:venueId/edit',
  matches: '/partidos',
  matchesNew: '/partidos/nuevo',
  matchDetail: '/partidos/:matchId',
  /** SCRUM-194: capitán, "Suma a tu gente". */
  teamInvite: '/teams/:teamId/invitar',
  /** SCRUM-194: invitación por enlace (pública, noindex). */
  invite: '/i/:token',
} as const

/** Path concreto del detalle de un equipo (para navigate/link). */
export function teamDetailPath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}`
}

/** Path concreto de "Suma a tu gente" (invitar por enlace, SCRUM-194). */
export function teamInvitePath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}/invitar`
}

/** Path concreto de una invitación por enlace (SCRUM-194). */
export function invitePath(token: string): string {
  return `/i/${encodeURIComponent(token)}`
}

/** Path concreto del detalle de una cancha. */
export function venueDetailPath(venueId: string): string {
  return `/venues/${encodeURIComponent(venueId)}`
}

/** Path concreto de la edición de una cancha. */
export function venueEditPath(venueId: string): string {
  return `/venues/${encodeURIComponent(venueId)}/edit`
}

/** Path concreto del detalle de un partido. */
export function matchDetailPath(matchId: string): string {
  return `/partidos/${encodeURIComponent(matchId)}`
}

/**
 * Path de la propuesta de partido; `teamId` preselecciona el equipo proponente y
 * `venueId` (SCRUM-118, "Jugar aquí") la cancha.
 */
export function newMatchPath(teamId?: string, venueId?: string): string {
  const query = new URLSearchParams()
  if (teamId) query.set('teamId', teamId)
  if (venueId) query.set('venueId', venueId)
  const qs = query.toString()
  return qs ? `/partidos/nuevo?${qs}` : '/partidos/nuevo'
}
