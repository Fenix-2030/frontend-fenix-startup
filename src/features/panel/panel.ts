import { PLAYERS_PER_SIDE, toFootballFormat } from '../../constants/formats'
import type { AvailabilityDay, AvailabilitySlot, TeamAvailability } from '../../services/availability'
import type { MatchSummary } from '../../services/matches'
import type { Sport } from '../../services/teams'
import { addDaysToKey, santiagoDayKey } from '../../utils/matchSlots'
import { matchClosure } from '../cierre/cierre'
import { DAYS } from '../disponibilidad/disponibilidad'

/**
 * SCRUM-234 · Panel del capitán en el Muro (épica SCRUM-213, lienzo "Gestion-1-Muro"). Sin React.
 * Regla de la épica: ninguna cifra se muestra si la app no tiene el dato de verdad; cada función
 * devuelve `null` cuando falta y la pantalla cae a la vista normal de ese bloque.
 *
 * La disponibilidad es SEMANAL (contrato §3): "disponibles el sábado" = la franja del sábado en la
 * que más gente puede, porque para jugar tienen que coincidir en la misma franja.
 */

/** Días que muestra el panel: los 7 que vienen, desde mañana (hoy no se puede desafiar). */
export const PANEL_DAYS = 7

export interface PanelDay {
  /** Fecha calendario en Chile ("2026-11-21"): preselecciona el día del desafío. */
  dayKey: string
  day: AvailabilityDay
  /** "Sáb". */
  short: string
  /** "sábado", en minúscula para "el sábado". */
  name: string
  /** Jugadores que pueden en la mejor franja de ese día. */
  count: number
  /** Mejor franja de ese día; `null` si nadie puede. */
  slot: AvailabilitySlot | null
}

const SLOT_ORDER: readonly AvailabilitySlot[] = ['manana', 'tarde', 'noche']

/** Día de la semana del contrato (1 = lunes … 7 = domingo) de una fecha "YYYY-MM-DD". */
export function weekdayOf(dayKey: string): AvailabilityDay | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey)
  if (match === null) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  if (Number.isNaN(date.getTime())) return null
  return (((date.getUTCDay() + 6) % 7) + 1) as AvailabilityDay
}

/** Mejor franja de un día de la semana: la de más gente; ante empate, la más tarde (se juega de noche). */
export function bestSlotOf(
  availability: TeamAvailability,
  day: AvailabilityDay,
): { count: number; slot: AvailabilitySlot | null } {
  let best: { count: number; slot: AvailabilitySlot | null } = { count: 0, slot: null }
  for (const slot of SLOT_ORDER) {
    const cell = availability.slots.find((item) => item.day === day && item.slot === slot)
    if (cell && cell.count > 0 && cell.count >= best.count) {
      best = { count: cell.count, slot }
    }
  }
  return best
}

/** Cuántos pueden en una franja concreta de un día de la semana. */
export function countAt(availability: TeamAvailability, day: AvailabilityDay, slot: AvailabilitySlot): number {
  return availability.slots.find((item) => item.day === day && item.slot === slot)?.count ?? 0
}

/** Los 7 días que vienen (desde mañana, en Chile) con su mejor franja. */
export function weekAhead(availability: TeamAvailability, now: Date = new Date()): PanelDay[] {
  const today = santiagoDayKey(now)
  const days: PanelDay[] = []
  for (let offset = 1; offset <= PANEL_DAYS; offset++) {
    const dayKey = addDaysToKey(today, offset)
    const day = weekdayOf(dayKey)
    const def = DAYS.find((item) => item.day === day)
    if (day === null || def === undefined) continue
    days.push({ dayKey, day, short: def.short, name: def.name.toLowerCase(), ...bestSlotOf(availability, day) })
  }
  return days
}

/** El día con más gente (ante empate, el más cercano); `null` si nadie puede ningún día. */
export function bestDay(days: readonly PanelDay[]): PanelDay | null {
  let best: PanelDay | null = null
  for (const day of days) {
    if (day.count > 0 && (best === null || day.count > best.count)) best = day
  }
  return best
}

/** Jugadores por lado del equipo (formato de fútbol, SCRUM-220); `null` sin formato u otro deporte. */
export function playersNeeded(team: { sport: Sport; format?: unknown }): number | null {
  const format = team.sport === 'futbol' ? toFootballFormat(team.format) : null
  return format === null ? null : PLAYERS_PER_SIDE[format]
}

/** "te sobran 2" · "te sobra 1" · "justo" · "faltan 2" · "falta 1". */
export function balanceText(count: number, needed: number): string {
  const diff = count - needed
  if (diff === 0) return 'justo'
  if (diff > 0) return diff === 1 ? 'te sobra 1' : `te sobran ${diff}`
  return diff === -1 ? 'falta 1' : `faltan ${-diff}`
}

