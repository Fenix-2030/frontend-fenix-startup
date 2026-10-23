import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { SportChips } from '../components/SportChips'
import { VenueImage } from '../components/VenueImage'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { SPORT_LABELS, SPORT_TOKENS } from '../constants/sports'
import type { SportToken } from '../constants/sports'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listVenues } from '../services/venues'
import type { VenueSummary } from '../services/venues'
import { errorMessage } from '../utils/errors'

const PAGE_SIZE = 20

export function Venues() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [venues, setVenues] = useState<VenueSummary[]>([])
  const [total, setTotal] = useState(0)
  const [nextOffset, setNextOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)
  const [draftCity, setDraftCity] = useState('')
  const [draftSport, setDraftSport] = useState<'' | SportToken>('')
  const [appliedCity, setAppliedCity] = useState('')
  const [appliedSport, setAppliedSport] = useState<'' | SportToken>('')
  // Request de "Cargar más" en vuelo: se aborta al recargar/cambiar filtros para que una
  // respuesta tardía (otra página u otro filtro) no se mezcle con el listado actual.
  const loadMoreRef = useRef<AbortController | null>(null)

  useEffect(() => {
    loadMoreRef.current?.abort()
    loadMoreRef.current = null
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    listVenues(
      {
        city: appliedCity || undefined,
        sport: appliedSport || undefined,
        limit: PAGE_SIZE,
        offset: 0,
      },
      accessToken,
      controller.signal,
    )
      .then((data) => {
        setVenues(data.venues)
        setTotal(data.total)
        setNextOffset(data.offset + data.venues.length)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (logoutOn401(error)) {
          return
        }
        setLoadError(errorMessage(error, 'No pudimos cargar las canchas.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => {
      controller.abort()
      // También se corta un "Cargar más" en vuelo (al desmontar o al re-ejecutarse el efecto,
      // p. ej. por un refresh del token) y se libera el botón para que no quede deshabilitado.
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, appliedCity, appliedSport, retryKey, logoutOn401])

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    setAppliedCity(draftCity.trim())
    setAppliedSport(draftSport)
    reload()
  }

  function clearFilters(): void {
    setDraftCity('')
    setDraftSport('')
    setAppliedCity('')
    setAppliedSport('')
    reload()
  }

  function reload(): void {
    setLoadingMore(false)
    setLoading(true)
    setLoadError(null)
    setRetryKey((key) => key + 1)
  }

  async function handleLoadMore(): Promise<void> {
    if (accessToken === null || loadingMore) {
      return
    }
    const controller = new AbortController()
    loadMoreRef.current = controller
    setLoadingMore(true)
    try {
      const data = await listVenues(
        {
          city: appliedCity || undefined,
          sport: appliedSport || undefined,
          limit: PAGE_SIZE,
          offset: nextOffset,
        },
        accessToken,
        controller.signal,
      )
      if (controller.signal.aborted) {
        return
      }
      setVenues((current) => [...current, ...data.venues])
      setTotal(data.total)
      setNextOffset(data.offset + data.venues.length)
    } catch (error) {
      if (controller.signal.aborted || logoutOn401(error)) {
        return
      }
      setLoadError(errorMessage(error, 'No pudimos cargar las canchas.'))
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  const hasFilters = appliedCity !== '' || appliedSport !== ''
  const hasMore = nextOffset < total

  return (
    <main className="mx-auto min-h-screen max-w-5xl bg-gray-50 px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Canchas</h1>
        <Link
          to={ROUTES.venuesNew}
          className="h-11 rounded-md bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
        >
          Registrar cancha
        </Link>
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className="mb-4 grid grid-cols-1 gap-2 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end"
      >
        <div>
          <label htmlFor="city-filter" className="block text-sm font-medium text-gray-700">
            Ciudad
          </label>
          <input
            id="city-filter"
            type="text"
            value={draftCity}
            onChange={(event) => setDraftCity(event.target.value)}
            className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600"
            placeholder="Ej.: Córdoba"
          />
        </div>
        <div>
          <label htmlFor="sport-filter" className="block text-sm font-medium text-gray-700">
            Deporte
          </label>
          <select
            id="sport-filter"
            value={draftSport}
            onChange={(event) => setDraftSport(event.target.value as '' | SportToken)}
            className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600"
          >
            <option value="">Todos los deportes</option>
            {SPORT_TOKENS.map((sport) => (
              <option key={sport} value={sport}>
                {SPORT_LABELS[sport]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
        >
          Buscar
        </button>
        <button
          type="button"
          onClick={clearFilters}
          disabled={!hasFilters && draftCity === '' && draftSport === ''}
          className="h-11 rounded-md border border-gray-300 bg-white px-4 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          Limpiar filtros
        </button>
      </form>

      {loadError ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          {loadError}
          <button
            type="button"
            onClick={reload}
            className="h-11 rounded-md border border-red-300 bg-white px-3 font-medium text-red-600 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {loading ? (
        <Spinner label="Cargando canchas" />
      ) : null}

      {!loading && loadError === null && venues.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
          <p className="text-base text-gray-700">No hay canchas que coincidan</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Link
              to={ROUTES.venuesNew}
              className="h-11 rounded-md bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              Registrar cancha
            </Link>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="h-11 rounded-md border border-gray-300 bg-white px-4 font-medium text-gray-700 hover:bg-gray-50"
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!loading && venues.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {venues.map((venue) => (
            <li key={venue.id}>
              <Link
                to={venueDetailPath(venue.id)}
                className="block h-full rounded-lg border border-gray-200 bg-white shadow-sm transition hover:shadow-md"
              >
                <VenueImage
                  src={venue.photos[0]}
                  alt={`Foto de ${venue.name}`}
                  className="h-40 w-full rounded-t-lg"
                />
                <div className="space-y-2 p-4">
                  <h2 className="text-lg font-semibold text-gray-900">{venue.name}</h2>
                  <SportChips sports={venue.sports} />
                  <p className="text-sm text-gray-500">
                    {venue.comuna ? `${venue.comuna.nombre} · ${venue.city}` : venue.city}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {!loading && venues.length > 0 && hasMore ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void handleLoadMore()}
            disabled={loadingMore}
            className="h-11 rounded-md border border-gray-300 bg-white px-6 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </main>
  )
}
