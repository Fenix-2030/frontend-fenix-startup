/**
 * SCRUM-196 · Textos y destinos puros de las notificaciones (SPEC y CONTRATO de la épica
 * SCRUM-192, `design-snapshots/SCRUM-192/`). Fechas en hora de Chile.
 */
import { ROUTES, matchCallupPath, matchDetailPath, matchResultPath, muroPostPath, teamDetailPath } from '../../constants/routes'
import type {
  NotificationCategory,
  NotificationMatch,
  NotificationView,
  UnreadCount,
} from '../../services/notifications'
import { formatShortDay, formatTime } from '../../utils/matchSchedule'

export type NotificationFilter = 'all' | NotificationCategory
export const NOTIFICATION_FILTERS: readonly NotificationFilter[] = ['all', 'partidos', 'muro', 'equipo']

export const FILTER_LABELS: Record<NotificationFilter, string> = {
  all: 'Todas',
  partidos: 'Partidos',
  muro: 'Muro',
  equipo: 'Equipo',
}

/** Icono de la fila según el tipo. */
export type NotificationIconKind = 'versus' | 'check' | 'cross' | 'score' | 'comment' | 'cheer' | 'person' | 'bell'

/** Color del círculo del icono: amarillo = partidos, azul = comentario, neutro = el resto. */
export type NotificationTone = 'amarillo' | 'azul' | 'neutro'

export interface NotificationText {
  /** Parte destacada (negrita) al inicio del texto; vacía si no hay a quién nombrar. */
  lead: string
  /** Resto de la frase principal. */
  rest: string
  /** Segunda línea (fecha y cancha, cita del comentario…) o `null`. */
  detail: string | null
  /** Etiqueta del botón en los tipos que piden acción, o `null`. */
  action: string | null
  icon: NotificationIconKind
  tone: NotificationTone
}

/** Solo estos tipos levantan el aviso emergente sobre el muro (contrato §2). */
export const TOAST_TYPES: readonly string[] = ['CHALLENGE_RECEIVED', 'CHALLENGE_ACCEPTED', 'CHALLENGE_DECLINED']

export function isToastType(type: string): boolean {
  return TOAST_TYPES.includes(type)
}

/** "sáb 14 nov · 20:00 · Cancha" (sin fecha válida, solo la cancha). */
export function matchWhen(match: NotificationMatch): string {
  const start = new Date(match.startAt)
  const when = Number.isNaN(start.getTime()) ? '' : `${formatShortDay(start)} · ${formatTime(start)}`
  return [when, match.venueName].filter(Boolean).join(' · ')
}

function versus(match: NotificationMatch | null): string {
  return match ? `${match.homeTeamName} vs ${match.awayTeamName}` : 'tu partido'
}

function quote(text: string): string {
  return `«${text}»`
}

/**
 * Texto de una notificación. El equipo que propuso es `home` (contrato §3): quien recibe un
 * desafío es `away`, y a quien le responden es `home`.
 */
export function notificationText(item: NotificationView): NotificationText {
  const { match } = item
  const actor = item.actor?.name ?? ''
  // En las notificaciones de desafío `team` es el equipo del actor (backend SCRUM-195).
  const actorTeam = item.team?.name ?? actor
  switch (item.type) {
    case 'CHALLENGE_RECEIVED':
      return {
        lead: match?.homeTeamName ?? actorTeam,
        rest: match ? `desafió a ${match.awayTeamName}` : 'te desafió',
        detail: match ? matchWhen(match) : null,
        action: 'Responder',
        icon: 'versus',
        tone: 'amarillo',
      }
    case 'CHALLENGE_ACCEPTED':
      return {
        lead: match?.awayTeamName ?? actorTeam,
        rest: 'aceptó tu desafío',
        detail: match ? `${matchWhen(match)} · se juega` : null,
        action: null,
        icon: 'check',
        tone: 'amarillo',
      }
    case 'CHALLENGE_DECLINED':
      return {
        lead: match?.awayTeamName ?? actorTeam,
        rest: 'rechazó tu desafío',
        detail: match ? matchWhen(match) : null,
        action: null,
        icon: 'cross',
        tone: 'neutro',
      }
    case 'RESULT_PENDING':
      return {
        lead: 'Falta el resultado',
        rest: `de ${versus(match)}`,
        detail: match ? matchWhen(match) : null,
        action: 'Cargar resultado',
        icon: 'score',
        tone: 'amarillo',
      }
    case 'RESULT_CONFIRMED':
      return {
        lead: 'Resultado confirmado',
        rest: `en ${versus(match)}`,
        detail: match ? matchWhen(match) : null,
        action: null,
        icon: 'check',
        tone: 'amarillo',
      }
    case 'RESULT_DISPUTED':
      return {
        lead: 'Marcadores distintos',
        rest: `en ${versus(match)}`,
        detail: 'Los dos capitanes cargaron un marcador diferente.',
        action: null,
        icon: 'score',
        tone: 'amarillo',
      }
    case 'POST_COMMENT':
      return {
        lead: actor || 'Alguien',
        rest: 'comentó tu publicación',
        detail: item.comment?.excerpt ? quote(item.comment.excerpt) : null,
        action: null,
        icon: 'comment',
        tone: 'azul',
      }
    case 'POST_CHEER': {
      const others = Math.max(0, item.actorCount - 1)
      return {
        lead: actor || 'Alguien',
        rest: others > 0 ? `y ${others} más dijeron ¡Vamos!` : 'dijo ¡Vamos!',
        detail: item.post?.excerpt ? `En tu publicación ${quote(item.post.excerpt)}` : null,
        action: null,
        icon: 'cheer',
        tone: 'neutro',
      }
    }
    case 'TEAM_MEMBER_JOINED':
      return {
        lead: actor || 'Alguien',
        rest: item.team ? `se unió a ${item.team.name}` : 'se unió a tu equipo',
        detail: null,
        action: null,
        icon: 'person',
        tone: 'neutro',
      }
    case 'MATCH_CALLUP':
      return {
        lead: actor || 'Tu capitán',
        rest: match ? `te convocó para ${versus(match)}` : 'te convocó a un partido',
        detail: match ? matchWhen(match) : null,
        action: 'Responder',
        icon: 'person',
        tone: 'amarillo',
      }
    case 'MATCH_CALLUP_DECLINED':
      return {
        lead: actor || 'Un jugador',
        rest: match ? `no puede ir a ${versus(match)}` : 'no puede ir al partido',
        detail: match ? `${matchWhen(match)} · revisa la convocatoria` : 'Revisa la convocatoria',
        action: 'Ver convocatoria',
        icon: 'cross',
        tone: 'amarillo',
      }
    default:
      return { lead: '', rest: 'Tienes una notificación nueva', detail: null, action: null, icon: 'bell', tone: 'neutro' }
  }
}

