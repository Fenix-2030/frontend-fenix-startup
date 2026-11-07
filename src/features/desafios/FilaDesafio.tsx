import { Link } from 'react-router-dom'
import { matchDetailPath } from '../../constants/routes'
import type { MatchSummary } from '../../services/matches'
import { formatLongDay, formatShortDay, formatTime } from '../../utils/matchSchedule'
import { matchSides } from '../../utils/matchTeams'
import { durationMinutes, rowLabel } from './bandeja'
import type { BandejaTab } from './bandeja'
import { Escudo } from './Escudo'

/**
 * Fila de la bandeja: los dos escudos con "vs", cancha, día y hora, y la etiqueta del
 * estado. Enlaza al detalle (donde se responde, SCRUM-126). El nombre accesible es el
 * resumen de SPEC §4 "Accesible"; la parte visual va `aria-hidden` para no leerla dos veces.
 */
export function FilaDesafio({ match, tab, now }: { match: MatchSummary; tab: BandejaTab; now: number }) {
  const { proponente, rival } = matchSides(match.teams)
  const left = proponente?.name ?? 'Equipo'
  const right = rival?.name ?? 'Equipo'
  const label = rowLabel(match, tab, now)
  const start = new Date(match.startAt)
  const validStart = !Number.isNaN(start.getTime())
  const day = validStart ? formatShortDay(start) : '—'
  const time = validStart ? formatTime(start) : ''
  const minutes = durationMinutes(match)

  const summary = [
    `${left} contra ${right}`,
    match.venue.name,
    validStart ? formatLongDay(match.startAt) : null,
    time || null,
    minutes !== null ? `${minutes} minutos` : null,
  ]
    .filter(Boolean)
    .join(', ')
  const status = [label.tag, label.note].filter(Boolean).join('. ')

  return (
    <Link
      to={matchDetailPath(match.id)}
      className="pzb-row"
      data-tone={label.tone}
      aria-label={`${summary}. ${status}.`}
    >
      <span className="pzb-row__visual" aria-hidden="true">
        <span className="pzb-row__top">
          <span className="pzb-tag" data-tone={label.tone}>
            {label.tag}
          </span>
        </span>
        <span className="pzb-row__body">
          <span className="pzb-versus">
            <Escudo name={left} logoUrl={proponente?.logoUrl ?? null} />
            <span className="pzb-vs">vs</span>
            <Escudo name={right} logoUrl={rival?.logoUrl ?? null} />
          </span>
          <span className="pzb-row__info">
            <span className="pzb-row__teams">
              {left} <span className="pzb-row__vs-text">vs</span> {right}
            </span>
            <span className="pzb-row__meta">
              {match.venue.name} · {day}
              {time ? ` · ${time}` : ''}
            </span>
            {label.note ? <span className="pzb-row__note">{label.note}</span> : null}
          </span>
        </span>
      </span>
    </Link>
  )
}
