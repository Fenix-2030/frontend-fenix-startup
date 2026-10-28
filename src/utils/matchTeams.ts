import type { MatchTeam } from '../services/matches'

/** Proponente y rival de un partido (por `side`; en partidos legados, por orden). */
export function matchSides(teams: readonly MatchTeam[]): { proponente?: MatchTeam; rival?: MatchTeam } {
  const proponente = teams.find((team) => team.side === 'proponente') ?? teams.find((team) => team.side === null)
  const rival = teams.find((team) => team.side === 'rival') ?? teams.find((team) => team !== proponente)
  return { proponente, rival }
}
