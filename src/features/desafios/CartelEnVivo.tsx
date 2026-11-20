import { formatSantiagoTime } from '../../utils/matchSlots'
import { Escudo } from './Escudo'
import { cartelSummary, formatLongDay } from './lanzar'

export interface CartelEnVivoProps {
  team: { name: string; logoUrl: string | null }
  rival: { id: string; name: string; logoUrl: string | null } | null
  venueName: string | null
  startIso: string | null
  /** Minutos (60/90/120). */
  duration: number
  /** true desde el toque en "Lanzar desafío" hasta el 201 o el error (SPEC §3). */
  flying: boolean
}

/**
 * Cartel que se arma en vivo (SPEC SCRUM-78 §1, §3, §7): tu escudo a la izquierda, el hueco "?"
 * del rival a la derecha y la franja central con cancha y horario. Cada dato entra remontándose
 * con `key` (animación de 220 ms en CSS). Es decorativo (`aria-hidden`): el resumen va en `sr-only`.
 */
export function CartelEnVivo({ team, rival, venueName, startIso, duration, flying }: CartelEnVivoProps) {
  const start = startIso ? new Date(startIso) : null
  return (
    <div className="pzl-cartel-wrap">
      <div className="pzl-cartel" aria-hidden="true" data-flying={flying ? '' : undefined} data-testid="cartel">
        <div className="pzl-cartel__teams">
          <div className="pzl-side">
            <Escudo name={team.name} logoUrl={team.logoUrl} />
            <span className="pzl-side__name">{team.name}</span>
          </div>
          <span className="pzl-vs">vs</span>
          <div className="pzl-side">
            {rival ? (
              <span key={`crest-${rival.id}`} className="pzl-dato">
                <Escudo name={rival.name} logoUrl={rival.logoUrl} />
              </span>
            ) : (
              <span className="pzl-hueco">?</span>
            )}
            <span key={rival ? `name-${rival.id}` : 'none'} className={`pzl-side__name${rival ? ' pzl-dato' : ''}`}>
              {rival?.name ?? 'Tu rival'}
            </span>
          </div>
        </div>
        <div className="pzl-cartel__strip">
          {venueName ? (
            <span key={venueName} className="pzl-dato pzl-strip__venue">
              {venueName}
            </span>
          ) : (
            <span className="pzl-strip__empty" />
          )}
          {start ? (
            <span key={`${startIso}|${duration}`} className="pzl-dato pzl-strip__when">
              {formatLongDay(start)} · {formatSantiagoTime(start)} · {duration} min
            </span>
          ) : (
            <span className="pzl-strip__empty" />
          )}
        </div>
      </div>
      <p className="pzc-sr">
        {cartelSummary({ teamName: team.name, rivalName: rival?.name ?? null, venueName, startIso, duration })}
      </p>
    </div>
  )
}
