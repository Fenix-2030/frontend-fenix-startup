import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { muroPublishResultPath } from '../../constants/routes'
import type { HeadToHead } from '../../services/matches'
import { PUBLICAR_EN_MURO_HABILITADO, headToHeadText, resultHeadline, scoreSentence } from './cierre'
import type { ClosureTeams, Score } from './cierre'
import { Marcador } from './Marcador'
import type { ResultCartel } from './useResultCartel'

export type HeadToHeadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: HeadToHead }

/** Destino de un enlace con `state` (la revancha lleva el rival precargado). */
export interface LinkTarget {
  to: string
  state?: unknown
}

export interface ResultadoConfirmadoProps {
  matchId: string
  teams: ClosureTeams
  result: Score
  /** "Amistoso · sábado 14 de noviembre". */
  eyebrow: string
  venue: string
  /** "Providencia · Fútbol". */
  venueSub: string
  headToHead: HeadToHeadState
  cartel: ResultCartel
  /** Lanzar desafío con rival y cancha precargados; `null` si quien mira no es de ningún equipo. */
  rematch: LinkTarget | null
  /**
   * SCRUM-199 (code-review de SCRUM-198) · Si quien mira no capitanea su equipo en este partido, en
   * vez del botón se explica quién puede pedir la revancha.
   */
  rematchNote?: string | null
  titleRef: RefObject<HTMLHeadingElement>
  /** SCRUM-199: por defecto `PUBLICAR_EN_MURO_HABILITADO`. */
  canPublish?: boolean
}

/**
 * AC-3 · "Resultado confirmado": cartel de resultado con sello "Confirmado", cara a cara, revancha,
 * compartir el cartel y publicar en el muro (SCRUM-199).
 */
export function ResultadoConfirmado({
  matchId,
  teams,
  result,
  eyebrow,
  venue,
  venueSub,
  headToHead,
  cartel,
  rematch,
  rematchNote = null,
  titleRef,
  canPublish = PUBLICAR_EN_MURO_HABILITADO,
}: ResultadoConfirmadoProps) {
  const headline = resultHeadline(teams, result)
  const shareLabel = cartel.status === 'loading' ? 'Preparando el cartel…' : cartel.shareable ? 'Compartir cartel' : 'Descargar cartel'

  return (
    <>
      <figure className="pzr-cartel">
        <p className="pzr-cartel__eyebrow">{eyebrow}</p>
        <h1 ref={titleRef} tabIndex={-1} className="pzr-cartel__headline">
          {headline.lead}
          {headline.name ? (
            <>
              {' '}
              <span className="pzr-cartel__winner">{headline.name}</span>
            </>
          ) : null}
        </h1>
        <p className="pzr-stamp">Confirmado</p>
        <Marcador teams={teams} report={{ ...result, notPlayed: false }} />
        <div className="pzr-cartel__foot">
          <div>
            <div className="pzr-cartel__venue">{venue}</div>
            <div className="pzr-cartel__sub">{venueSub}</div>
          </div>
          <span className="pzr-cartel__brand" aria-hidden="true">
            Fénix
          </span>
        </div>
        <figcaption className="pzc-sr">
          {scoreSentence(teams, result)}. Resultado confirmado por ambos capitanes.
        </figcaption>
      </figure>

      <section className="pzr-h2h" aria-labelledby="cierre-h2h">
        <h2 id="cierre-h2h" className="pzr-h2h__label">
          Cara a cara
        </h2>
        {headToHead.status === 'loading' ? (
          <p className="pzr-h2h__value" role="status">
            Cargando historial…
          </p>
        ) : null}
        {headToHead.status === 'error' ? <p className="pzr-h2h__value">No pudimos cargar el historial</p> : null}
        {headToHead.status === 'ready' ? <p className="pzr-h2h__value">{headToHeadText(teams, headToHead.data)}</p> : null}
      </section>

      {cartel.status === 'error' ? (
        <div role="alert" className="pzr-alert">
          <p>No pudimos crear el cartel para compartir.</p>
        </div>
      ) : null}

      {rematch === null && rematchNote ? <p className="pzr-lead">{rematchNote}</p> : null}

      <div className="pzr-actions">
        {rematch ? (
          <Link to={rematch.to} state={rematch.state} className="pzr-btn pzr-btn--primary">
            Pedir la revancha
          </Link>
        ) : null}
        <div className="pzr-actions__pair">
          {cartel.status === 'error' ? (
            <button type="button" className="pzr-btn" onClick={cartel.retry}>
              Reintentar el cartel
            </button>
          ) : (
            /* aria-disabled (no `disabled`): mientras se prepara o comparte, el botón conserva el foco. */
            <button
              type="button"
              className="pzr-btn"
              aria-disabled={cartel.status === 'loading' || cartel.busy || undefined}
              onClick={() => void cartel.share()}
            >
              {shareLabel}
            </button>
          )}
          {canPublish ? (
            // SCRUM-199: el muro abre el composer con este resultado adjunto (`?resultado=`).
            <Link to={muroPublishResultPath(matchId)} className="pzr-btn">
              Publicar en el muro
            </Link>
          ) : null}
        </div>
      </div>
      <p role="status" aria-live="polite" className="pzc-sr">
        {cartel.announcement}
      </p>
    </>
  )
}
