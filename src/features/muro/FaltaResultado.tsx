import { useId } from 'react'
import { Link } from 'react-router-dom'
import { matchResultPath } from '../../constants/routes'
import { matchSides } from '../../utils/matchTeams'
import { Escudo } from '../desafios/Escudo'
import { PENDING_RESULT_CTA, PENDING_RESULT_TITLES, moreText, playedLine } from './resultado'
import type { PendingResults } from './resultado'
import '../desafios/bandeja.css'

/**
 * SPEC SCRUM-192 artboard `Muro-Falta-Resultado` · Tarjeta naranja sobre "Tu próximo partido":
 * el partido más antiguo sin resultado, con el texto según el estado del cierre, el VS de escudos,
 * "Se jugó el …" y el botón al cierre del partido. Con más de uno, "y N más".
 */
export function FaltaResultado({ pending }: { pending: PendingResults }) {
  const titleId = useId()
  const { match, status } = pending.first
  const { proponente, rival } = matchSides(match.teams)
  const home = proponente?.name ?? 'Equipo'
  const away = rival?.name ?? 'Equipo'

  return (
    <section className="pzm-pending" data-status={status} aria-labelledby={titleId}>
      <h2 id={titleId} className="pzm-pending__title">
        {PENDING_RESULT_TITLES[status]}
        {pending.more > 0 ? <span className="pzm-pending__more"> · {moreText(pending.more)}</span> : null}
      </h2>
      <div className="pzm-pending__row">
        <span className="pzm-pending__vs" aria-hidden="true">
          <Escudo name={home} logoUrl={proponente?.logoUrl ?? null} />
          <span className="pzm-pending__vs-text">vs</span>
          <Escudo name={away} logoUrl={rival?.logoUrl ?? null} />
        </span>
        <span className="pzm-pending__info">
          <span className="pzm-pending__teams">
            {home} <span className="pzc-sr">contra</span>
            <span aria-hidden="true">vs</span> {away}
          </span>
          <span className="pzm-pending__when">{playedLine(match.startAt)}</span>
        </span>
      </div>
      <Link
        to={matchResultPath(match.id)}
        className="pzm-pending__cta"
        aria-label={`${PENDING_RESULT_CTA[status]}: ${home} contra ${away}`}
      >
        {PENDING_RESULT_CTA[status]}
      </Link>
    </section>
  )
}
