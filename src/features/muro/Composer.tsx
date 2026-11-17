import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import type { Comuna } from '../../services/comunas'
import type { MatchSummary } from '../../services/matches'
import { OFFENSIVE_CONTENT_MESSAGE, POST_BODY_MAX, createPost, isOffensiveContent } from '../../services/posts'
import type { CreatePostPayload, PostPlayedMatch, PostView } from '../../services/posts'
import type { TeamSummary } from '../../services/teams'
import { errorMessage } from '../../utils/errors'
import { COUNTER_FROM, attachLabel, personInitials } from './muroText'
import { ResultadoAdjunto } from './ResultadoAdjunto'
import { publishResultFailure } from './resultado'

export const PUBLISH_ERROR = 'No pudimos publicar. Intenta de nuevo.'
export const NO_AUDIENCE_TEXT = 'Para publicar, elige tus comunas o únete a un equipo'

export interface ComposerProps {
  accessToken: string
  authorName: string
  /** null mientras cargan las comunas/equipos. */
  comunas: readonly Comuna[] | null
  teams: readonly TeamSummary[] | null
  /** Partidos que se pueden adjuntar (confirmados o propuestos futuros). */
  attachable: readonly MatchSummary[]
  /** true si falló la carga de comunas o equipos. */
  contextError: boolean
  onRetryContext: () => void
  onPublished: (post: PostView) => void
  /**
   * SCRUM-199 · Resultado que llega desde "Publicar en el muro" del cartel: se adjunta (vista
   * previa), el texto pasa a ser opcional y el destino por defecto es el equipo propio.
   */
  result?: AttachedResult | null
  /** Quita el resultado adjunto (vuelve al composer normal). */
  onRemoveResult?: () => void
}

export interface AttachedResult {
  match: PostPlayedMatch
  /** Equipo del usuario en ese partido: destino por defecto ("Equipo: …"). */
  teamId: string | null
}

/** `comuna:<id>` / `team:<id>`: valor del select "Para". */
function audienceFromValue(value: string): CreatePostPayload['audience'] | null {
  const [type, ...rest] = value.split(':')
  const id = rest.join(':')
  if ((type === 'comuna' || type === 'team') && id) return { type, id }
  return null
}

/**
 * SPEC SCRUM-169 §2 · Composer del muro. Publicar exige texto (1..500 tras trim) y destino.
 * 422 `OFFENSIVE_CONTENT`: mensaje inline con role="alert", el borrador se conserva y el foco
 * vuelve al textarea. Éxito: limpia el borrador y avisa al feed.
 */
