import { useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { matchResultPath } from '../../constants/routes'
import { matchSides } from '../../utils/matchTeams'
import { PENDING_RESULT_CTA, PENDING_RESULT_TITLES, moreText, playedLine } from './resultado'
import type { PendingResults } from './resultado'

/** El foco está escribiendo en el composer del muro (teclado móvil abierto). */
function isComposerText(target: EventTarget | null): boolean {
  return target instanceof HTMLTextAreaElement && target.closest('.pzm-composer') !== null
}

interface FaltaResultadoProps {
  /** El partido sin resultado más antiguo (sin los ocultos) o `null`: sin franja. */
  pending: PendingResults | null
  /** "Ahora no": oculta ese partido por la sesión. */
  onDismiss: (matchId: string) => void
  /** Adónde va el foco al ocultarla ("Lanzar desafío"). */
  returnFocusRef: RefObject<HTMLElement | null>
  /** La franja (siempre montada, `hidden` si no está a la vista) para medir su alto. */
  stripRef: RefObject<HTMLElement>
}

/**
 * SPEC SCRUM-192 artboard `Muro-Falta-Resultado`, forma de SCRUM-205 (UX 10795, alternativa A,
 * DECISIÓN 10796) · Franja fija sobre el dock "Lanzar desafío" con el partido más antiguo sin
 * resultado, el texto según el estado del cierre, "Se jugó el …" y el botón al cierre. Con más de
 * uno, "y N más".
 *
 * Es `position: fixed` y no ocupa lugar en el flujo: aparezca cuando aparezca, no mueve nada (CLS 0).
 * No toma el foco, se anuncia una vez por `role="status"` y, si el foco está en el texto del
 * composer, espera a que salga de ahí para no tapar lo que se escribe.
 */
export function FaltaResultado({ pending, onDismiss, returnFocusRef, stripRef }: FaltaResultadoProps) {
  const titleId = useId()
  const [writing, setWriting] = useState(() => isComposerText(document.activeElement))
  const [announcement, setAnnouncement] = useState('')
  const announced = useRef<string | null>(null)

  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => setWriting(isComposerText(event.target))
    const onFocusOut = (event: FocusEvent) => setWriting(isComposerText(event.relatedTarget))
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [])

  const visible = pending !== null && !writing
  const first = pending?.first ?? null
  const { proponente, rival } = matchSides(first?.match.teams ?? [])
  const home = proponente?.name ?? 'Equipo'
  const away = rival?.name ?? 'Equipo'
  const matchId = first?.match.id ?? null
  const title = first ? PENDING_RESULT_TITLES[first.status] : ''

  // Un anuncio por partido: volver a mostrarla tras escribir no repite el aviso.
  useEffect(() => {
    if (!visible || matchId === null || announced.current === matchId) return
    announced.current = matchId
    setAnnouncement(`${title}: ${home} contra ${away}.`)
  }, [visible, matchId, title, home, away])

  const dismiss = (id: string) => {
    onDismiss(id)
    returnFocusRef.current?.focus()
  }

  return (
    <>
      <p role="status" className="pzc-sr pzm-strip-live">
        {announcement}
      </p>
      <section
        ref={stripRef}
        className="pzm-strip"
        hidden={!visible}
        data-status={first?.status}
        aria-labelledby={visible ? titleId : undefined}
      >
        {visible && pending !== null && first !== null ? (
          <div className="pzm-strip__inner" data-testid="falta-resultado">
            <h2 id={titleId} className="pzm-pending__title pzm-strip__title">
              {title}
              {pending.more > 0 ? <span className="pzm-pending__more"> · {moreText(pending.more)}</span> : null}
            </h2>
            <p className="pzm-strip__info">
              <span className="pzm-pending__teams">
                {home} <span className="pzc-sr">contra</span>
                <span aria-hidden="true">vs</span> {away}
              </span>
              <span className="pzm-pending__when">{playedLine(first.match.startAt)}</span>
            </p>
            <Link
              to={matchResultPath(first.match.id)}
              className="pzc-secondary pzm-strip__cta"
              aria-label={`${PENDING_RESULT_CTA[first.status]}: ${home} contra ${away}`}
            >
              {PENDING_RESULT_CTA[first.status]}
            </Link>
            <button type="button" className="pzm-strip__close" aria-label="Ahora no" onClick={() => dismiss(first.match.id)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        ) : null}
      </section>
    </>
  )
}
