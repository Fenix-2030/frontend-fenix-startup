import type { ReactNode, RefObject } from 'react'
import type { Callup, CallupResponse } from '../../services/callup'
import type { MatchDetail } from '../../services/matches'
import { CLOSED_TEXT, DECLINE_HINT, ROLE_LABELS, confirmedText, formatClp, weekdayName } from './convocatoria'
import { MatchHeader } from './Partes'

export interface VistaJugadorProps {
  match: MatchDetail
  callup: Callup
  /** Cuota por jugador; `null` si la cancha no tiene precio (no se muestra). */
  fee: number | null
  busy: boolean
  alert: ReactNode
  titleRef: RefObject<HTMLHeadingElement>
  onRespond: (response: CallupResponse) => void
}

function answerText(response: CallupResponse): string {
  return response === 'voy' ? 'Vas al partido.' : 'Avisaste que no puedes.'
}

/**
 * Vista del jugador (artboard `Jugador-Convocatoria`): el partido, su puesto, quiénes confirmaron
 * y "Voy" (azul) / "No puedo". Tras responder muestra la respuesta y permite cambiarla. Si no está
 * convocado, o la convocatoria está cerrada, no hay botones.
 */
export function VistaJugador({ match, callup, fee, busy, alert, titleRef, onRespond }: VistaJugadorProps) {
  const { mine, closed } = callup
  const day = weekdayName(match.startAt)
  const title = mine ? `Te convocaron para el ${day || 'partido'}` : 'No estás en la convocatoria'

  const extra = (
    <>
      {mine ? (
        <div>
          <dt>Tu puesto</dt>
          <dd>{ROLE_LABELS[mine.role]}</dd>
        </div>
      ) : null}
      {mine && fee !== null ? (
        <div>
          <dt>Cuota</dt>
          <dd>{formatClp(fee)} por jugador</dd>
        </div>
      ) : null}
    </>
  )

  const button = (response: CallupResponse) => (
    <button
      key={response}
      type="button"
      className={response === 'voy' ? 'pzcv-btn pzcv-btn--primary' : 'pzcv-btn'}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) onRespond(response)
      }}
    >
      {response === 'voy' ? 'Voy' : 'No puedo'}
    </button>
  )

  let actions: ReactNode = null
  if (mine && !closed) {
    // "Voy" es siempre el azul; tras responder solo queda la opción contraria para cambiar.
    const options: CallupResponse[] = mine.response === null ? ['voy', 'no_puedo'] : mine.response === 'voy' ? ['no_puedo'] : ['voy']
    actions = (
      <div className="pzcv-actions">
        {mine.response !== null ? <p className="pzcv-section__hint">¿Cambió algo? Puedes cambiar tu respuesta.</p> : null}
        <div className="pzcv-actions__pair">{options.map(button)}</div>
      </div>
    )
  }

  return (
    <>
      <p className="pzcv-eyebrow">Convocatoria · {callup.teamName}</p>
      <h1 ref={titleRef} tabIndex={-1} className="pzcv-title">
        {title}
      </h1>
      {match.status === 'propuesto' ? <p className="pzcv-lead">El rival todavía no acepta el desafío.</p> : null}
      {alert}
      <MatchHeader match={match} extra={extra} />

      {mine ? <p className="pzcv-lead">{confirmedText(callup.players)}</p> : null}

      {closed ? (
        <div className="pzcv-info">
          <p>{CLOSED_TEXT}</p>
        </div>
      ) : null}

      {!mine && !closed ? (
        <div className="pzcv-info">
          <p>
            <strong>Tu capitán todavía no te suma a este partido.</strong> Si te convoca, te llegará una notificación.
          </p>
        </div>
      ) : null}

      {mine && mine.response !== null ? (
        <p className="pzcv-answer" data-response={mine.response}>
          {answerText(mine.response)}
        </p>
      ) : null}

      {mine && !closed && mine.response !== 'no_puedo' ? <p className="pzcv-lead">{DECLINE_HINT}</p> : null}

      {actions ?? <div className="pzcv-spacer" />}
    </>
  )
}