export function Composer({
  accessToken,
  authorName,
  comunas,
  teams,
  attachable,
  contextError,
  onRetryContext,
  onPublished,
  result = null,
  onRemoveResult,
}: ComposerProps) {
  const ids = {
    body: useId(),
    counter: useId(),
    error: useId(),
    audience: useId(),
    match: useId(),
    result: useId(),
  }
  const logoutOn401 = useLogoutOn401()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [body, setBody] = useState('')
  const [audienceValue, setAudienceValue] = useState('')
  const [matchId, setMatchId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loading = comunas === null || teams === null
  const options = [
    ...(comunas ?? []).map((comuna) => ({ value: `comuna:${comuna.id}`, label: `Comuna: ${comuna.nombre}` })),
    ...(teams ?? []).map((team) => ({ value: `team:${team.id}`, label: `Equipo: ${team.name}` })),
  ]
  // Por defecto, el primer destino (o el equipo del resultado adjunto); si el elegido ya no existe, también.
  const resultTeam = result?.teamId ? `team:${result.teamId}` : ''
  const fallback = options.some((option) => option.value === resultTeam) ? resultTeam : (options[0]?.value ?? '')
  const selected = options.some((option) => option.value === audienceValue) ? audienceValue : fallback
  const attachedId = result !== null ? result.match.id : attachable.some((match) => match.id === matchId) ? matchId : ''

  const length = body.trim().length
  const overLimit = length > POST_BODY_MAX
  const audience = audienceFromValue(selected)
  // SCRUM-199: con resultado adjunto el texto es opcional.
  const canPublish = (length > 0 || result !== null) && !overLimit && audience !== null && !submitting
  const showCounter = length >= COUNTER_FROM

  // Al llegar un resultado, el foco va al texto (opcional) y el composer queda a la vista.
  const resultId = result?.match.id ?? null
  useEffect(() => {
    if (resultId !== null) {
      textareaRef.current?.focus()
      textareaRef.current?.scrollIntoView?.({ block: 'center' })
    }
  }, [resultId])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canPublish || audience === null) return
    setSubmitting(true)
    setError(null)
    const payload: CreatePostPayload = { audience }
    // Sin texto (solo posible con resultado adjunto) la clave se omite.
    if (length > 0) payload.body = body.trim()
    if (attachedId) payload.matchId = attachedId
    try {
      const post = await createPost(accessToken, payload)
      setBody('')
      setMatchId('')
      onPublished(post)
    } catch (caught) {
      if (logoutOn401(caught)) return
      const matchFailure = attachedId ? publishResultFailure(caught) : null
      setError(
        matchFailure ??
          (isOffensiveContent(caught) ? errorMessage(caught, OFFENSIVE_CONTENT_MESSAGE) : errorMessage(caught, PUBLISH_ERROR)),
      )
      textareaRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  // S1: si falló la carga de destinos no se dice "elige tus comunas": se ofrece reintentar.
  if (!loading && options.length === 0 && !contextError) {
    return (
      <section className="pzm-card pzm-composer pzm-composer--empty" aria-label="Publicar en el muro">
        <p className="pzm-composer__hint">{NO_AUDIENCE_TEXT}</p>
        <p className="pzm-composer__links">
          <Link to={ROUTES.profile} className="pzm-link">
            Elegir mis comunas
          </Link>
          <Link to={ROUTES.teams} className="pzm-link">
            Ver mis equipos
          </Link>
        </p>
      </section>
    )
  }

  const describedBy = [showCounter ? ids.counter : null, error ? ids.error : null].filter(Boolean).join(' ')

  return (
    <form className="pzm-card pzm-composer" aria-label="Publicar en el muro" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="pzm-composer__top">
        <span className="pzm-avatar" data-mine="true" aria-hidden="true">
          {personInitials(authorName)}
        </span>
        <div className="pzm-composer__field">
          <label htmlFor={ids.body} className="pzc-sr">
            Escribe una publicación
          </label>
          <textarea
            ref={textareaRef}
            id={ids.body}
            className="pzm-textarea"
            rows={3}
            placeholder={result !== null ? 'Cuéntale algo al muro (opcional)' : '¿Qué pasó en la cancha?'}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            aria-invalid={error !== null || overLimit || undefined}
            aria-describedby={describedBy || undefined}
          />
          {showCounter ? (
            <p id={ids.counter} className="pzm-counter" data-over={overLimit || undefined}>
              {length}/{POST_BODY_MAX}
            </p>
          ) : null}
          {error ? (
            <p id={ids.error} role="alert" className="pzm-error">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      {result !== null ? (
        <section className="pzm-composer__result" aria-labelledby={ids.result}>
          <div className="pzm-composer__result-head">
            <h2 id={ids.result} className="pzm-composer__result-title">
              Resultado adjunto
            </h2>
            {onRemoveResult ? (
              <button type="button" className="pzm-link pzm-link--button" onClick={onRemoveResult}>
                Quitar
              </button>
            ) : null}
          </div>
          <ResultadoAdjunto match={result.match} headToHeadToken={accessToken} />
        </section>
      ) : null}

      {contextError ? (
        <p className="pzm-composer__warn">
          No pudimos cargar todos tus destinos.{' '}
          <button type="button" className="pzm-link pzm-link--button" onClick={onRetryContext}>
            Reintentar
          </button>
        </p>
      ) : null}

      <div className="pzm-composer__row">
        <div className="pzm-select">
          <label htmlFor={ids.audience} className="pzm-select__label">
            Para
          </label>
          <select
            id={ids.audience}
            className="pzm-select__control"
            value={selected}
            onChange={(event) => setAudienceValue(event.target.value)}
            disabled={loading}
          >
            {loading ? <option value="">Cargando…</option> : null}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {attachable.length > 0 && result === null ? (
          <div className="pzm-select">
            <label htmlFor={ids.match} className="pzm-select__label">
              Adjuntar partido
            </label>
            <select
              id={ids.match}
              className="pzm-select__control"
              value={attachedId}
              onChange={(event) => setMatchId(event.target.value)}
            >
              <option value="">Sin partido</option>
              {attachable.map((match) => (
                <option key={match.id} value={match.id}>
                  {attachLabel(match)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button type="submit" className="pzm-publish" disabled={!canPublish}>
          {submitting ? 'Publicando…' : 'Publicar'}
        </button>
      </div>
    </form>
  )
}
