import type { MatchSummary } from '../../services/matches'
import type { MemberView, Role, TeamDetail } from '../../services/teams'
import { teamInitials } from '../desafios/bandeja'

/**
 * SCRUM-230 · Lógica pura del detalle de equipo en Pizarra (panel del capitán y vista del jugador).
 * Sin React ni red: los componentes y los tests la consumen directo.
 */

/** Formato de fútbol (CONTRATO gestión deportiva §1): jugadores por lado. */
export type FootballFormat = 'f5' | 'f7' | 'f11'

export const FORMAT_SLOTS: Record<FootballFormat, number> = { f5: 5, f7: 7, f11: 11 }

export const FORMAT_LABELS: Record<FootballFormat, string> = {
  f5: 'Fútbol 5',
  f7: 'Fútbol 7',
  f11: 'Fútbol 11',
}

/**
 * `format` llega por PR aparte (FE #93 / BE #69) y aún no está en `TeamDetail`: se lee como
 * opcional y solo vale para fútbol. Cualquier otro valor (ausente, null, token desconocido) = sin formato.
 */
export function teamFormat(team: Pick<TeamDetail, 'sport'> & { format?: unknown }): FootballFormat | null {
  if (team.sport !== 'futbol') return null
  const raw = team.format
  return raw === 'f5' || raw === 'f7' || raw === 'f11' ? raw : null
}

/** Cupos de la pizarra (titulares) según el formato; null sin formato. */
export function formatSlots(format: FootballFormat | null): number | null {
  return format === null ? null : FORMAT_SLOTS[format]
}

/** Miembros ordenados para la pizarra y la plantilla: capitán primero, luego por fecha de ingreso. */
export function orderedMembers(members: readonly MemberView[]): MemberView[] {
  return [...members].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'capitan' ? -1 : 1
    return a.joinedAt.localeCompare(b.joinedAt)
  })
}

/**
 * Posiciones de la pizarra vertical (porcentajes left/top; el arco propio abajo). Derivadas del
 * artboard de escritorio (`B1 Gestion`): mismo dibujo girado 90°.
 */
const LAYOUTS: Record<FootballFormat, readonly (readonly [number, number])[]> = {
  f5: [[7, 50], [30, 28], [30, 72], [55, 50], [78, 50]],
  f7: [[7, 50], [26, 22], [26, 50], [26, 78], [52, 50], [74, 30], [74, 70]],
  f11: [[6, 50], [22, 15], [22, 38], [22, 62], [22, 85], [48, 15], [48, 38], [48, 62], [48, 85], [76, 35], [76, 65]],
}

export type PizarraSlot =
  | { kind: 'player'; left: number; top: number; member: MemberView; initials: string }
  | { kind: 'free'; left: number; top: number; index: number }

export interface PizarraModel {
  format: FootballFormat
  slots: PizarraSlot[]
  placed: number
  free: number
  /** Miembros que no caben en los cupos (el formato no limita el plantel). */
  extra: number
  description: string
}

/** Pizarra 2D: los primeros N miembros ocupan cupos (capitán primero) y el resto de cupos queda libre. */
export function pizarraModel(format: FootballFormat, members: readonly MemberView[]): PizarraModel {
  const layout = LAYOUTS[format]
  const ordered = orderedMembers(members)
  let freeIndex = 0
  const slots: PizarraSlot[] = layout.map(([along, across], i) => {
    const left = across
    // Arco propio abajo, con margen para que la ficha del arquero no pise la línea de fondo.
    const top = Math.round(6 + (100 - along) * 0.88)
    const member = ordered[i]
    if (member) {
      return { kind: 'player', left, top, member, initials: teamInitials(member.user.name) }
    }
    freeIndex += 1
    return { kind: 'free', left, top, index: freeIndex }
  })
  const placed = Math.min(ordered.length, layout.length)
  const free = layout.length - placed
  const extra = Math.max(0, ordered.length - layout.length)
  const description = `Pizarra ${FORMAT_LABELS[format]}: ${plural(placed, 'jugador ubicado', 'jugadores ubicados')} y ${plural(free, 'cupo libre', 'cupos libres')}.`
  return { format, slots, placed, free, extra, description }
}

