/**
 * SCRUM-118 · Memoria del selector "Encuentra cancha" durante la sesión de la pestaña:
 * filtros, último listado y la cancha elegida. Permite que "Volver a las canchas" deje el
 * selector como estaba (mismos filtros, misma cancha activa, sin esqueleto) y que el detalle
 * sepa con qué deporte se eligió la cancha. Vive en memoria del módulo (no se persiste).
 *
 * Es de UN usuario: se lee y escribe con su id y se descarta si cambia (y en el logout),
 * para que nadie herede los equipos, filtros o listado de otra sesión en la misma pestaña.
 * El listado solo se reutiliza al volver del detalle; archivar, editar o crear lo invalida.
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
  owner: string | null
  sport: SportToken | null
  comuna: string
  list: RememberedList | null
  /** Equipos de la última carga: el listado recordado se pinta sin esperarlos. */
  teams: TeamSummary[] | null
  venueId: string | null
}

const EMPTY: SelectorMemory = { owner: null, sport: null, comuna: 'team', list: null, teams: null, venueId: null }
let memory: SelectorMemory = EMPTY

type Owner = string | null | undefined

/** La memoria de `owner`; vacía si no hay usuario o si es de otro. */
export function getSelectorMemory(owner: Owner): SelectorMemory {
  return owner && memory.owner === owner ? memory : EMPTY
}

/** Guarda para `owner`; si la memoria era de otro usuario, la descarta antes. Sin usuario no guarda. */
export function rememberSelector(owner: Owner, patch: Partial<Omit<SelectorMemory, 'owner'>>): void {
  if (!owner) return
  memory = { ...(memory.owner === owner ? memory : EMPTY), ...patch, owner }
}

/** Las canchas cambiaron (archivar, editar, crear): el próximo selector vuelve a pedir el listado. */
export function forgetSelectorList(): void {
  memory = { ...memory, list: null, venueId: null }
}

/** Logout (y tests): borra todo. */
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
