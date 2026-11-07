import { useState } from 'react'
import { teamInitials } from './versusText'

/**
 * SCRUM-126 · escena versus de la dirección A "Pizarra" (SPEC SCRUM-78 §3). Es decorativa:
 * va `aria-hidden` y el detalle publica su resumen `sr-only`. Solo anima `transform` y
 * `opacity`, una vez, y solo si el contenedor `.pzd` está en `data-motion="full"`.
 */

export interface VersusTeam {
  name: string
  logoUrl: string | null
}

export type VersusOutcome = 'pending' | 'confirmed' | 'quiet'

export interface VersusSceneProps {
  proponente: VersusTeam
  /** null en partidos legados sin rival. */
  rival: VersusTeam | null
  venue: string
  comuna: string
  day: string
  hour: string
  duration: string
  /** true = básquetbol: la pelota del saque es naranja. */
  basket: boolean
  outcome: VersusOutcome
  /** Juega la revelación (escudos que chocan, disco, datos). */
  reveal: boolean
  /** Juega el sello CONFIRMADO y el saque (recién aceptado en esta visita). */
  celebrate: boolean
}

function Escudo({ team, side }: { team: VersusTeam | null; side: 'proponente' | 'rival' }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`pzd-team pzd-team--${side}`}>
      <div className={`pzd-escudo pzd-escudo--${side}`}>
        {team?.logoUrl && !failed ? (
          <img src={team.logoUrl} alt="" className="pzd-escudo__logo" onError={() => setFailed(true)} />
        ) : (
          <span className="pzd-escudo__initials">{team ? teamInitials(team.name) : '?'}</span>
        )}
      </div>
      <p className="pzd-team__name">{team?.name ?? 'Sin rival'}</p>
    </div>
  )
}

export function VersusScene({
  proponente,
  rival,
  venue,
  comuna,
  day,
  hour,
  duration,
  basket,
  outcome,
  reveal,
  celebrate,
}: VersusSceneProps) {
  return (
    <div
      className="pzd-cartel"
      aria-hidden="true"
      data-outcome={outcome}
      data-reveal={reveal ? '' : undefined}
      data-celebrate={celebrate ? '' : undefined}
    >
      <div className="pzd-versus">
        <Escudo team={proponente} side="proponente" />
        <div className="pzd-center">
          {outcome === 'confirmed' ? (
            <span className={`pzd-ball${basket ? ' pzd-ball--basket' : ''}`} />
          ) : (
            <span className="pzd-disc">vs</span>
          )}
        </div>
        <Escudo team={rival} side="rival" />
      </div>
      {outcome === 'confirmed' ? (
        <div className="pzd-stamp-row">
          <span className="pzd-stamp">Confirmado</span>
        </div>
      ) : null}
      <dl className="pzd-data">
        <div className="pzd-data__venue">
          <dt>Cancha</dt>
          <dd>{venue}</dd>
        </div>
        <div>
          <dt>Comuna</dt>
          <dd>{comuna}</dd>
        </div>
        <div>
          <dt>Día</dt>
          <dd>{day}</dd>
        </div>
        <div>
          <dt>Hora</dt>
          <dd>{hour}</dd>
        </div>
        <div>
          <dt>Duración</dt>
          <dd>{duration}</dd>
        </div>
      </dl>
    </div>
  )
}
