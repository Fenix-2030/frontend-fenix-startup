import { Link } from 'react-router-dom'
import { matchDetailPath } from '../constants/routes'
import { MATCH_SIDE_LABELS } from '../constants/matches'
import { SPORT_LABELS } from '../constants/teams'
import type { MatchSummary } from '../services/matches'
import { matchSides } from '../utils/matchTeams'
import { formatMatchRange } from '../utils/matchSchedule'
import { MatchStatusBadge } from './MatchStatusBadge'
import { Chip } from './ui/Chip'
import { MatchupSplit } from './ui/MatchupSplit'

/** Card de partido para listas: enlaza al detalle. Los equipos van separados por la
 * línea de mitad de cancha y el círculo "vs" (MatchupSplit). */
export function MatchCard({ match }: { match: MatchSummary }) {
  const { proponente, rival } = matchSides(match.teams)
  const mySide = match.viewer.myTeamSide
  return (
    <Link
      to={matchDetailPath(match.id)}
      className="block h-full overflow-hidden rounded-cancha bg-superficie shadow-pintada outline-offset-2 hover:shadow-[0_2px_0_var(--color-tiza)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5">
        <span className="text-sm font-semibold text-tiza">{SPORT_LABELS[match.sport] ?? match.sport}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {match.viewer.canAccept ? <Chip tone="cancha">Responder</Chip> : null}
          <MatchStatusBadge status={match.status} />
        </div>
      </div>
      <div className="px-4 pt-3 pb-4">
        <MatchupSplit
          as="h2"
          left={{ name: proponente?.name ?? 'Equipo', caption: MATCH_SIDE_LABELS.proponente, mine: mySide === 'proponente' }}
          right={{ name: rival?.name ?? 'Equipo', caption: MATCH_SIDE_LABELS.rival, mine: mySide === 'rival' }}
        />
      </div>
      <div className="border-t-2 border-losa px-4 pt-3 pb-3.5">
        <p className="text-base font-bold text-asfalto">{formatMatchRange(match.startAt, match.endAt)}</p>
        <p className="mt-0.5 text-sm break-words text-tiza">
          {match.venue.name} · {match.venue.city}
        </p>
      </div>
    </Link>
  )
}
