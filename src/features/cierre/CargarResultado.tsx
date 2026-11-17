import { Fragment, useState } from 'react'
import type { RefObject } from 'react'
import type { MatchReport } from '../../services/matches'
import { SCORE_MAX, SCORE_MIN, scoreText, stepScore } from './cierre'
import type { ClosureTeams, Score } from './cierre'
import { MinusIcon, PlusIcon } from './icons'

export interface CargarResultadoProps {
  teams: ClosureTeams
  /** Día y cancha del partido, bajo el título. */
  subtitle: string
  /** "gol" (fútbol) o "punto" (otros deportes): nombra los botones − y +. */
  unit: string
  /** Marcador de partida al corregir; sin él parte en 0 – 0. */
  initial: Score | null
  /** true al corregir un reporte ya enviado. */
  editing: boolean
  /** El otro capitán ya cargó el suyo (`WAITING_ME`). */
  rivalReported: boolean
  busy: boolean
  titleRef: RefObject<HTMLHeadingElement>
  onSubmit: (report: MatchReport) => void
  onNotPlayed: () => void
  /** Solo al corregir: volver sin cambiar el reporte. */
  onCancel?: () => void
}

/** AC-1 · "Cargar el resultado": un contador por equipo (0–99) con − y +, enviar y "no se jugó". */
export function CargarResultado({
  teams,
  subtitle,
  unit,
  initial,
  editing,
  rivalReported,
  busy,
  titleRef,
  onSubmit,
  onNotPlayed,
  onCancel,
}: CargarResultadoProps) {
  const [score, setScore] = useState<Score>(initial ?? { home: 0, away: 0 })

  function change(side: keyof Score, delta: 1 | -1): void {
    if (!busy) {
      setScore((current) => ({ ...current, [side]: stepScore(current[side], delta) }))
    }
  }

  const sides = [
    { side: 'home', team: teams.home },
    { side: 'away', team: teams.away },
  ] as const

  return (
    <>
      <h1 ref={titleRef} tabIndex={-1} className="pzr-title">
        {editing ? 'Corrige tu marcador' : '¿Cómo salió?'}
      </h1>
      <p className="pzr-lead">{subtitle}</p>

      <div className="pzr-board">
        {sides.map(({ side, team }, index) => {
          const value = score[side]
          const atMin = value <= SCORE_MIN
          const atMax = value >= SCORE_MAX
          return (
            <Fragment key={side}>
              {index > 0 ? <span className="pzr-board__sep" aria-hidden="true" /> : null}
              <fieldset className="pzr-counter">
                <legend className="pzr-counter__team">{team.name}</legend>
                <div className="pzr-counter__row">
                  {/* aria-disabled (no `disabled`): en el tope el botón conserva el foco. */}
                  <button
                    type="button"
                    className="pzr-step"
                    aria-label={`Restar un ${unit} a ${team.name}`}
                    aria-disabled={atMin || busy || undefined}
                    onClick={() => change(side, -1)}
                  >
                    <MinusIcon />
                  </button>
                  <output className="pzr-counter__value" aria-live="polite" aria-atomic="true">
                    {value}
                  </output>
                  <button
                    type="button"
                    className="pzr-step pzr-step--plus"
                    aria-label={`Sumar un ${unit} a ${team.name}`}
                    aria-disabled={atMax || busy || undefined}
                    onClick={() => change(side, 1)}
                  >
                    <PlusIcon />
                  </button>
                </div>
              </fieldset>
            </Fragment>
          )
        })}
      </div>

      <p className="pzr-note">
        {rivalReported
          ? `${teams.other?.name ?? 'El otro equipo'} ya cargó su marcador. Si el tuyo coincide, el resultado queda confirmado.`
          : 'El resultado queda confirmado cuando el otro capitán carga el mismo marcador.'}
      </p>

      <div className="pzr-actions">
        <button
          type="button"
          className="pzr-btn pzr-btn--primary"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onSubmit({ ...score, notPlayed: false })
          }}
        >
          {busy ? 'Enviando…' : `Enviar resultado ${scoreText(score)}`}
        </button>
        <button
          type="button"
          className="pzr-btn"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onNotPlayed()
          }}
        >
          El partido no se jugó
        </button>
        {onCancel ? (
          <button type="button" className="pzr-btn pzr-btn--link" onClick={onCancel}>
            Volver sin cambiar
          </button>
        ) : null}
      </div>
    </>
  )
}
