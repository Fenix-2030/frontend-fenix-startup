import { describe, expect, it } from 'vitest'
import {
  cheerNotification,
  commentNotification,
  joinedNotification,
  makeNotification,
  makeUnread,
  notifMatch,
} from '../../test/notifications-fixtures'
import {
  badgeText,
  bellLabel,
  filterCount,
  isToastType,
  matchWhen,
  notificationPath,
  notificationSentence,
  notificationText,
  toastText,
  unreadLabel,
} from './notifText'

const WHEN = 'sáb 26 oct · 20:00 · Sintética Pedro de Valdivia'

describe('notifText · texto por tipo (SPEC SCRUM-192)', () => {
  it('desafío recibido: el que propone es home; lleva "Responder"', () => {
    expect(notificationText(makeNotification())).toEqual({
      lead: 'Deportivo Ñuñoa',
      rest: 'desafió a Halcones del Barrio',
      detail: WHEN,
      action: 'Responder',
      icon: 'versus',
      tone: 'amarillo',
    })
  })

  it('desafío recibido sin partido: nombra al actor', () => {
    const text = notificationText(makeNotification({ match: null }))
    expect(notificationSentence(text)).toBe('Marcela Vidal te desafió')
    expect(text.detail).toBeNull()
  })

  it('desafío sin partido pero con `team` (equipo del actor): nombra al equipo', () => {
    const team = { id: 't-9', name: 'Los Cóndores' }
    expect(notificationSentence(notificationText(makeNotification({ match: null, team })))).toBe('Los Cóndores te desafió')
    expect(notificationText(makeNotification({ type: 'CHALLENGE_ACCEPTED', match: null, team })).lead).toBe('Los Cóndores')
    expect(notificationText(makeNotification({ type: 'CHALLENGE_DECLINED', match: null, team })).lead).toBe('Los Cóndores')
    expect(toastText(makeNotification({ match: null, team })).detail).toBe('Los Cóndores')
  })

  it('desafío aceptado y rechazado: responde el rival (away)', () => {
    const accepted = notificationText(makeNotification({ type: 'CHALLENGE_ACCEPTED' }))
    expect(notificationSentence(accepted)).toBe('Halcones del Barrio aceptó tu desafío')
    expect(accepted.detail).toBe(`${WHEN} · se juega`)
    expect(accepted.action).toBeNull()
    expect(accepted.icon).toBe('check')

    const declined = notificationText(makeNotification({ type: 'CHALLENGE_DECLINED' }))
    expect(notificationSentence(declined)).toBe('Halcones del Barrio rechazó tu desafío')
    expect(declined.detail).toBe(WHEN)
    expect(declined.icon).toBe('cross')
  })

  it('respuestas sin partido caen al actor y no llevan detalle', () => {
    for (const type of ['CHALLENGE_ACCEPTED', 'CHALLENGE_DECLINED']) {
      const text = notificationText(makeNotification({ type, match: null, actor: null }))
      expect(text.lead).toBe('')
      expect(text.detail).toBeNull()
    }
  })

  it('cierre del partido: falta el resultado (con botón), confirmado y en disputa', () => {
    const pending = notificationText(makeNotification({ type: 'RESULT_PENDING' }))
    expect(notificationSentence(pending)).toBe('Falta el resultado de Deportivo Ñuñoa vs Halcones del Barrio')
    expect(pending.action).toBe('Cargar resultado')
    expect(pending.detail).toBe(WHEN)

    const confirmed = notificationText(makeNotification({ type: 'RESULT_CONFIRMED' }))
    expect(notificationSentence(confirmed)).toBe('Resultado confirmado en Deportivo Ñuñoa vs Halcones del Barrio')
    expect(confirmed.action).toBeNull()

    const disputed = notificationText(makeNotification({ type: 'RESULT_DISPUTED' }))
    expect(notificationSentence(disputed)).toBe('Marcadores distintos en Deportivo Ñuñoa vs Halcones del Barrio')
    expect(disputed.detail).toBe('Los dos capitanes cargaron un marcador diferente.')
  })

  it('SCRUM-199 · cierre con `team: null` (como lo manda el backend): texto completo y destino al cierre', () => {
    for (const type of ['RESULT_PENDING', 'RESULT_CONFIRMED', 'RESULT_DISPUTED']) {
      const item = makeNotification({ type, team: null, actor: null })
      expect(notificationSentence(notificationText(item))).toMatch(/Deportivo Ñuñoa vs Halcones del Barrio$/)
      expect(notificationPath(item)).toBe('/partidos/m-7/resultado')
    }
    // Las de desafío siguen yendo al detalle del partido.
    expect(notificationPath(makeNotification({ type: 'CHALLENGE_ACCEPTED' }))).toBe('/partidos/m-7')
  })

  it('cierre sin partido: "tu partido" y sin fecha', () => {
    for (const type of ['RESULT_PENDING', 'RESULT_CONFIRMED', 'RESULT_DISPUTED']) {
      expect(notificationText(makeNotification({ type, match: null })).rest).toMatch(/tu partido$/)
    }
    expect(notificationText(makeNotification({ type: 'RESULT_PENDING', match: null })).detail).toBeNull()
    expect(notificationText(makeNotification({ type: 'RESULT_CONFIRMED', match: null })).detail).toBeNull()
  })

  it('comentario: cita el comentario', () => {
    const text = notificationText(commentNotification)
    expect(notificationSentence(text)).toBe('Javier Pérez comentó tu publicación')
    expect(text.detail).toBe('«Yo llevo las pecheras»')
    expect(text.tone).toBe('azul')
    expect(notificationText({ ...commentNotification, actor: null, comment: null })).toMatchObject({
      lead: 'Alguien',
      detail: null,
    })
  })

  it('"¡Vamos!" agrupado: "Camila Rojas y 6 más"; uno solo en singular', () => {
    const grouped = notificationText(cheerNotification)
    expect(notificationSentence(grouped)).toBe('Camila Rojas y 6 más dijeron ¡Vamos!')
    expect(grouped.detail).toBe('En tu publicación «Buscamos rival para el sábado»')

    const single = notificationText({ ...cheerNotification, actorCount: 1, actor: null, post: null })
    expect(notificationSentence(single)).toBe('Alguien dijo ¡Vamos!')
    expect(single.detail).toBeNull()
  })

  it('jugador se unió', () => {
    expect(notificationSentence(notificationText(joinedNotification))).toBe('Tomás Fuentes se unió a Halcones del Barrio')
    expect(notificationSentence(notificationText({ ...joinedNotification, actor: null, team: null }))).toBe(
      'Alguien se unió a tu equipo',
    )
  })

  it('SCRUM-227 · convocado: nombra al capitán y el partido; lleva "Responder"', () => {
    const text = notificationText(makeNotification({ type: 'MATCH_CALLUP', actor: { name: 'Maikol' } }))
    expect(text).toEqual({
      lead: 'Maikol',
      rest: 'te convocó para Deportivo Ñuñoa vs Halcones del Barrio',
      detail: WHEN,
      action: 'Responder',
      icon: 'person',
      tone: 'amarillo',
    })
    const bare = notificationText(makeNotification({ type: 'MATCH_CALLUP', actor: null, match: null }))
    expect(notificationSentence(bare)).toBe('Tu capitán te convocó a un partido')
    expect(bare.detail).toBeNull()
  })

  it('SCRUM-227 · "no puedo": avisa al capitán y lo lleva a la convocatoria', () => {
    const text = notificationText(makeNotification({ type: 'MATCH_CALLUP_DECLINED', actor: { name: 'Seba' } }))
    expect(notificationSentence(text)).toBe('Seba no puede ir a Deportivo Ñuñoa vs Halcones del Barrio')
    expect(text).toMatchObject({ detail: `${WHEN} · revisa la convocatoria`, action: 'Ver convocatoria', icon: 'cross' })
    const bare = notificationText(makeNotification({ type: 'MATCH_CALLUP_DECLINED', actor: null, match: null }))
    expect(notificationSentence(bare)).toBe('Un jugador no puede ir al partido')
    expect(bare.detail).toBe('Revisa la convocatoria')
  })

  it('SCRUM-227 · una convocatoria sin partido cae a la bandeja de partidos', () => {
    expect(notificationPath(makeNotification({ type: 'MATCH_CALLUP', match: null }))).toBe('/partidos')
  })

  it('un tipo desconocido no rompe: texto genérico', () => {
    const text = notificationText(makeNotification({ type: 'ALGO_NUEVO' }))
    expect(notificationSentence(text)).toBe('Tienes una notificación nueva')
    expect(text.icon).toBe('bell')
  })

  it('matchWhen: sin fecha válida deja solo la cancha', () => {
    expect(matchWhen(notifMatch)).toBe(WHEN)
    expect(matchWhen({ ...notifMatch, startAt: 'nunca' })).toBe('Sintética Pedro de Valdivia')
  })
})

