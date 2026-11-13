import { MATCH_STATUS_LABELS } from '../../constants/matches'
import type { PostMatch } from '../../services/posts'
import { teamInitials } from '../desafios/bandeja'
import { STAMP_TEXT, matchLine, sideName, stampFor } from './muroText'

export type VersusMatch = Pick<PostMatch, 'status' | 'startAt' | 'venue' | 'teams'>

function Shield({ name }: { name: string | null }) {
  return (
    <span className="pzm-shield" aria-hidden="true">
      {name === null ? '?' : teamInitials(name)}
    </span>
  )
}

/**
 * SPEC SCRUM-169 §4 · Tarjeta versus de un partido adjunto: escudos con iniciales, círculo
 * "vs", nombres y "día · hora · cancha" en hora de Chile. Sello CONFIRMADO ✓ o POR CONFIRMAR;
 * cancelado/rechazado sin sello y atenuado (el estado va en texto para lectores de pantalla).
 */
export function MatchVersus({ match }: { match: VersusMatch }) {
  const stamp = stampFor(match.status)
  const proponente = match.teams.proponente
  const rival = match.teams.rival
  return (
    <div className="pzm-versus" data-status={match.status}>
      <div className="pzm-versus__teams">
        <span className="pzm-versus__side">
          <Shield name={proponente?.name ?? null} />
          <span className="pzm-versus__name">{sideName(proponente)}</span>
        </span>
        <span className="pzm-versus__vs" aria-hidden="true">
          vs
        </span>
        <span className="pzc-sr"> contra </span>
        <span className="pzm-versus__side pzm-versus__side--rival">
          <Shield name={rival?.name ?? null} />
          <span className="pzm-versus__name">{sideName(rival)}</span>
        </span>
      </div>
      <p className="pzm-versus__line">{matchLine(match)}</p>
      {stamp === null ? (
        <p className="pzc-sr">Partido {MATCH_STATUS_LABELS[match.status].toLowerCase()}</p>
      ) : (
        <span className="pzm-stamp" data-kind={stamp}>
          {STAMP_TEXT[stamp]}
        </span>
      )}
    </div>
  )
}
