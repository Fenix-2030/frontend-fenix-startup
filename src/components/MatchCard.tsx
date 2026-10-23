import { Link } from 'react-router-dom'
import { matchDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import type { MatchSide, MatchSummary, MatchTeam } from '../services/matches'
import { matchSides } from '../utils/matchTeams'
import { formatMatchRange } from '../utils/matchSchedule'
import { MatchStatusBadge } from './MatchStatusBadge'

function TeamName({ team, side, mySide }: { team?: MatchTeam; side: MatchSide; mySide: MatchSide | null }) {
  const name = team?.name ?? 'Equipo'
  if (mySide === side) {
    return (
      <strong className="font-bold text-indigo-700">
        {name}
        <span className="sr-only"> (tu equipo)</span>
      </strong>
    )
  }
  return <span>{name}</span>
}

/** Card de partido para listas: enlaza al detalle. */
export function MatchCard({ match }: { match: MatchSummary }) {
  const { proponente, rival } = matchSides(match.teams)
  const mySide = match.viewer.myTeamSide
  return (
    <Link
      to={matchDetailPath(match.id)}
      className="block h-full rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:shadow-md focus:outline-2 focus:outline-indigo-600"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
          {SPORT_LABELS[match.sport] ?? match.sport}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {match.viewer.canAccept ? (
            <span className="inline-flex items-center rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold text-white">
              Responder
            </span>
          ) : null}
          <MatchStatusBadge status={match.status} />
        </div>
      </div>
      <h2 className="mt-3 text-base break-words text-gray-900">
        <TeamName team={proponente} side="proponente" mySide={mySide} />
        <span className="px-1.5 text-sm font-normal text-gray-500">vs</span>
        <TeamName team={rival} side="rival" mySide={mySide} />
      </h2>
      <p className="mt-2 text-sm font-medium text-gray-700">{formatMatchRange(match.startAt, match.endAt)}</p>
      <p className="mt-1 text-sm break-words text-gray-500">
        {match.venue.name} · {match.venue.city}
      </p>
    </Link>
  )
}
