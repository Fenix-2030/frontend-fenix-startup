import type { MatchReport } from '../../services/matches'
import { Escudo } from '../desafios/Escudo'
import type { ClosureTeams } from './cierre'

/**
 * Marcador con los dos escudos y el nombre de cada equipo bajo el suyo, en el orden local – visita
 * del contrato. Visual: quien lo usa agrega el resumen para lectores de pantalla.
 */
export function Marcador({ teams, report }: { teams: Pick<ClosureTeams, 'home' | 'away'>; report: MatchReport }) {
  return (
    <div className="pzr-versus" aria-hidden="true">
      <div className="pzr-team" data-side="home">
        <Escudo name={teams.home.name} logoUrl={teams.home.logoUrl} />
        <span className="pzr-team__name">{teams.home.name}</span>
      </div>
      {report.notPlayed ? (
        <span className="pzr-score pzr-score--text">No se jugó</span>
      ) : (
        <span className="pzr-score">
          {report.home}
          <span className="pzr-score__dash"> – </span>
          {report.away}
        </span>
      )}
      <div className="pzr-team" data-side="away">
        <Escudo name={teams.away.name} logoUrl={teams.away.logoUrl} />
        <span className="pzr-team__name">{teams.away.name}</span>
      </div>
    </div>
  )
}
