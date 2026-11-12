import { Escudo } from './Escudo'
import { pickText, shortDayLabel } from './cuando'

export interface CartelMiniProps {
  team: { name: string; logoUrl: string | null }
  rival: { name: string; logoUrl: string | null } | null
  venueName: string | null
  /** "YYYY-MM-DD" en Chile. */
  dayKey: string
  /** ISO del inicio elegido o null. */
  startIso: string | null
  duration: number
}

/**
 * SCRUM-165 · resumen del versus compacto y fijo del paso "¿Cuándo se juega?" (brief SCRUM-164 §4.2):
 * los dos escudos solapados, "A vs B" en una línea y el día y rango en amarillo · cancha; "(+1)" si
 * termina al día siguiente. Solo en mobile y tablet (desde 1024 px se ve el CartelEnVivo). Es
 * decorativo (`aria-hidden`): el resumen accesible es el del CartelEnVivo, que sigue en el DOM.
 */
export function CartelMini({ team, rival, venueName, dayKey, startIso, duration }: CartelMiniProps) {
  const when = startIso ? pickText(dayKey, new Date(startIso), duration).short : `${shortDayLabel(dayKey)} · elige la hora`
  return (
    <div className="pzl-mini-wrap">
      <div className="pzl-mini" aria-hidden="true" data-testid="cartel-mini">
        <span className="pzl-mini__crest">
          <Escudo name={team.name} logoUrl={team.logoUrl} />
          <Escudo name={rival?.name ?? null} logoUrl={rival?.logoUrl ?? null} />
        </span>
        <span className="pzl-mini__body">
          <span className="pzl-mini__teams">
            {team.name} <span className="pzl-mini__vs">vs</span> {rival?.name ?? 'Tu rival'}
          </span>
          <span className="pzl-mini__meta">
            <span key={when} className="pzl-mini__when pzl-dato">
              {when}
            </span>
            {venueName ? ` · ${venueName}` : null}
          </span>
        </span>
      </div>
    </div>
  )
}
