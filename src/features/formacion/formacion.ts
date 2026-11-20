import type { MemberView } from '../../services/teams'
import type {
  FormationFormat,
  FormationInput,
  FormationPosition,
  FormationSlot,
  SavedFormation,
} from '../../services/formation'
import { teamInitials } from '../desafios/bandeja'
import { orderedMembers, shortName } from '../equipos/panel'

/**
 * SCRUM-203 · Lógica pura de la pizarra táctica (sin React, sin Three.js).
 * Coordenadas de 0 a 100: `x` a lo largo de la cancha (0 = arco propio, 100 = arco rival) e
 * `y` a lo ancho (0 = banda de arriba en pantalla). Las mismas que guarda el backend.
 */

export const FORMATS: readonly FormationFormat[] = ['f5', 'f7', 'f11']

export const FORMAT_SHORT: Record<FormationFormat, string> = { f5: 'F5', f7: 'F7', f11: 'F11' }
export const FORMAT_LONG: Record<FormationFormat, string> = { f5: 'Fútbol 5', f7: 'Fútbol 7', f11: 'Fútbol 11' }

export interface BaseInfo {
  base: string
  desc: string
}

/** 3 formaciones base por formato (épica SCRUM-203) con la descripción del diseño. */
export const BASES: Record<FormationFormat, readonly BaseInfo[]> = {
  f5: [
    { base: '1-2-1', desc: 'Rombo: equilibrada' },
    { base: '2-2', desc: 'Cuadrado: firme atrás' },
    { base: '2-1-1', desc: 'Escalera: para contragolpear' },
  ],
  f7: [
    { base: '2-3-1', desc: 'Equilibrada, con el medio poblado' },
    { base: '3-2-1', desc: 'Defensiva, tres atrás' },
    { base: '3-1-2', desc: 'Ofensiva, con dos puntas' },
  ],
  f11: [
    { base: '4-4-2', desc: 'La clásica, equilibrada' },
    { base: '4-3-3', desc: 'Ofensiva, con tridente' },
    { base: '3-5-2', desc: 'Manda en el medio' },
  ],
}

export const POSITION_NAMES: Record<FormationPosition, string> = {
  ARQ: 'Arquero',
  DEF: 'Defensa',
  MED: 'Mediocampista',
  DEL: 'Delantero',
}

export function isBaseOf(format: FormationFormat, base: string): boolean {
  return BASES[format].some((info) => info.base === base)
}

/** Puestos de una base: arquero y cada línea desde atrás (primera DEF, última DEL, medio MED). */
export function positionsOf(base: string): FormationPosition[] {
  const lines = base.split('-').map(Number)
  const out: FormationPosition[] = ['ARQ']
  lines.forEach((count, index) => {
    const pos: FormationPosition = index === 0 ? 'DEF' : index === lines.length - 1 ? 'DEL' : 'MED'
    for (let i = 0; i < count; i += 1) out.push(pos)
  })
  return out
}

