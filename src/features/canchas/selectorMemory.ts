/**
 * SCRUM-118 · Memoria del selector "Encuentra cancha" durante la sesión de la pestaña:
 * filtros, último listado y la cancha elegida. Permite que "Volver a las canchas" deje el
 * selector como estaba (mismos filtros, misma cancha activa, sin esqueleto) y que el detalle
 * sepa con qué deporte se eligió la cancha. Vive en memoria del módulo (no se persiste).
 */
import type { SportToken } from '../../constants/sports'
import type { TeamSummary } from '../../services/teams'
import type { VenueSummary } from '../../services/venues'

export interface RememberedList {
  key: string
  venues: VenueSummary[]
  total: number
  seq: number
}

export interface SelectorMemory {
  sport: SportToken | null
  comuna: string
  list: RememberedList | null
  /** Equipos de la última carga: el listado recordado se pinta sin esperarlos. */
  teams: TeamSummary[] | null
  venueId: string | null
}

const EMPTY: SelectorMemory = { sport: null, comuna: 'team', list: null, teams: null, venueId: null }
let memory: SelectorMemory = EMPTY

export function getSelectorMemory(): SelectorMemory {
  return memory
}

export function rememberSelector(patch: Partial<SelectorMemory>): void {
  memory = { ...memory, ...patch }
}

/** Solo para tests. */
export function resetSelectorMemory(): void {
  memory = EMPTY
}

/** Estado de navegación que viaja selector ↔ detalle. */
export interface VenueNavState {
  /** Llega al detalle desde el momento pico (revela el título). */
  enter?: boolean
  /** Vuelve al selector desde el detalle de esta cancha (camino inverso). */
  returnTo?: string
}
