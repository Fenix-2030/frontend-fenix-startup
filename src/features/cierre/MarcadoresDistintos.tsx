import type { RefObject } from 'react'
import type { MatchReport } from '../../services/matches'
import { reportSentence, reportText } from './cierre'
import type { ClosureTeams } from './cierre'

export interface MarcadoresDistintosProps {
  teams: ClosureTeams
  mine: MatchReport
  rival: MatchReport
  busy: boolean
  titleRef: RefObject<HTMLHeadingElement>
  /** Envía el reporte del rival como propio. */
  onAccept: () => void
  onEdit: () => void
  onContact: () => void
}

function Reporte({ who, label, teams, report }: { who: 'me' | 'rival'; label: string; teams: ClosureTeams; report: MatchReport }) {
  return (
    <div className="pzr-report" data-who={who}>
      <h2 className="pzr-report__label">{label}</h2>
      <span className={report.notPlayed ? 'pzr-report__score pzr-report__score--text' : 'pzr-report__score'} aria-hidden="true">
        {reportText(report)}
      </span>
      <span className="pzr-report__teams" aria-hidden="true">
        {teams.home.name} – {teams.away.name}
      </span>
      <span className="pzc-sr">{reportSentence(teams, report)}</span>
    </div>
  )
}

/** AC-4 · "Marcadores distintos": compara los dos reportes; aceptar el del rival, corregir o hablar. */
export function MarcadoresDistintos({ teams, mine, rival, busy, titleRef, onAccept, onEdit, onContact }: MarcadoresDistintosProps) {
  return (
    <>
      <h1 ref={titleRef} tabIndex={-1} className="pzr-title">
        Los marcadores no coinciden
      </h1>
      <p className="pzr-lead">Mientras no coincidan, el partido queda en disputa y no cuenta para el historial.</p>

      <section className="pzr-compare" aria-label="Marcadores cargados">
        <Reporte who="me" label="Tú cargaste" teams={teams} report={mine} />
        <Reporte who="rival" label="El rival cargó" teams={teams} report={rival} />
      </section>

      <p className="pzr-info">
        Pónganse de acuerdo entre capitanes. Cualquiera de los dos puede cambiar su marcador; cuando coincidan, se
        confirma solo.
      </p>

      <div className="pzr-actions">
        <button
          type="button"
          className="pzr-btn pzr-btn--primary"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onAccept()
          }}
        >
          {busy ? 'Enviando…' : rival.notPlayed ? 'Aceptar que no se jugó' : `Aceptar ${reportText(rival)}`}
        </button>
        <button
          type="button"
          className="pzr-btn"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onEdit()
          }}
        >
          Corregir mi marcador
        </button>
        <button type="button" className="pzr-btn pzr-btn--link" onClick={onContact}>
          Hablar con el capitán de {teams.other?.name ?? 'el otro equipo'}
        </button>
      </div>
    </>
  )
}
