import type { RefObject } from 'react'
import type { MatchReport } from '../../services/matches'
import { reportSentence, reportText } from './cierre'
import type { ClosureTeams } from './cierre'
import { Marcador } from './Marcador'

export interface EsperandoRivalProps {
  teams: ClosureTeams
  report: MatchReport
  titleRef: RefObject<HTMLHeadingElement>
  onNotify: () => void
  onEdit: () => void
}

/** AC-2 · "Esperando al rival": mi marcador, los 3 pasos, avisar por WhatsApp y corregir. */
export function EsperandoRival({ teams, report, titleRef, onNotify, onEdit }: EsperandoRivalProps) {
  const otherName = teams.other?.name ?? 'el otro equipo'
  return (
    <>
      <h1 ref={titleRef} tabIndex={-1} className="pzr-title">
        Resultado enviado
      </h1>

      <section className="pzr-card" aria-label="Tu marcador">
        <Marcador teams={teams} report={report} />
        <p className="pzc-sr">Tú cargaste: {reportSentence(teams, report)}.</p>
        <p className="pzr-pill">Esperando a {otherName}</p>
      </section>

      <ol className="pzr-steps">
        <li data-done="true">
          <span className="pzr-steps__num" aria-hidden="true">
            1
          </span>
          <span>
            <span className="pzc-sr">Listo: </span>
            {report.notPlayed ? 'Tú avisaste que no se jugó' : `Tú cargaste ${reportText(report)}`}
          </span>
        </li>
        <li>
          <span className="pzr-steps__num" aria-hidden="true">
            2
          </span>
          <span>Falta que el capitán de {otherName} lo confirme</span>
        </li>
        <li>
          <span className="pzr-steps__num" aria-hidden="true">
            3
          </span>
          <span>
            {report.notPlayed
              ? 'El partido queda cerrado como no jugado'
              : 'Sale el cartel con el resultado y la revancha'}
          </span>
        </li>
      </ol>

      <div className="pzr-actions">
        <button type="button" className="pzr-btn pzr-btn--primary" onClick={onNotify}>
          Avisarle por WhatsApp
        </button>
        <button type="button" className="pzr-btn" onClick={onEdit}>
          Corregir mi marcador
        </button>
      </div>
    </>
  )
}
