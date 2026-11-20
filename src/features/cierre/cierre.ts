import { ApiError } from '../../services/api'
import type { ClosureStatus, HeadToHead, MatchClosure, MatchReport, MatchSummary, MatchTeam } from '../../services/matches'
import { errorMessage } from '../../utils/errors'
import { matchSides } from '../../utils/matchTeams'

/**
 * SCRUM-198 · Cierre del partido (SPEC SCRUM-192 fila 3, CONTRATO §3 en design-snapshots/SCRUM-192):
 * lógica pura de estados, textos y validación. `home` es el equipo que propuso y `away` el rival;
 * la UI muestra siempre el nombre del equipo junto a cada número.
 */

/**
 * "Publicar en el muro" (SCRUM-199, `POST /api/posts` con `matchId`): abre el composer del muro con
 * el resultado adjunto. Se conserva la bandera para poder apagarlo si el backend no acompaña.
 */
export const PUBLICAR_EN_MURO_HABILITADO = true

export const SCORE_MIN = 0
export const SCORE_MAX = 99

export interface Score {
  home: number
  away: number
}

const STATUSES: readonly ClosureStatus[] = ['PENDING', 'WAITING_RIVAL', 'WAITING_ME', 'DISPUTED', 'PLAYED', 'NOT_PLAYED']

function isScoreValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= SCORE_MIN && value <= SCORE_MAX
}

function parseScore(value: unknown): Score | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { home, away } = value as { home?: unknown; away?: unknown }
  return isScoreValue(home) && isScoreValue(away) ? { home, away } : null
}

function parseReport(value: unknown): MatchReport | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  if ((value as { notPlayed?: unknown }).notPlayed === true) {
    return { notPlayed: true }
  }
  const score = parseScore(value)
  return score === null ? null : { ...score, notPlayed: false }
}

/**
 * Cierre de un partido tal como se puede mostrar, o `null`. La API previa a SCRUM-197 no envía
 * `closure` y el BE lo manda `null` si el partido no está confirmado o no ha terminado: en ambos
 * casos (y ante una forma inesperada) la app no muestra nada del cierre.
 */
export function matchClosure(match: Pick<MatchSummary, 'closure'>): MatchClosure | null {
  const raw: unknown = match.closure
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const { status, myReport, rivalReport, result } = raw as Record<string, unknown>
  if (!STATUSES.includes(status as ClosureStatus)) {
    return null
  }
  const closure: MatchClosure = {
    status: status as ClosureStatus,
    myReport: parseReport(myReport),
    rivalReport: parseReport(rivalReport),
    result: parseScore(result),
  }
  // Estados que no se pueden pintar sin su dato: se tratan como "sin cierre" antes que romper.
  if (closure.status === 'PLAYED' && closure.result === null) return null
  if (closure.status === 'WAITING_RIVAL' && closure.myReport === null) return null
  if (closure.status === 'DISPUTED' && (closure.myReport === null || closure.rivalReport === null)) return null
  return closure
}

/** Etiquetas del estado del cierre en el detalle y la bandeja (AC-5). */
export const CLOSURE_LABELS: Record<ClosureStatus, string> = {
  PENDING: 'Falta el resultado',
  WAITING_ME: 'Falta el resultado',
  WAITING_RIVAL: 'Esperando al rival',
  DISPUTED: 'En disputa',
  PLAYED: 'Jugado',
  NOT_PLAYED: 'No jugado',
}

/** Estados en los que quien mira tiene algo que hacer (se destacan). */
export function closureNeedsAction(status: ClosureStatus): boolean {
  return status === 'PENDING' || status === 'WAITING_ME' || status === 'DISPUTED'
}

/** Texto del enlace al cierre desde el detalle del partido. */
export const CLOSURE_CTA: Record<ClosureStatus, string> = {
  PENDING: 'Cargar el resultado',
  WAITING_ME: 'Cargar el resultado',
  WAITING_RIVAL: 'Ver el resultado enviado',
  DISPUTED: 'Resolver los marcadores',
  PLAYED: 'Ver el resultado',
  NOT_PLAYED: 'Ver el cierre',
}

/** "3 – 2" (raya corta con espacios, como en el diseño). */
export function scoreText(score: Score): string {
  return `${score.home} – ${score.away}`
}

/** Reporte en corto: "3 – 2" o "No se jugó". */
export function reportText(report: MatchReport): string {
  return report.notPlayed ? 'No se jugó' : scoreText(report)
}

/** Suma o resta un gol sin salir de 0–99. */
export function stepScore(value: number, delta: 1 | -1): number {
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, value + delta))
}

export interface ClosureTeams {
  /** Local: el equipo que propuso (`home`). */
  home: MatchTeam
  /** Visita: el rival (`away`). */
  away: MatchTeam
  /** El equipo de quien mira y el contrario; `null` si no es miembro de ninguno. */
  mine: MatchTeam | null
  other: MatchTeam | null
}

/** Equipos en el orden local/visita del contrato; `null` si al partido le falta uno. */
export function closureTeams(match: Pick<MatchSummary, 'teams' | 'viewer'>): ClosureTeams | null {
  const { proponente, rival } = matchSides(match.teams)
  if (!proponente || !rival) {
    return null
  }
  const side = match.viewer.myTeamSide
  const mine = side === 'proponente' ? proponente : side === 'rival' ? rival : null
  const other = side === 'proponente' ? rival : side === 'rival' ? proponente : null
  return { home: proponente, away: rival, mine, other }
}

