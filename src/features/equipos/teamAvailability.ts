import { apiGet } from '../../services/api'

/**
 * SCRUM-230 · Clientes mínimos de disponibilidad (CONTRATO gestión deportiva §3) para el detalle
 * de equipo. El cliente completo llega con SCRUM-225 (`services/availability.ts`, PR #94); este
 * archivo tiene otro nombre para no chocar. Respuestas validadas: una forma inesperada se trata
 * como "sin dato" y el bloque no se muestra.
 */

export type AvailabilitySlotId = 'manana' | 'tarde' | 'noche'

export const SLOT_IDS: readonly AvailabilitySlotId[] = ['manana', 'tarde', 'noche']

export const SLOT_LABELS: Record<AvailabilitySlotId, string> = {
  manana: 'Mañana',
  tarde: 'Tarde',
  noche: 'Noche',
}

/** 1 = lunes … 7 = domingo. */
export const DAY_SHORT: Record<number, string> = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
  7: 'Dom',
}

export const DAY_LONG: Record<number, string> = {
  1: 'lunes',
  2: 'martes',
  3: 'miércoles',
  4: 'jueves',
  5: 'viernes',
  6: 'sábado',
  7: 'domingo',
}

export interface TeamAvailabilityCell {
  day: number
  slot: AvailabilitySlotId
  count: number
}

export interface TeamAvailability {
  membersTotal: number
  membersAnswered: number
  slots: TeamAvailabilityCell[]
}

export interface MyAvailability {
  slots: { day: number; slot: AvailabilitySlotId }[]
  updatedAt: string | null
}

interface Envelope<T> {
  status: 'success'
  data: T
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isDay(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7
}

function isSlot(value: unknown): value is AvailabilitySlotId {
  return value === 'manana' || value === 'tarde' || value === 'noche'
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** Acepta el body con envelope (convención de la API) o sin él. */
function unwrap(body: unknown): unknown {
  return isRecord(body) && body.status === 'success' && 'data' in body ? (body as unknown as Envelope<unknown>).data : body
}

export function parseTeamAvailability(body: unknown): TeamAvailability | null {
  const data = unwrap(body)
  if (!isRecord(data) || !isCount(data.membersTotal) || !isCount(data.membersAnswered) || !Array.isArray(data.slots)) {
    return null
  }
  const slots: TeamAvailabilityCell[] = []
  for (const cell of data.slots) {
    if (!isRecord(cell) || !isDay(cell.day) || !isSlot(cell.slot) || !isCount(cell.count)) return null
    slots.push({ day: cell.day, slot: cell.slot, count: cell.count })
  }
  return { membersTotal: data.membersTotal, membersAnswered: data.membersAnswered, slots }
}

export function parseMyAvailability(body: unknown): MyAvailability | null {
  const data = unwrap(body)
  if (!isRecord(data) || !Array.isArray(data.slots)) return null
  if (data.updatedAt !== null && typeof data.updatedAt !== 'string') return null
  const slots: MyAvailability['slots'] = []
  for (const cell of data.slots) {
    if (!isRecord(cell) || !isDay(cell.day) || !isSlot(cell.slot)) return null
    slots.push({ day: cell.day, slot: cell.slot })
  }
  return { slots, updatedAt: data.updatedAt }
}

/** GET /api/teams/:teamId/availability — cualquier miembro. null si la forma no calza. */
export async function fetchTeamAvailability(
  accessToken: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<TeamAvailability | null> {
  const body = await apiGet<unknown>(`/api/teams/${encodeURIComponent(teamId)}/availability`, {
    authToken: accessToken,
    signal,
  })
  return parseTeamAvailability(body)
}

/** GET /api/users/me/availability. null si la forma no calza. */
export async function fetchMyAvailability(accessToken: string, signal?: AbortSignal): Promise<MyAvailability | null> {
  const body = await apiGet<unknown>('/api/users/me/availability', { authToken: accessToken, signal })
  return parseMyAvailability(body)
}

/** Conteo de una casilla (0 si el backend no la manda). */
export function cellCount(availability: TeamAvailability, day: number, slot: AvailabilitySlotId): number {
  return availability.slots.find((cell) => cell.day === day && cell.slot === slot)?.count ?? 0
}

/** Máximo de jugadores disponibles en alguna franja del día (el "conteo por día"). */
export function dayMax(availability: TeamAvailability, day: number): number {
  return Math.max(0, ...SLOT_IDS.map((slot) => cellCount(availability, day, slot)))
}

/** Día y franja con más gente; null si nadie marcó nada. Empate: el primero de la semana. */
export function bestCell(availability: TeamAvailability): TeamAvailabilityCell | null {
  let best: TeamAvailabilityCell | null = null
  for (let day = 1; day <= 7; day += 1) {
    for (const slot of SLOT_IDS) {
      const count = cellCount(availability, day, slot)
      if (count > 0 && (best === null || count > best.count)) best = { day, slot, count }
    }
  }
  return best
}

/**
 * Resumen de mi disponibilidad: "Mar y jue noche · Sáb todo el día". Agrupa los días con las
 * mismas franjas, en orden de la semana.
 */
export function summarizeMyAvailability(availability: MyAvailability): string {
  if (availability.updatedAt === null) return 'Aún no la marcas.'
  if (availability.slots.length === 0) return 'Marcaste que no puedes ningún día.'
  const byDay = new Map<number, Set<AvailabilitySlotId>>()
  for (const { day, slot } of availability.slots) {
    const set = byDay.get(day) ?? new Set<AvailabilitySlotId>()
    set.add(slot)
    byDay.set(day, set)
  }
  const groups: { days: number[]; slots: string }[] = []
  for (let day = 1; day <= 7; day += 1) {
    const set = byDay.get(day)
    if (!set) continue
    const slots = set.size === 3 ? 'todo el día' : SLOT_IDS.filter((s) => set.has(s)).map((s) => SLOT_LABELS[s].toLowerCase()).join(' y ')
    const group = groups.find((g) => g.slots === slots)
    if (group) group.days.push(day)
    else groups.push({ days: [day], slots })
  }
  return groups
    .map((group, index) => {
      const names = group.days.map((day, i) => (index === 0 && i === 0 ? DAY_SHORT[day] : DAY_SHORT[day].toLowerCase()))
      const days = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
      return `${days} ${group.slots}`
    })
    .join(' · ')
}