describe('notifText · destino según la tabla del contrato', () => {
  it.each([
    ['CHALLENGE_RECEIVED', '/partidos/m-7'],
    ['CHALLENGE_ACCEPTED', '/partidos/m-7'],
    ['CHALLENGE_DECLINED', '/partidos/m-7'],
    ['RESULT_PENDING', '/partidos/m-7/resultado'],
    ['MATCH_CALLUP', '/partidos/m-7/convocatoria'],
    ['MATCH_CALLUP_DECLINED', '/partidos/m-7/convocatoria'],
    ['RESULT_CONFIRMED', '/partidos/m-7/resultado'],
    ['RESULT_DISPUTED', '/partidos/m-7/resultado'],
  ])('%s → detalle del partido', (type, path) => {
    expect(notificationPath(makeNotification({ type }))).toBe(path)
  })

  it('comentario → publicación con el comentario resaltado; ¡Vamos! → publicación', () => {
    expect(notificationPath(commentNotification)).toBe('/muro/p/p-1?comentario=c-2')
    expect(notificationPath({ ...commentNotification, comment: null })).toBe('/muro/p/p-1')
    expect(notificationPath(cheerNotification)).toBe('/muro/p/p-1')
  })

  it('jugador se unió → detalle del equipo', () => {
    expect(notificationPath(joinedNotification)).toBe('/teams/t-1')
  })

  it('sin la referencia, cae a la sección de su categoría', () => {
    expect(notificationPath(makeNotification({ match: null }))).toBe('/partidos')
    expect(notificationPath({ ...commentNotification, post: null })).toBe('/muro')
    expect(notificationPath({ ...joinedNotification, team: null })).toBe('/teams')
  })
})

