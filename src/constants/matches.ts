import type { MatchSide, MatchStatus } from '../services/matches'

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  propuesto: 'Propuesto',
  confirmado: 'Confirmado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
}

/**
 * Badge de estado (siempre con texto, nunca solo color): propuesto ámbar,
 * confirmado verde, rechazado gris, cancelado rojo. Mismas familias de color que
 * los avisos existentes (ámbar/rojo/gris) y el verde de fútbol; tonos claros
 * con texto oscuro para contraste AA en texto chico.
 */
export const MATCH_STATUS_CLASSES: Record<MatchStatus, string> = {
  propuesto: 'border-amber-200 bg-amber-50 text-amber-800',
  confirmado: 'border-green-200 bg-green-50 text-green-800',
  rechazado: 'border-gray-200 bg-gray-100 text-gray-700',
  cancelado: 'border-red-200 bg-red-50 text-red-700',
}

export const MATCH_SIDE_LABELS: Record<MatchSide, string> = {
  proponente: 'Propone',
  rival: 'Rival',
}

/** Pestañas de /partidos (`?tab=`). */
export const MATCH_TABS = ['recibidos', 'proximos', 'enviados'] as const
export type MatchTab = (typeof MATCH_TABS)[number]

export const MATCH_TAB_LABELS: Record<MatchTab, string> = {
  recibidos: 'Recibidos',
  proximos: 'Próximos',
  enviados: 'Enviados',
}

export function isMatchTab(value: string | null): value is MatchTab {
  return value !== null && (MATCH_TABS as readonly string[]).includes(value)
}
