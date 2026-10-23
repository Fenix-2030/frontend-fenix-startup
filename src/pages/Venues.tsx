import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { SportChips } from '../components/SportChips'
import { VenueImage } from '../components/VenueImage'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { Label, Select } from '../components/ui/Field'
import { CARD_CLASS, INPUT_CLASS, buttonClass } from '../components/ui/styles'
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
    <Page
      header={
        <CourtHeader
          back={{ to: ROUTES.home, label: 'Inicio' }}
          title="Canchas"
          subtitle="Encuentra dónde jugar o publica la cancha que administras."
        />
      }
    >
      <div className="mb-4 flex justify-end">
        <Link to={ROUTES.venuesNew} className={buttonClass('primary')}>
          Registrar cancha
        </Link>
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className={`mb-5 grid grid-cols-1 gap-3 p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end ${CARD_CLASS}`}
      >
        <div className="space-y-1.5">
          <Label htmlFor="city-filter">Ciudad</Label>
          <input
            id="city-filter"
            type="text"
            value={draftCity}
            onChange={(event) => setDraftCity(event.target.value)}
            className={INPUT_CLASS}
            placeholder="Ej.: Santiago"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sport-filter">Deporte</Label>
          <Select
            id="sport-filter"
            value={draftSport}
            onChange={(event) => setDraftSport(event.target.value as '' | SportToken)}
          >
            <option value="">Todos los deportes</option>
            {SPORT_TOKENS.map((sport) => (
              <option key={sport} value={sport}>
                {SPORT_LABELS[sport]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:contents">
          <Button type="submit">Buscar</Button>
          <Button
            variant="quiet"
            onClick={clearFilters}
            disabled={!hasFilters && draftCity === '' && draftSport === ''}
          >
            Limpiar filtros
          </Button>
        </div>
      </form>

      {loadError ? (
        <Banner className="mb-4" onRetry={reload}>
          {loadError}
        </Banner>
      ) : null}

      {loading ? <Spinner label="Cargando canchas" /> : null}

      {!loading && loadError === null && venues.length === 0 ? (
        <EmptyState title="No hay canchas que coincidan">
          <Link to={ROUTES.venuesNew} className={buttonClass('primary')}>
            Registrar cancha
          </Link>
          {hasFilters ? (
            <Button variant="quiet" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {!loading && venues.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {venues.map((venue) => (
            <li key={venue.id}>
              <Link
                to={venueDetailPath(venue.id)}
                className={`block h-full overflow-hidden hover:shadow-[0_2px_0_var(--color-tiza)] ${CARD_CLASS}`}
              >
                <VenueImage src={venue.photos[0]} alt={`Foto de ${venue.name}`} className="h-40 w-full" />
                <div className="space-y-2 p-4">
                  <h2 className="text-t3 titulo">{venue.name}</h2>
                  <p className="text-sm text-tiza">
                    {venue.comuna ? `${venue.comuna.nombre} · ${venue.city}` : venue.city}
                  </p>
                  <SportChips sports={venue.sports} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {!loading && venues.length > 0 && hasMore ? (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" onClick={() => void handleLoadMore()} disabled={loadingMore}>
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </Button>
        </div>
      ) : null}
    </Page>
  )
}