/** Posiciones por defecto de una base (las del prototipo `Cancha3D`). */
export function defaultPositions(base: string): { x: number; y: number }[] {
  const lines = base.split('-').map(Number)
  const out = [{ x: 6, y: 50 }]
  lines.forEach((count, j) => {
    const x = lines.length === 1 ? 45 : 22 + j * (52 / (lines.length - 1))
    for (let i = 0; i < count; i += 1) {
      out.push({ x: round(x), y: round(((i + 1) / (count + 1)) * 100) })
    }
  })
  return out
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

export function clampCoord(value: number): number {
  return round(Math.min(100, Math.max(0, value)))
}

export interface BoardState {
  format: FormationFormat
  base: string
  slots: FormationSlot[]
}

/** Pasa a otra base: posiciones por defecto y los jugadores siguen en el mismo orden de cupos. */
export function withBase(state: BoardState, format: FormationFormat, base: string): BoardState {
  const positions = defaultPositions(base)
  const assigned = state.slots.map((slot) => slot.userId)
  return {
    format,
    base,
    slots: positions.map((pos, i) => ({ ...pos, userId: assigned[i] ?? null })),
  }
}

/** Primera base del formato (al cambiar de formato). */
export function withFormat(state: BoardState, format: FormationFormat): BoardState {
  return withBase(state, format, BASES[format][0].base)
}

/** "Restablecer": vuelven las posiciones por defecto, sin tocar quién juega dónde. */
export function resetPositions(state: BoardState): BoardState {
  return withBase(state, state.format, state.base)
}

/** true si alguna ficha no está en su lugar por defecto ("Posiciones personalizadas"). */
export function isCustom(state: BoardState): boolean {
  const defaults = defaultPositions(state.base)
  return state.slots.some((slot, i) => {
    const d = defaults[i]
    return d === undefined || Math.abs(d.x - slot.x) > 0.5 || Math.abs(d.y - slot.y) > 0.5
  })
}

export function moveSlot(state: BoardState, index: number, x: number, y: number): BoardState {
  return {
    ...state,
    slots: state.slots.map((slot, i) => (i === index ? { ...slot, x: clampCoord(x), y: clampCoord(y) } : slot)),
  }
}

/** Paso de las flechas del teclado, en unidades de la cancha (0 a 100). */
export const KEY_STEP = 4

export interface KeyMove {
  dx: number
  dy: number
  /** Para anunciarlo: "hacia adelante", "hacia atrás"… */
  text: string
}

/** Flecha → movimiento. Derecha = hacia el arco rival; arriba = hacia la banda de arriba. */
export function keyMove(key: string): KeyMove | null {
  switch (key) {
    case 'ArrowRight':
      return { dx: KEY_STEP, dy: 0, text: 'hacia adelante' }
    case 'ArrowLeft':
      return { dx: -KEY_STEP, dy: 0, text: 'hacia atrás' }
    case 'ArrowUp':
      return { dx: 0, dy: -KEY_STEP, text: 'hacia la banda izquierda' }
    case 'ArrowDown':
      return { dx: 0, dy: KEY_STEP, text: 'hacia la banda derecha' }
    default:
      return null
  }
}

export function assign(state: BoardState, index: number, userId: string | null): BoardState {
  return {
    ...state,
    slots: state.slots.map((slot, i) => {
      if (i === index) return { ...slot, userId }
      // Un jugador no puede estar en dos cupos: si ya estaba en otro, ese queda libre.
      return userId !== null && slot.userId === userId ? { ...slot, userId: null } : slot
    }),
  }
}

/** Formato por defecto: el del equipo (SCRUM-220) o Fútbol 7. */
export function defaultFormat(teamFormat: unknown): FormationFormat {
  return teamFormat === 'f5' || teamFormat === 'f7' || teamFormat === 'f11' ? teamFormat : 'f7'
}

/**
 * Estado inicial. Con una formación guardada, la usa (los cupos de quien ya no es miembro llegan
 * libres desde el backend). Sin formación: formato del equipo, primera base y los primeros
 * miembros (capitán primero) en los cupos, como la pizarra 2D del panel.
 */
export function initialBoard(
  saved: SavedFormation | null,
  members: readonly MemberView[],
  teamFormat: unknown,
): BoardState {
  if (saved !== null && isBaseOf(saved.format, saved.base) && saved.slots.length === positionsOf(saved.base).length) {
    const memberIds = new Set(members.map((member) => member.userId))
    return {
      format: saved.format,
      base: saved.base,
      slots: saved.slots.map(({ x, y, userId }) => ({
        x,
        y,
        userId: userId !== null && memberIds.has(userId) ? userId : null,
      })),
    }
  }
  const format = defaultFormat(teamFormat)
  const base = BASES[format][0].base
  const ordered = orderedMembers(members)
  return {
    format,
    base,
    slots: defaultPositions(base).map((pos, i) => ({ ...pos, userId: ordered[i]?.userId ?? null })),
  }
}

/** Banca: miembros que no están en ningún cupo, en el orden de la plantilla. */
export function bench(state: BoardState, members: readonly MemberView[]): MemberView[] {
  const placed = new Set(state.slots.map((slot) => slot.userId).filter((id): id is string => id !== null))
  return orderedMembers(members).filter((member) => !placed.has(member.userId))
}

export function toInput(state: BoardState): FormationInput {
  return { format: state.format, base: state.base, slots: state.slots.map(({ x, y, userId }) => ({ x, y, userId })) }
}

export function sameBoard(a: BoardState, b: BoardState): boolean {
  return JSON.stringify(toInput(a)) === JSON.stringify(toInput(b))
}

/** Lo que la cancha 3D necesita de cada cupo. */
export interface TokenView {
  x: number
  y: number
  pos: FormationPosition
  /** Texto de la ficha: iniciales del jugador o el puesto. */
  face: string
  /** Etiqueta flotante: nombre (y "C") o "Libre". */
  label: string
  filled: boolean
  captain: boolean
  /** Nombre accesible del cupo: "Defensa 2: Pedro" o "Delantero: cupo libre". */
  name: string
}

export function tokenViews(state: BoardState, members: readonly MemberView[]): TokenView[] {
  const byId = new Map(members.map((member) => [member.userId, member]))
  const positions = positionsOf(state.base)
  const totals = new Map<FormationPosition, number>()
  positions.forEach((pos) => totals.set(pos, (totals.get(pos) ?? 0) + 1))
  const seen = new Map<FormationPosition, number>()
  return state.slots.map((slot, i) => {
    const pos = positions[i] ?? 'MED'
    const nth = (seen.get(pos) ?? 0) + 1
    seen.set(pos, nth)
    const posName = (totals.get(pos) ?? 1) > 1 ? `${POSITION_NAMES[pos]} ${nth}` : POSITION_NAMES[pos]
    const member = slot.userId === null ? undefined : byId.get(slot.userId)
    if (!member) {
      return { x: slot.x, y: slot.y, pos, face: pos, label: 'Libre', filled: false, captain: false, name: `${posName}: cupo libre` }
    }
    const captain = member.role === 'capitan'
    const first = shortName(member.user.name)
    return {
      x: slot.x,
      y: slot.y,
      pos,
      face: teamInitials(member.user.name),
      label: captain ? `${first} · C` : first,
      filled: true,
      captain,
      name: `${posName}: ${member.user.name}${captain ? ', capitán' : ''}`,
    }
  })
}

export function titularesText(state: BoardState): string {
  const filled = state.slots.filter((slot) => slot.userId !== null).length
  return `${filled} de ${state.slots.length} titulares`
}
