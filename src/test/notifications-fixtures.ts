import type { NotificationView, UnreadCount } from '../services/notifications'

/** Fixtures de notificaciones (SCRUM-196, excluidas de cobertura). Forma del contrato SCRUM-192 §2. */
export const notifMatch = {
  id: 'm-7',
  homeTeamName: 'Deportivo Ñuñoa',
  awayTeamName: 'Halcones del Barrio',
  // 20:00 en Chile (UTC−3).
  startAt: '2030-10-26T23:00:00.000Z',
  venueName: 'Sintética Pedro de Valdivia',
}

export function makeNotification(overrides: Partial<NotificationView> = {}): NotificationView {
  return {
    id: 'n-1',
    type: 'CHALLENGE_RECEIVED',
    category: 'partidos',
    read: false,
    createdAt: '2026-11-12T22:00:00.000Z',
    actor: { name: 'Marcela Vidal' },
    actorCount: 1,
    team: null,
    match: notifMatch,
    post: null,
    comment: null,
    ...overrides,
  }
}

export function makeUnread(partidos = 0, muro = 0, equipo = 0): UnreadCount {
  return { total: partidos + muro + equipo, byCategory: { partidos, muro, equipo } }
}

export const commentNotification = makeNotification({
  id: 'n-c',
  type: 'POST_COMMENT',
  category: 'muro',
  actor: { name: 'Javier Pérez' },
  match: null,
  post: { id: 'p-1', excerpt: 'Sábado 20:00 contra Ñuñoa' },
  comment: { id: 'c-2', excerpt: 'Yo llevo las pecheras' },
})

export const cheerNotification = makeNotification({
  id: 'n-v',
  type: 'POST_CHEER',
  category: 'muro',
  read: true,
  actor: { name: 'Camila Rojas' },
  actorCount: 7,
  match: null,
  post: { id: 'p-1', excerpt: 'Buscamos rival para el sábado' },
})

export const joinedNotification = makeNotification({
  id: 'n-j',
  type: 'TEAM_MEMBER_JOINED',
  category: 'equipo',
  read: true,
  actor: { name: 'Tomás Fuentes' },
  team: { id: 't-1', name: 'Halcones del Barrio' },
  match: null,
})
