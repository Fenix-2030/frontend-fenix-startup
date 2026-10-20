export const ROUTES = {
  home: '/',
  login: '/login',
  register: '/registro',
  teams: '/teams',
  teamsNew: '/teams/new',
  teamDetail: '/teams/:teamId',
} as const

/** Path concreto del detalle de un equipo (para navigate/link). */
export function teamDetailPath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}`
}
