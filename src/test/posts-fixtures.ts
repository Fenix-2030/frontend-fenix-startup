import type { PostView } from '../services/posts'

/** Fixtures del muro (SCRUM-172, excluidas de cobertura). Forma exacta del contrato SCRUM-169. */
export function makePost(overrides: Partial<PostView> = {}): PostView {
  return {
    id: 'p-1',
    body: 'Ganamos 3-1, gracias a todos',
    createdAt: '2026-11-12T22:00:00.000Z',
    author: { id: 'usr-2', nombre: 'Bruno Díaz' },
    audience: { type: 'comuna', comuna: { id: 'c-1', name: 'Ñuñoa' } },
    match: null,
    cheersCount: 0,
    cheeredByMe: false,
    commentsCount: 0,
    canDelete: false,
    ...overrides,
  }
}

export function makePostMatch(status: 'propuesto' | 'confirmado' | 'rechazado' | 'cancelado' = 'confirmado') {
  return {
    id: 'm-9',
    status,
    // 18:00 en Chile (UTC−3).
    startAt: '2030-10-26T21:00:00.000Z',
    endAt: '2030-10-26T22:30:00.000Z',
    venue: { id: 'v-1', name: 'Cancha Ñuñoa' },
    teams: { proponente: { id: 't-1', name: 'Halcones' }, rival: { id: 't-2', name: 'Leones Azules' } },
  }
}