/** Resumen de un marcador con los nombres: "Halcones 3, Leones 2". */
export function scoreSentence(teams: Pick<ClosureTeams, 'home' | 'away'>, score: Score): string {
  return `${teams.home.name} ${score.home}, ${teams.away.name} ${score.away}`
}

/** Reporte con nombres para lectores de pantalla y mensajes. */
export function reportSentence(teams: Pick<ClosureTeams, 'home' | 'away'>, report: MatchReport): string {
  return report.notPlayed ? 'El partido no se jugó' : scoreSentence(teams, report)
}

/** Titular del cartel de resultado: quién ganó, o empate. */
export function resultHeadline(teams: Pick<ClosureTeams, 'home' | 'away'>, score: Score): { lead: string; name: string | null } {
  if (score.home === score.away) {
    return { lead: 'Empate', name: null }
  }
  return { lead: 'Ganó', name: score.home > score.away ? teams.home.name : teams.away.name }
}

/** "Halcones 3 · Leones 1" (+ empates si hay), o el aviso de primer partido. */
export function headToHeadText(teams: Pick<ClosureTeams, 'home' | 'away'>, h2h: HeadToHead): string {
  if (h2h.played <= 0) {
    return 'Todavía no hay partidos jugados entre los dos'
  }
  const wins = `${teams.home.name} ${h2h.teamAWins} · ${teams.away.name} ${h2h.teamBWins}`
  if (h2h.draws <= 0) {
    return wins
  }
  return `${wins} · ${h2h.draws} ${h2h.draws === 1 ? 'empate' : 'empates'}`
}

/** Mensaje prearmado para avisarle al otro capitán que falta su marcador (AC-2). */
export function waitingShareText(teams: ClosureTeams, report: MatchReport): string {
  const mine = report.notPlayed ? 'que el partido no se jugó' : `el resultado ${reportSentence(teams, report)}`
  return `Hola, ya cargué en Fénix ${mine}. Falta que cargues el tuyo para confirmarlo:`
}

/** Mensaje prearmado para hablar con el otro capitán cuando los marcadores no coinciden (AC-4). */
export function disputeShareText(teams: ClosureTeams, mine: MatchReport, rival: MatchReport): string {
  return (
    `Hola, en Fénix cargamos marcadores distintos para ${teams.home.name} vs ${teams.away.name}. ` +
    `Yo puse: ${reportSentence(teams, mine)}. Tú pusiste: ${reportSentence(teams, rival)}. ¿Lo revisamos?`
  )
}

/** Enlace de WhatsApp sin número (la API no expone el teléfono del otro capitán): la persona elige el chat. */
export function whatsappUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`
}

export type ContactOutcome = 'shared' | 'cancelled' | 'whatsapp'

type ShareNavigator = Partial<Pick<Navigator, 'share'>>

/**
 * Avisa al otro capitán: menú nativo (Web Share) con el texto y el enlace al partido; sin soporte, o
 * si el navegador lo rechaza, abre WhatsApp (`wa.me`). Cerrar el menú no es un error.
 */
export async function contactCaptain(
  text: string,
  url: string,
  nav: ShareNavigator = navigator,
  open: (href: string) => void = (href) => void window.open(href, '_blank', 'noopener,noreferrer'),
): Promise<ContactOutcome> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ text, url })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }
  open(whatsappUrl(text, url))
  return 'whatsapp'
}

export const SUBMIT_ERROR = 'No pudimos enviar el resultado. Intenta de nuevo.'

const CODE_MESSAGES: Record<string, string> = {
  MATCH_NOT_FINISHED: 'El partido todavía no termina. Podrás cargar el resultado cuando pase la hora de término.',
  MATCH_NOT_CONFIRMED: 'Este partido no está confirmado, así que no tiene resultado que cargar.',
  MATCH_ALREADY_CLOSED: 'Este partido ya está cerrado y su resultado no se puede cambiar.',
}

/** 403 `SAME_REPORTER`: quien ya cargó por un equipo intenta cargar por el otro (capitán de ambos). */
export const SAME_REPORTER_MESSAGE =
  'Ya cargaste el resultado por el otro equipo. Falta que lo confirme otro capitán.'

export interface SubmitFailure {
  message: string
  /** El estado real cambió (409): hay que releer el partido. */
  refetch: boolean
}

/** Mensaje para la persona tras un PUT fallido (AC-6): códigos del contrato, 403, validación y red. */
export function submitFailure(error: unknown): SubmitFailure {
  if (error instanceof ApiError) {
    const known = error.code !== undefined ? CODE_MESSAGES[error.code] : undefined
    if (known !== undefined) {
      return { message: known, refetch: true }
    }
    if (error.code === 'SAME_REPORTER') {
      return { message: SAME_REPORTER_MESSAGE, refetch: false }
    }
    if (error.status === 403) {
      return { message: 'Solo los capitanes de los dos equipos pueden cargar el resultado.', refetch: false }
    }
    if (error.status === 409) {
      return { message: errorMessage(error, SUBMIT_ERROR), refetch: true }
    }
  }
  return { message: errorMessage(error, SUBMIT_ERROR), refetch: false }
}
