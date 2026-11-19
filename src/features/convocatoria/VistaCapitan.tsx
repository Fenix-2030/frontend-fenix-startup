import type { ReactNode, RefObject } from 'react'
import type { Callup, CallupResponse } from '../../services/callup'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import type { MatchDetail } from '../../services/matches'
import { CLOSED_TEXT, PROPOSED_TEXT, draftCounts, weekdayName } from './convocatoria'
import type { CallupDraft, DraftPlayer, Placement } from './convocatoria'
import { FichaFija, FichaMovible, MatchHeader } from './Partes'

export interface VistaCapitanProps {
  match: MatchDetail
  callup: Callup
  draft: CallupDraft
  dirty: boolean
  busy: boolean
  /** Guardando la lista (el botón lo dice). */
  saving: boolean
  alert: ReactNode
  titleRef: RefObject<HTMLHeadingElement>
  onPlace: (userId: string, target: Placement) => void
  onSave: () => void
  onRespond: (response: CallupResponse) => void
}

/**
 * Vista del capitán (artboard `Gestion-4-Convocatoria`, SPEC "Convocatoria — capitán"): conteos,
 * Titulares, Banca y No convocados. Tocar una ficha abre "Titular / Banca / Quitar". Único azul:
 * "Guardar convocatoria". Cerrada: las mismas secciones en solo lectura.
 */
export function VistaCapitan(props: VistaCapitanProps) {
  const { match, callup, draft, dirty, busy, saving, alert, titleRef, onPlace, onSave, onRespond } = props
  const { closed } = callup
  const counts = draftCounts(draft)
  const full = draft.players.length >= CALLUP_MAX_PLAYERS
  const day = weekdayName(match.startAt)

  function fichas(players: readonly DraftPlayer[], empty: string) {
    if (players.length === 0) return <p className="pzcv-empty">{empty}</p>
    return (
      <ul className="pzcv-grid">
        {players.map((player) => (
          <li key={player.userId}>
            {closed ? (
              <FichaFija name={player.name} isCaptain={player.isCaptain} role={player.role} response={player.response} />
            ) : (
              <FichaMovible
                name={player.name}
                isCaptain={player.isCaptain}
                role={player.role}
                response={player.response}
                disabled={busy}
                onPlace={(target) => onPlace(player.userId, target)}
              />
            )}
          </li>
        ))}
      </ul>
    )
  }

  const titulares = draft.players.filter((player) => player.role === 'titular')
  const banca = draft.players.filter((player) => player.role === 'banca')
  const mine = callup.mine

  return (
    <>
      <p className="pzcv-eyebrow">Convocatoria · {callup.teamName}</p>
      <h1 ref={titleRef} tabIndex={-1} className="pzcv-title">
        ¿Quiénes <em>{day ? `van el ${day}?` : 'van al partido?'}</em>
      </h1>
      {match.status === 'propuesto' && !closed ? <p className="pzcv-lead">{PROPOSED_TEXT}</p> : null}
      {alert}
      {closed ? (
        <div className="pzcv-info">
          <p>{CLOSED_TEXT}</p>
        </div>
      ) : null}

      <ul className="pzcv-stats" aria-label="Resumen de la convocatoria">
        <li className="pzcv-stat">
          <strong>{counts.titulares}</strong> titulares
        </li>
        <li className="pzcv-stat">
          <strong>{counts.banca}</strong> en banca
        </li>
        <li className="pzcv-stat">
          <strong>{counts.sinResponder}</strong> sin responder
        </li>
      </ul>

      <MatchHeader match={match} />

      <section className="pzcv-section" aria-labelledby="pzcv-titulares">
        <h2 id="pzcv-titulares">Titulares</h2>
        {closed ? null : <p className="pzcv-section__hint">Toca una ficha para moverla.</p>}
        {fichas(titulares, 'Todavía no hay titulares.')}
      </section>

      <section className="pzcv-section" aria-labelledby="pzcv-banca">
        <h2 id="pzcv-banca">Banca</h2>
        {fichas(banca, 'Nadie en la banca.')}
      </section>

      <section className="pzcv-section" aria-labelledby="pzcv-fuera">
        <h2 id="pzcv-fuera">No convocados</h2>
        {full && !closed ? <p className="pzcv-section__hint">Llegaste al máximo de {CALLUP_MAX_PLAYERS} convocados.</p> : null}
        {draft.notConvened.length === 0 ? (
          <p className="pzcv-empty">Todo el plantel está convocado.</p>
        ) : (
          <ul className="pzcv-grid">
            {draft.notConvened.map((player) => (
              <li key={player.userId}>
                {closed || full ? (
                  <FichaFija name={player.name} role={null} />
                ) : (
                  <FichaMovible name={player.name} role={null} disabled={busy} onPlace={(target) => onPlace(player.userId, target)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {mine && !closed ? (
        <fieldset className="pzcv-own">
          <legend>Tu respuesta</legend>
          <div className="pzcv-actions__pair">
            {(['voy', 'no_puedo'] as const).map((response) => (
              <button
                key={response}
                type="button"
                className="pzcv-btn pzcv-btn--choice"
                aria-pressed={mine.response === response}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy && mine.response !== response) onRespond(response)
                }}
              >
                {response === 'voy' ? 'Voy' : 'No puedo'}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {closed ? (
        <div className="pzcv-spacer" />
      ) : (
        <div className="pzcv-actions">
          {dirty ? (
            <p className="pzcv-section__hint" role="status">
              Tienes cambios sin guardar.
            </p>
          ) : null}
          <button
            type="button"
            className="pzcv-btn pzcv-btn--primary"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onSave()
            }}
          >
            {saving ? 'Guardando…' : 'Guardar convocatoria'}
          </button>
        </div>
      )}
    </>
  )
}
