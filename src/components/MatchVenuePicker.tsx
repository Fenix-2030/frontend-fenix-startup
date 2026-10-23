import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import type { SportToken } from '../constants/sports'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { listVenues } from '../services/venues'
import type { VenueSummary } from '../services/venues'
import { errorMessage } from '../utils/errors'
import { Spinner } from './Spinner'
import { VenueImage } from './VenueImage'
import { FIELD_ERROR_CLASS, RADIO_CARD_CLASS, RADIO_INPUT_CLASS, buttonClass, chipClass } from './ui/styles'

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
 * Selección de cancha para el partido (SCRUM-32): `listVenues({forTeamId, sport})`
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
    <div className="space-y-3">
      {current?.error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-cancha border-l-4 border-cono bg-superficie px-3 py-2.5 text-sm font-semibold text-cono-texto shadow-pintada"
        >
          {current.error}
          <button type="button" onClick={() => setRetryKey((value) => value + 1)} className={buttonClass('danger', { size: 'sm' })}>
            Reintentar
          </button>
        </div>
      ) : null}

      {current === null ? <Spinner label="Cargando canchas" /> : null}

      {current !== null && current.error === null && current.venues.length === 0 ? (
        <div className="rounded-cancha border-2 border-dashed border-borde bg-superficie p-4 text-center text-base text-asfalto">
          <p>No hay canchas de {sportLabel} registradas</p>
          {/* En otra pestaña: no se pierde el avance de la propuesta. */}
          <Link
            to={ROUTES.venuesNew}
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-2 ${buttonClass('link')}`}
          >
            Registrar cancha <span className="text-sm font-normal text-tiza no-underline">(se abre en otra pestaña)</span>
          </Link>
        </div>
      ) : null}

      {visible.length > 0 ? (
        <fieldset aria-describedby={error ? errorId : undefined}>
          <legend className="sr-only">Cancha</legend>
          <ul className="space-y-2">
            {visible.map((venue) => {
              const inputId = `venue-option-${venue.id}`
              const detailId = `venue-detail-${venue.id}`
              return (
                <li
                  key={venue.id}
                  className={`items-start ${RADIO_CARD_CLASS}`}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name="venue"
                    value={venue.id}
                    checked={selectedId === venue.id}
                    onChange={() => onSelect(venue)}
                    disabled={disabled}
                    aria-describedby={detailId}
                    className={`mt-3 ${RADIO_INPUT_CLASS}`}
                  />
                  <span aria-hidden="true" className="shrink-0">
                    <VenueImage src={venue.photos[0]} alt="" className="h-12 w-12 rounded-cancha" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* El ::after del label cubre toda la card: clic en cualquier parte elige la cancha. */}
                    <label
                      htmlFor={inputId}
                      className="block cursor-pointer text-base font-bold break-words text-asfalto after:absolute after:inset-0 after:content-['']"
                    >
                      {venue.name}
                    </label>
                    <div id={detailId} className="space-y-1">
                      {venue === pinned ? <p className="text-sm font-semibold text-cancha">Elegida</p> : null}
                      {venue.inTeamComunas === true ? (
                        <span className={chipClass('pasto')}>
                          En tus comunas
                        </span>
                      ) : null}
                      <p className="text-sm break-words text-tiza">
                        {venue.comuna ? `${venue.comuna.nombre} · ${venue.city}` : venue.city}
                      </p>
                      <p className="text-sm break-words text-tiza">{venue.address}</p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className={FIELD_ERROR_CLASS}>
          {error}
        </p>
      ) : null}

      {current !== null && current.venues.length > 0 && hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className={buttonClass('secondary')}
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