/** Frase completa (para `aria-label` del enlace de la fila). */
export function notificationSentence(text: NotificationText): string {
  return [text.lead, text.rest].filter(Boolean).join(' ')
}

/** Notificaciones del cierre del partido: van a /partidos/:id/resultado (SCRUM-198). */
const RESULT_TYPES: readonly string[] = ['RESULT_PENDING', 'RESULT_CONFIRMED', 'RESULT_DISPUTED']

/** SCRUM-227: las de la convocatoria van a /partidos/:id/convocatoria (CONTRATO gestión deportiva §4). */
const CALLUP_TYPES: readonly string[] = ['MATCH_CALLUP', 'MATCH_CALLUP_DECLINED']

/**
 * Destino en la app según la tabla del contrato. Las del cierre (cargar resultado, cartel,
 * marcadores distintos) van a la pantalla de cierre, que muestra la vista según el estado
 * (SCRUM-199; llegan con `team: null` y `match` lleno). Sin la referencia necesaria, cae a la
 * sección de su categoría.
 */
export function notificationPath(item: NotificationView): string {
  if (item.category === 'muro') {
    if (!item.post) return ROUTES.muro
    return muroPostPath(item.post.id, item.type === 'POST_COMMENT' ? item.comment?.id : undefined)
  }
  if (item.category === 'equipo') {
    return item.team ? teamDetailPath(item.team.id) : ROUTES.teams
  }
  if (!item.match) return ROUTES.matches
  if (CALLUP_TYPES.includes(item.type)) return matchCallupPath(item.match.id)
  return RESULT_TYPES.includes(item.type) ? matchResultPath(item.match.id) : matchDetailPath(item.match.id)
}

export interface ToastText {
  title: string
  detail: string
}

/** Texto del aviso emergente: "¡Te desafiaron!" + "Deportivo Ñuñoa · sáb 14 nov, 20:00". */
export function toastText(item: NotificationView): ToastText {
  const { match } = item
  const rival = item.type === 'CHALLENGE_RECEIVED' ? match?.homeTeamName : match?.awayTeamName
  const start = match ? new Date(match.startAt) : null
  const when = start && !Number.isNaN(start.getTime()) ? `${formatShortDay(start)}, ${formatTime(start)}` : ''
  const title =
    item.type === 'CHALLENGE_RECEIVED'
      ? '¡Te desafiaron!'
      : item.type === 'CHALLENGE_ACCEPTED'
        ? '¡Aceptaron tu desafío!'
        : 'Rechazaron tu desafío'
  return { title, detail: [rival ?? item.team?.name ?? item.actor?.name ?? '', when].filter(Boolean).join(' · ') }
}

/** "1 sin leer" · "N sin leer". */
export function unreadLabel(count: number): string {
  return `${count} sin leer`
}

/** `aria-label` de la campana: "Notificaciones, N sin leer" o solo "Notificaciones" sin pendientes. */
export function bellLabel(count: number | null): string {
  return count !== null && count > 0 ? `Notificaciones, ${unreadLabel(count)}` : 'Notificaciones'
}

/** Sin leer de un filtro ("Todas" no lleva contador: lo dice la campana y "Nuevas · N"). */
export function filterCount(filter: NotificationFilter, unread: UnreadCount | null): number {
  if (filter === 'all' || unread == null) return 0
  return unread.byCategory[filter] ?? 0
}

/** El contador de la campana no crece sin límite: "99+". */
export function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count)
}