describe('notifText · aviso emergente, campana y filtros', () => {
  it('solo los tres tipos de desafío levantan aviso', () => {
    expect(['CHALLENGE_RECEIVED', 'CHALLENGE_ACCEPTED', 'CHALLENGE_DECLINED'].every(isToastType)).toBe(true)
    expect(
      ['RESULT_PENDING', 'RESULT_CONFIRMED', 'RESULT_DISPUTED', 'POST_COMMENT', 'POST_CHEER', 'TEAM_MEMBER_JOINED'].some(
        isToastType,
      ),
    ).toBe(false)
  })

  it('texto del aviso por tipo', () => {
    expect(toastText(makeNotification())).toEqual({
      title: '¡Te desafiaron!',
      detail: 'Deportivo Ñuñoa · sáb 26 oct, 20:00',
    })
    expect(toastText(makeNotification({ type: 'CHALLENGE_ACCEPTED' }))).toEqual({
      title: '¡Aceptaron tu desafío!',
      detail: 'Halcones del Barrio · sáb 26 oct, 20:00',
    })
    expect(toastText(makeNotification({ type: 'CHALLENGE_DECLINED' })).title).toBe('Rechazaron tu desafío')
  })

  it('aviso sin partido o con fecha inválida', () => {
    expect(toastText(makeNotification({ match: null })).detail).toBe('Marcela Vidal')
    expect(toastText(makeNotification({ match: null, actor: null })).detail).toBe('')
    expect(toastText(makeNotification({ match: { ...notifMatch, startAt: 'x' } })).detail).toBe('Deportivo Ñuñoa')
  })

  it('campana: "Notificaciones, N sin leer"; sola con 0 o sin dato', () => {
    expect(bellLabel(3)).toBe('Notificaciones, 3 sin leer')
    expect(bellLabel(1)).toBe('Notificaciones, 1 sin leer')
    expect(bellLabel(0)).toBe('Notificaciones')
    expect(bellLabel(null)).toBe('Notificaciones')
    expect(unreadLabel(2)).toBe('2 sin leer')
    expect(badgeText(99)).toBe('99')
    expect(badgeText(120)).toBe('99+')
  })

  it('contador por filtro: "Todas" no lleva; sin dato es 0', () => {
    const unread = makeUnread(2, 1, 0)
    expect(filterCount('all', unread)).toBe(0)
    expect(filterCount('partidos', unread)).toBe(2)
    expect(filterCount('muro', unread)).toBe(1)
    expect(filterCount('equipo', unread)).toBe(0)
    expect(filterCount('partidos', null)).toBe(0)
    expect(filterCount('partidos', undefined as never)).toBe(0)
    expect(filterCount('muro', { total: 0, byCategory: {} } as never)).toBe(0)
  })
})
