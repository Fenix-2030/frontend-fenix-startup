import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import type { SportToken } from '../constants/sports'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { listVenues } from '../services/venues'
import type { VenueSummary } from '../services/venues'
import { noVenuesText } from '../features/desafios/lanzar'
import { errorMessage } from '../utils/errors'

/** 10 por página: la lista va debajo del horario y no debe esconder el botón Siguiente. */
export const MATCH_VENUES_PAGE_SIZE = 10
const VENUES_LOAD_ERROR = 'No pudimos cargar las canchas.'

export interface MatchVenuePickerProps {
  accessToken: string
  teamId: string
  sport: SportToken
  sportLabel: string
  /** Cancha elegida: se muestra (y queda marcada) aunque la página cargada no la incluya. */
  selected: VenueSummary | null
  onSelect: (venue: VenueSummary) => void
  error?: string
  disabled?: boolean
  /** SCRUM-236: costo de la cancha para este partido (total y cuota); `null` si no tiene precio. */
  costOf?: (venue: VenueSummary) => ReactNode
  /** SCRUM-240: la primera carga terminó (con canchas o con error). */
  onSettled?: () => void
}

interface VenuesResult {
  key: string
  venues: VenueSummary[]
  total: number
  nextOffset: number
  error: string | null
}

/** Un BE sin SCRUM-47 con validación estricta rechaza `forTeamId` con 400 en ese campo. */
function isForTeamIdRejected(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 400 && error.errors.some((item) => item.field === 'forTeamId')
  )
}

/**
 * Selección de cancha para el partido (SCRUM-32, re-vestida en Pizarra por SCRUM-80): `listVenues({forTeamId, sport})`
 * (SCRUM-47 ordena primero las canchas en las comunas del equipo y marca
 * `inTeamComunas`). Tolera un BE sin SCRUM-47: sin `inTeamComunas` no hay badge
 * y, si `forTeamId` es rechazado, se reintenta sin él.
 */
export function MatchVenuePicker({
  accessToken,
  teamId,
  sport,
  sportLabel,
  selected,
  onSelect,
  error,
  disabled = false,
  costOf,
  onSettled,
}: MatchVenuePickerProps) {
  const logoutOn401 = useLogoutOn401()
  const [retryKey, setRetryKey] = useState(0)
  const [withTeam, setWithTeam] = useState(true)
  const [result, setResult] = useState<VenuesResult | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreRef = useRef<AbortController | null>(null)
  const errorId = useId()
  const key = `${teamId}|${sport}|${withTeam}|${retryKey}`

  useEffect(() => {
    const controller = new AbortController()
    listVenues(
      { forTeamId: withTeam ? teamId : undefined, sport, limit: MATCH_VENUES_PAGE_SIZE, offset: 0 },
      accessToken,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({
            key,
            venues: data.venues,
            total: data.total,
            nextOffset: data.offset + data.venues.length,
            error: null,
          })
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || logoutOn401(err)) {
          return
        }
        if (withTeam && isForTeamIdRejected(err)) {
          setWithTeam(false)
          return
        }
        setResult({ key, venues: [], total: 0, nextOffset: 0, error: errorMessage(err, VENUES_LOAD_ERROR) })
      })
    return () => {
      controller.abort()
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, teamId, sport, withTeam, key, logoutOn401])

  const current = result !== null && result.key === key ? result : null
  // SCRUM-240: la página única espera a que la lista esté resuelta (con datos o con error) para
  // pintar lo que va debajo, así nada se corre al llegar la respuesta.
  const settled = current !== null
  useEffect(() => {
    if (settled) onSettled?.()
  }, [settled, onSettled])

  async function loadMore(): Promise<void> {
    if (current === null || loadingMore) {
      return
    }
    const controller = new AbortController()
    loadMoreRef.current = controller
    setLoadingMore(true)
    const pageKey = current.key
    try {
      const data = await listVenues(
        {
          forTeamId: withTeam ? teamId : undefined,
          sport,
          limit: MATCH_VENUES_PAGE_SIZE,
          offset: current.nextOffset,
        },
        accessToken,
        controller.signal,
      )
      if (controller.signal.aborted) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === pageKey
          ? {
              ...prev,
              venues: [...prev.venues, ...data.venues],
              total: data.total,
              nextOffset: data.offset + data.venues.length,
            }
          : prev,
      )
    } catch (err) {
      if (controller.signal.aborted || logoutOn401(err)) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === pageKey ? { ...prev, error: errorMessage(err, VENUES_LOAD_ERROR) } : prev,
      )
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  const hasMore = current !== null && current.nextOffset < current.total
  const results = current === null ? [] : current.venues
  const selectedId = selected?.id ?? null
  // P. ej. al volver con "Atrás" el listado se recarga desde la 1.ª página: el elegido va primero.
  const pinned = selected !== null && !results.some((venue) => venue.id === selected.id) ? selected : null
  const visible = pinned ? [pinned, ...results] : results

  return (
    <div className="pzl-panel">
      {current?.error ? (
        <div role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{current.error}</p>
          <button type="button" onClick={() => setRetryKey((value) => value + 1)} className="pzl-alert__action">
            Reintentar
          </button>
        </div>
      ) : null}

      {current === null ? (
        <p role="status" className="pzc-muted">
          Cargando canchas…
        </p>
      ) : null}

      {current !== null && current.error === null && current.venues.length === 0 ? (
        <div className="pzc-box">
          <p className="pzc-muted">{noVenuesText(sportLabel)}</p>
          {/* En otra pestaña: no se pierde el cartel. */}
          <Link to={ROUTES.venuesNew} target="_blank" rel="noopener noreferrer" className="pzc-secondary">
            Registra una cancha <span className="pzc-sr">(se abre en otra pestaña)</span>
          </Link>
        </div>
      ) : null}

      {visible.length > 0 ? (
        <fieldset className="pzl-field" aria-describedby={error ? errorId : undefined}>
          <legend className="pzc-label">Canchas de {sportLabel}</legend>
          <ul className="pzl-options">
            {visible.map((venue) => {
              const inputId = `venue-option-${venue.id}`
              const detailId = `venue-detail-${venue.id}`
              const costId = `venue-cost-${venue.id}`
              const cost = costOf ? costOf(venue) : null
              return (
                <li key={venue.id} className="pzl-option">
                  <input
                    id={inputId}
                    type="radio"
                    name="venue"
                    value={venue.id}
                    checked={selectedId === venue.id}
                    onChange={() => onSelect(venue)}
                    disabled={disabled}
                    aria-describedby={cost ? `${detailId} ${costId}` : detailId}
                    className="pzc-sr"
                  />
                  <div className="pzl-option__body">
                    <label htmlFor={inputId} className="pzl-option__name">
                      {venue.name}
                    </label>
                    <p id={detailId} className="pzl-option__meta">
                      {venue === pinned ? 'Elegida · ' : null}
                      {venue.inTeamComunas === true ? <span className="pzl-option__shared">En tus comunas · </span> : null}
                      {venue.comuna ? `${venue.comuna.nombre} · ${venue.city}` : venue.city} · {venue.address}
                    </p>
                    {cost ? (
                      <p id={costId} className="pzg-cost">
                        {cost}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className="pzl-error">
          {error}
        </p>
      ) : null}

      {hasMore ? (
        <div className="pzc-more">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className="pzc-secondary"
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