export interface ReadinessStep {
  id: 'creado' | 'comuna' | 'plantilla' | 'partido'
  label: string
  done: boolean
}

export interface ReadinessInput {
  team: Pick<TeamDetail, 'sport' | 'members' | 'comunas'> & { format?: unknown }
  /** true si el equipo tiene al menos un partido (cualquier estado); null = aún no se sabe. */
  hasMatch: boolean | null
}

/** Mínimo de miembros para dar por armada una plantilla sin formato (capitán + 1). */
export const MIN_ROSTER_WITHOUT_FORMAT = 2

/**
 * "Listo para jugar" (SPEC SCRUM-202): 4 pasos con datos reales.
 * - Equipo creado: siempre (la pantalla existe).
 * - Comuna definida: al menos una comuna.
 * - Plantilla completa: miembros ≥ cupos del formato. Sin formato (o deporte ≠ fútbol): texto
 *   neutro, hecho con capitán + 1 jugador.
 * - Primer partido propuesto: el equipo tiene algún partido (propuesto, recibido o jugado).
 */
export function readinessSteps({ team, hasMatch }: ReadinessInput): ReadinessStep[] {
  const comunas = team.comunas ?? []
  const members = team.members.length
  const slots = formatSlots(teamFormat(team))
  const plantilla: ReadinessStep =
    slots === null
      ? {
          id: 'plantilla',
          label: `Plantilla armada · ${plural(members, 'miembro', 'miembros')}`,
          done: members >= MIN_ROSTER_WITHOUT_FORMAT,
        }
      : {
          id: 'plantilla',
          label: `Plantilla completa · ${Math.min(members, slots)} de ${slots}`,
          done: members >= slots,
        }
  return [
    { id: 'creado', label: 'Equipo creado', done: true },
    {
      id: 'comuna',
      label: comunas.length > 0 ? `Comuna definida: ${comunas.map((c) => c.nombre).join(', ')}` : 'Comuna definida',
      done: comunas.length > 0,
    },
    plantilla,
    { id: 'partido', label: 'Primer partido propuesto', done: hasMatch === true },
  ]
}

/** Estados que siguen vigentes para "Próximos partidos". */
const ACTIVE_STATUSES = new Set<MatchSummary['status']>(['propuesto', 'confirmado'])

export function involvesTeam(match: MatchSummary, teamId: string): boolean {
  return match.teams.some((team) => team.id === teamId)
}

/** Próximos partidos del equipo: propuestos o confirmados que aún no empiezan, por fecha. */
export function upcomingTeamMatches(matches: readonly MatchSummary[], teamId: string, now: number): MatchSummary[] {
  return matches
    .filter((match) => involvesTeam(match, teamId) && ACTIVE_STATUSES.has(match.status))
    .filter((match) => {
      const start = new Date(match.startAt).getTime()
      return Number.isFinite(start) && start >= now
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
}

/** Nombre del rival del equipo en un partido ("Por definir" si no hay). */
export function rivalName(match: MatchSummary, teamId: string): string {
  return match.teams.find((team) => team.id !== teamId)?.name ?? 'Por definir'
}

export const MATCH_STATUS_TEXT: Record<MatchSummary['status'], string> = {
  propuesto: 'Esperando al rival',
  confirmado: 'Confirmado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
}

/** Rutas de otras tarjetas (SCRUM-225/227): se arman aquí para no tocar constants/routes.ts. */
export const AVAILABILITY_PATH = '/disponibilidad'

export function callupPath(matchId: string): string {
  return `/partidos/${encodeURIComponent(matchId)}/convocatoria`
}

export function roleOf(members: readonly MemberView[], userId: string | null): Role | null {
  if (userId === null) return null
  return members.find((member) => member.user.id === userId)?.role ?? null
}

/** Primer nombre para la ficha del jugador ("Maikol (C)"). */
export function shortName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first === '' ? name : first
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}
