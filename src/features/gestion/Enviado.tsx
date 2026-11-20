import { Escudo } from '../desafios/Escudo'
import { SENT_STAMP, SENT_STATE_TEXT, SENT_STEPS_LABEL, sentSteps } from './enviado'
import './gestion.css'

interface SentTeam {
  name: string
  logoUrl: string | null
}

/**
 * SCRUM-239 · Escena de "Enviado" (lienzo "Gestion-6-Enviado"): los dos escudos, el disco "vs" y
 * el sello ENVIADO. Decorativa (`aria-hidden`): lo que dice va en el título y en el estado. La
 * secuencia de SCRUM-214 la pinta gestion.css solo si el contenedor `.pzg-sent` está en
 * `data-motion="full"`; si no, queda quieta con los mismos datos.
 */
export function EnviadoEscena({ team, rival }: { team: SentTeam; rival: SentTeam }) {
  return (
    <div className="pzg-sent__scene" aria-hidden="true">
      <div className="pzg-sent__versus">
        <span className="pzg-sent__crest pzg-sent__crest--left">
          <Escudo name={team.name} logoUrl={team.logoUrl} />
        </span>
        <span className="pzg-sent__vs">vs</span>
        <span className="pzg-sent__crest pzg-sent__crest--right">
          <Escudo name={rival.name} logoUrl={rival.logoUrl} />
        </span>
      </div>
      <div className="pzg-sent__stamp-row">
        <span className="pzg-sent__stamp">{SENT_STAMP}</span>
      </div>
    </div>
  )
}

/** SCRUM-239 · Estado del desafío: enviado → esperando al rival → ¡se juega! */
export function EnviadoEstado({ rivalName }: { rivalName: string }) {
  return (
    <ol className="pzg-sent__steps" aria-label={SENT_STEPS_LABEL}>
      {sentSteps(rivalName).map((step) => (
        <li
          key={step.state}
          className="pzg-sent__step"
          data-state={step.state}
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span className="pzg-sent__mark" aria-hidden="true">
            {step.state === 'done' ? (
              <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
                <path className="pzg-sent__check" d="M3 8.5l3.2 3.2L13 4.8" pathLength={1} />
              </svg>
            ) : null}
          </span>
          <span>
            {step.text}
            <span className="pzc-sr"> ({SENT_STATE_TEXT[step.state]})</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
