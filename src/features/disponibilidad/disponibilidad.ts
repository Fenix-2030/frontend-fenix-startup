import type { AvailabilityCell, AvailabilityDay, AvailabilitySlot } from '../../services/availability'

/**
 * SCRUM-225 · Lógica de "¿Cuándo puedes jugar?" (SPEC gestión deportiva, "Mi disponibilidad";
 * CONTRATO §3). Sin React: la grilla es un conjunto de claves `día-franja` y todo lo que sale
 * hacia la API pasa por `toCells`, que ordena y no puede repetir ni pasar de 21.
 */

export interface DayDef {
  day: AvailabilityDay
  /** Rótulo visible de la fila. */
  short: string
  /** Nombre completo, para el nombre accesible de cada casilla. */
  name: string
}

export interface SlotDef {
  slot: AvailabilitySlot
  label: string
  /** Horario informativo (America/Santiago). Manda el SPEC: 8–13, 13–19 y 19–23. */
  hours: string
}

export const DAYS: readonly DayDef[] = [
  { day: 1, short: 'Lun', name: 'Lunes' },
  { day: 2, short: 'Mar', name: 'Martes' },
  { day: 3, short: 'Mié', name: 'Miércoles' },
  { day: 4, short: 'Jue', name: 'Jueves' },
  { day: 5, short: 'Vie', name: 'Viernes' },
  { day: 6, short: 'Sáb', name: 'Sábado' },
  { day: 7, short: 'Dom', name: 'Domingo' },
]

export const SLOTS: readonly SlotDef[] = [
  { slot: 'manana', label: 'Mañana', hours: '8–13' },
  { slot: 'tarde', label: 'Tarde', hours: '13–19' },
  { slot: 'noche', label: 'Noche', hours: '19–23' },
]

export const TOTAL_CELLS = DAYS.length * SLOTS.length

/** "Mañana 8–13 · Tarde 13–19 · Noche 19–23". */
export const SLOTS_LEGEND = SLOTS.map(({ label, hours }) => `${label} ${hours}`).join(' · ')

/** Selección de la grilla: claves `día-franja`. */
export type CellSelection = ReadonlySet<string>

export function cellKey(day: AvailabilityDay, slot: AvailabilitySlot): string {
  return `${day}-${slot}`
}

/** Nombre accesible de una casilla: "Martes, noche". */
export function cellLabel(day: DayDef, slot: SlotDef): string {
  return `${day.name}, ${slot.label.toLowerCase()}`
}

/** Selección a partir de las casillas del servidor (los duplicados se funden). */
export function toSelection(cells: readonly AvailabilityCell[]): CellSelection {
  return new Set(cells.map(({ day, slot }) => cellKey(day, slot)))
}

/** Copia de la selección con esa casilla cambiada de estado. */
export function toggleCell(selection: CellSelection, day: AvailabilityDay, slot: AvailabilitySlot): CellSelection {
  const next = new Set(selection)
  const key = cellKey(day, slot)
  if (!next.delete(key)) {
    next.add(key)
  }
  return next
}

/** Cuerpo del PUT: casillas en orden (lunes → domingo, mañana → noche), sin repetidos, máximo 21. */
export function toCells(selection: CellSelection): AvailabilityCell[] {
  const cells: AvailabilityCell[] = []
  for (const { day } of DAYS) {
    for (const { slot } of SLOTS) {
      if (selection.has(cellKey(day, slot))) {
        cells.push({ day, slot })
      }
    }
  }
  return cells
}

export function sameSelection(a: CellSelection, b: CellSelection): boolean {
  if (a.size !== b.size) {
    return false
  }
  for (const key of a) {
    if (!b.has(key)) {
      return false
    }
  }
  return true
}

/** Resumen bajo la grilla. Sin casillas, dice qué pasa al guardar así (guardar vacío es válido). */
export function summaryText(count: number): string {
  if (count === 0) {
    return 'Sin casillas marcadas. Si guardas así, tus equipos verán que no puedes ningún día.'
  }
  if (count === 1) {
    return `Marcaste 1 casilla de ${TOTAL_CELLS}.`
  }
  return `Marcaste ${count} casillas de ${TOTAL_CELLS}.`
}

/** Confirmación al guardar (se anuncia en un `role="status"`). */
export function savedText(count: number): string {
  return count === 0
    ? 'Guardamos tu disponibilidad: sin días marcados.'
    : 'Guardamos tu disponibilidad.'
}

export interface GridPosition {
  /** Índice de la fila en `DAYS`. */
  row: number
  /** Índice de la columna en `SLOTS`. */
  col: number
}

const ARROW_STEPS: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['ArrowUp', [-1, 0]],
  ['ArrowDown', [1, 0]],
  ['ArrowLeft', [0, -1]],
  ['ArrowRight', [0, 1]],
])

/**
 * Casilla a la que mueve el foco una flecha, o `null` si la tecla no es una flecha o se sale de
 * la grilla (no da la vuelta: en el borde el foco se queda donde está). Las flechas son un atajo;
 * todas las casillas siguen en el orden de tabulación.
 */
export function arrowTarget(position: GridPosition, key: string): GridPosition | null {
  const step = ARROW_STEPS.get(key)
  if (step === undefined) {
    return null
  }
  const row = position.row + step[0]
  const col = position.col + step[1]
  if (row < 0 || row >= DAYS.length || col < 0 || col >= SLOTS.length) {
    return null
  }
  return { row, col }
}
