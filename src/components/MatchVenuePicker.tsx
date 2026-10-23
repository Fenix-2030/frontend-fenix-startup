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
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          {current.error}
          <button
            type="button"
            onClick={() => setRetryKey((value) => value + 1)}
            className="h-11 rounded-md border border-red-300 bg-white px-3 font-medium text-red-600 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {current === null ? <Spinner label="Cargando canchas" /> : null}

      {current !== null && current.error === null && current.venues.length === 0 ? (
        <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-center text-sm text-gray-700">
          <p>No hay canchas de {sportLabel} registradas</p>
          {/* En otra pestaña: no se pierde el avance de la propuesta. */}
          <Link
            to={ROUTES.venuesNew}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block font-medium text-indigo-600 hover:text-indigo-700"
          >
            Registrar cancha <span className="text-sm font-normal text-gray-500">(se abre en otra pestaña)</span>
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
                  className="relative flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-3 hover:bg-gray-50 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-600"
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
                    className="relative z-10 mt-3 h-5 w-5 shrink-0 accent-indigo-600 focus:outline-none"
                  />
                  <span aria-hidden="true" className="shrink-0">
                    <VenueImage src={venue.photos[0]} alt="" className="h-12 w-12 rounded-md" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* El ::after del label cubre toda la card: clic en cualquier parte elige la cancha. */}
                    <label
                      htmlFor={inputId}
                      className="block cursor-pointer font-semibold break-words text-gray-900 after:absolute after:inset-0 after:content-['']"
                    >
                      {venue.name}
                    </label>
                    <div id={detailId} className="space-y-1">
                      {venue === pinned ? <p className="text-sm font-medium text-indigo-700">Elegida</p> : null}
                      {venue.inTeamComunas === true ? (
                        <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          En tus comunas
                        </span>
                      ) : null}
                      <p className="text-sm break-words text-gray-500">
                        {venue.comuna ? `${venue.comuna.nombre} · ${venue.city}` : venue.city}
                      </p>
                      <p className="text-sm break-words text-gray-500">{venue.address}</p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}

      {current !== null && current.venues.length > 0 && hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className="h-11 rounded-md border border-gray-300 bg-white px-6 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
