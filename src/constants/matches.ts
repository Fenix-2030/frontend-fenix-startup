import type { MatchSide, MatchStatus } from '../services/matches'

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  propuesto: 'Propuesto',
  confirmado: 'Confirmado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
}

/**
 * Badge de estado (siempre con texto, nunca solo color), tokens SCRUM-49:
 * propuesto = línea con texto asfalto (7.56:1), confirmado = pasto (5.04:1),
 * rechazado = tiza (6.27:1), cancelado = cono (4.94:1), todos con texto blanco
 * salvo propuesto.
 */
export const MATCH_STATUS_CLASSES: Record<MatchStatus, string> = {
  propuesto: 'bg-linea text-asfalto',
  confirmado: 'bg-pasto text-white',
  rechazado: 'bg-tiza text-white',
  cancelado: 'bg-cono text-white',
}

export const MATCH_SIDE_LABELS: Record<MatchSide, string> = {
  proponente: 'Propone',
  rival: 'Rival',
}