/** "Para Fútbol 7 necesitas 7. El sábado te sobran 2 para la banca." (`null` sin formato o sin día). */
export function needLine(formatName: string | null, needed: number | null, best: PanelDay | null): string | null {
  if (formatName === null || needed === null || best === null) return null
  const base = `Para ${formatName.toLowerCase()} necesitas ${needed}.`
  const diff = best.count - needed
  if (diff === 0) return `${base} El ${best.name} llegas justo, sin banca.`
  if (diff > 0) return `${base} El ${best.name} ${balanceText(best.count, needed)} para la banca.`
  return `${base} El ${best.name} te ${balanceText(best.count, needed)}.`
}

export interface PanelTitle {
  lead: string
  accent: string
}

/** Título del panel según lo que la app sabe de verdad. */
export function panelTitle(input: {
  answered: number
  best: PanelDay | null
  needed: number | null
  hasNextMatch: boolean
}): PanelTitle {
  const { answered, best, needed, hasNextMatch } = input
  if (answered === 0 || best === null) {
    return { lead: 'Arma el partido con datos.', accent: 'Falta que marquen sus días.' }
  }
  if (needed !== null && best.count < needed) {
    const missing = needed - best.count
    return {
      lead: 'Todavía no alcanza.',
      accent: missing === 1 ? `Falta 1 para el ${best.name}.` : `Faltan ${missing} para el ${best.name}.`,
    }
  }
  if (hasNextMatch) {
    return { lead: 'Partido agendado.', accent: 'Que no falte nadie.' }
  }
  return { lead: 'Tienes gente para jugar.', accent: 'Falta el rival.' }
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Días desde el último partido JUGADO del equipo (cierre `PLAYED`, SCRUM-197). `null` si no hay
 * ninguno: un partido sin cerrar o "no jugado" no cuenta como jugado.
 */
export function daysSincePlayed(matches: readonly MatchSummary[], teamId: string, now: Date = new Date()): number | null {
  let last: number | null = null
  for (const match of matches) {
    if (matchClosure(match)?.status !== 'PLAYED') continue
    if (!match.teams.some((team) => team.id === teamId)) continue
    const end = Date.parse(match.endAt)
    if (Number.isNaN(end) || end > now.getTime()) continue
    if (last === null || end > last) last = end
  }
  return last === null ? null : Math.floor((now.getTime() - last) / DAY_MS)
}

/** Nombres de los equipos que me desafiaron (lado proponente), sin repetir. */
export function challengerNames(matches: readonly MatchSummary[]): string[] {
  const names: string[] = []
  for (const match of matches) {
    const name = match.teams.find((team) => team.side === 'proponente')?.name
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

/** "Atlético Dávila y Villa Sur FC esperan tu respuesta". `total` = desafíos pendientes. */
export function receivedLine(names: readonly string[], total: number): string {
  if (total <= 0) return 'Nadie espera tu respuesta.'
  if (names.length === 0) {
    return total === 1 ? '1 desafío espera tu respuesta' : `${total} desafíos esperan tu respuesta`
  }
  if (total === 1 || names.length === 1) {
    return total > 1
      ? `${names[0]} y ${total - 1} más esperan tu respuesta`
      : `${names[0]} espera tu respuesta`
  }
  if (total === 2 || names.length === total) {
    return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]} esperan tu respuesta`
  }
  return `${names[0]}, ${names[1]} y ${total - 2} más esperan tu respuesta`
}

/** "desafío por responder" / "desafíos por responder". */
export function pendingLabel(total: number): string {
  return total === 1 ? 'desafío por responder' : 'desafíos por responder'
}

/** Alto de la barra (px) de un día: proporcional al plantel, con un mínimo visible. */
export const BAR_MAX_PX = 64
export const BAR_MIN_PX = 4

export function barHeight(count: number, membersTotal: number): number {
  if (count <= 0 || membersTotal <= 0) return BAR_MIN_PX
  return Math.max(BAR_MIN_PX, Math.round((Math.min(count, membersTotal) / membersTotal) * BAR_MAX_PX))
}

/** Tono de la barra: el mejor día en amarillo; los que alcanzan, claros; los que no, apagados. */
export type BarTone = 'mejor' | 'alcanza' | 'falta'

export function barTone(day: PanelDay, best: PanelDay | null, needed: number | null): BarTone {
  if (best !== null && day.dayKey === best.dayKey) return 'mejor'
  if (day.count > 0 && (needed === null || day.count >= needed)) return 'alcanza'
  return 'falta'
}

/** Etiqueta del botón: "Lanzar desafío" o, con disponibilidad, "Lanzar desafío para el sábado". */
export function launchLabelFor(dayName: string | null): string {
  return dayName === null ? 'Lanzar desafío' : `Lanzar desafío para el ${dayName}`
}
