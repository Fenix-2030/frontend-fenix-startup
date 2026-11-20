export const ROUTES = {
  home: '/',
  /** SCRUM-172: inicio con sesión. */
  muro: '/muro',
  /** SCRUM-196: publicación abierta desde una notificación. */
  muroPost: '/muro/p/:postId',
  /** SCRUM-196: lista de notificaciones (sin pestaña propia: se entra por la campana del muro). */
  notifications: '/notificaciones',
  login: '/login',
  register: '/registro',
  profile: '/profile',
  /** SCRUM-225: "¿Cuándo puedes jugar?" (mi disponibilidad semanal; se entra desde Mi perfil). */
  availability: '/disponibilidad',
  teams: '/teams',
  teamsNew: '/teams/new',
  teamDetail: '/teams/:teamId',
  venues: '/venues',
  venuesNew: '/venues/new',
  venueDetail: '/venues/:venueId',
  venueEdit: '/venues/:venueId/edit',
  /** SCRUM-223: precio de la cancha (solo el dueño). */
  venuePrice: '/venues/:venueId/precio',
  matches: '/partidos',
  matchesNew: '/partidos/nuevo',
  matchDetail: '/partidos/:matchId',
  /** SCRUM-194: capitán, "Suma a tu gente". */
  teamInvite: '/teams/:teamId/invitar',
  /** SCRUM-203: pizarra táctica 3D (formación del equipo; el capitán la edita). */
  teamFormation: '/teams/:teamId/formacion',
  /** SCRUM-194: invitación por enlace (pública, noindex). */
  invite: '/i/:token',
  /** SCRUM-198: cierre del partido (cargar resultado, espera, cartel y disputa). */
  matchResult: '/partidos/:matchId/resultado',
  /** SCRUM-229: "¿Quiénes llegaron?" (asistencia del equipo propio). */
  matchAttendance: '/partidos/:matchId/asistencia',
  /** SCRUM-227: convocatoria (el capitán arma, el jugador responde). */
  matchCallup: '/partidos/:matchId/convocatoria',
} as const

/** Path concreto del detalle de un equipo (para navigate/link). */
export function teamDetailPath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}`
}

/** Path concreto de "Suma a tu gente" (invitar por enlace, SCRUM-194). */
export function teamInvitePath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}/invitar`
}

/** Path concreto de la pizarra táctica del equipo (SCRUM-203). */
export function teamFormationPath(teamId: string): string {
  return `/teams/${encodeURIComponent(teamId)}/formacion`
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

/** Path concreto del precio de una cancha (SCRUM-223). */
export function venuePricePath(venueId: string): string {
  return `/venues/${encodeURIComponent(venueId)}/precio`
}

/** Path concreto del detalle de un partido. */
export function matchDetailPath(matchId: string): string {
  return `/partidos/${encodeURIComponent(matchId)}`
}

/** Path concreto del cierre de un partido (SCRUM-198). */
export function matchResultPath(matchId: string): string {
  return `/partidos/${encodeURIComponent(matchId)}/resultado`
}

/** Path concreto de la asistencia de un partido (SCRUM-229); `teamId` si estás en los dos equipos. */
export function matchAttendancePath(matchId: string, teamId?: string): string {
  const base = `/partidos/${encodeURIComponent(matchId)}/asistencia`
  return teamId ? `${base}?${new URLSearchParams({ teamId }).toString()}` : base
}

/** Path concreto de la convocatoria de un partido (SCRUM-227). */
export function matchCallupPath(matchId: string): string {
  return `/partidos/${encodeURIComponent(matchId)}/convocatoria`
}

/** SCRUM-234: parámetros con que el panel del capitán abre el flujo en el día con más gente. */
export const NEW_MATCH_DAY_PARAM = 'dia'
export const NEW_MATCH_SLOT_PARAM = 'franja'

/**
 * Path de la propuesta de partido; `teamId` preselecciona el equipo proponente y
 * `venueId` (SCRUM-118, "Jugar aquí") la cancha. `when` (SCRUM-234) preselecciona el día
 * ("YYYY-MM-DD", en Chile) y la franja del horario.
 */
export function newMatchPath(
  teamId?: string,
  venueId?: string,
  when?: { day: string; slot?: string | null },
): string {
  const query = new URLSearchParams()
  if (teamId) query.set('teamId', teamId)
  if (venueId) query.set('venueId', venueId)
  if (when?.day) {
    query.set(NEW_MATCH_DAY_PARAM, when.day)
    if (when.slot) query.set(NEW_MATCH_SLOT_PARAM, when.slot)
  }
  const qs = query.toString()
  return qs ? `/partidos/nuevo?${qs}` : '/partidos/nuevo'
}

/**
 * SCRUM-196 · Path de una publicación abierta; `commentId` resalta ese comentario
 * (`?comentario=`).
 */
export function muroPostPath(postId: string, commentId?: string): string {
  const base = `/muro/p/${encodeURIComponent(postId)}`
  return commentId ? `${base}?comentario=${encodeURIComponent(commentId)}` : base
}

/** SCRUM-199 · Muro con el composer abierto y el resultado de `matchId` adjunto (`?resultado=`). */
export function muroPublishResultPath(matchId: string): string {
  return `/muro?resultado=${encodeURIComponent(matchId)}`
}
