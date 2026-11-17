import { Link } from 'react-router-dom'
import { matchResultPath } from '../../constants/routes'
import type { MatchClosure } from '../../services/matches'
import { CLOSURE_CTA, CLOSURE_LABELS, closureNeedsAction, reportSentence, scoreSentence } from './cierre'
import type { ClosureTeams } from './cierre'
import './cierre.css'

function stateText(closure: MatchClosure, teams: ClosureTeams): string {
  switch (closure.status) {
    case 'PLAYED':
      // `matchClosure()` garantiza `result` en PLAYED.
      return closure.result ? scoreSentence(teams, closure.result) : ''
    case 'NOT_PLAYED':
      return 'Los dos capitanes avisaron que el partido no se jugó.'
    case 'WAITING_RIVAL':
      return closure.myReport
        ? `Tú cargaste: ${reportSentence(teams, closure.myReport)}. Falta el otro capitán.`
        : 'Falta el otro capitán.'
    case 'DISPUTED':
      return 'Los marcadores no coinciden. Mientras tanto no cuenta para el historial.'
    case 'WAITING_ME':
      return `${teams.other?.name ?? 'El otro equipo'} ya cargó su marcador. Falta el tuyo.`
    default:
      return 'El partido ya terminó. Carga el marcador para cerrarlo.'
  }
}

/**
 * AC-5 · Estado del cierre en el detalle del partido, con el enlace a la pantalla del cierre.
 * Solo se monta cuando `matchClosure()` devuelve un cierre.
 */
export function EstadoCierre({ matchId, closure, teams }: { matchId: string; closure: MatchClosure; teams: ClosureTeams }) {
  return (
    <section className="pzr-state" data-action={closureNeedsAction(closure.status)} aria-labelledby="cierre-estado">
      <h2 id="cierre-estado" className="pzr-state__tag">
        {CLOSURE_LABELS[closure.status]}
      </h2>
      <p className="pzr-state__text">{stateText(closure, teams)}</p>
      <Link to={matchResultPath(matchId)} className={closureNeedsAction(closure.status) ? 'pzr-btn pzr-btn--primary' : 'pzr-btn'}>
        {CLOSURE_CTA[closure.status]}
      </Link>
    </section>
  )
}
