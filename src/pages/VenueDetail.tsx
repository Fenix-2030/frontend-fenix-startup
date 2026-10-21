import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { SportChips } from '../components/SportChips'
import { VenueImage } from '../components/VenueImage'
import { ROUTES, venueEditPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useToast } from '../context/toast-context'
import { ApiError } from '../services/api'
import { archiveVenue, getVenue } from '../services/venues'
import { decodeJwtSubject } from '../utils/jwt'
import type { VenueDetail as VenueDetailType } from '../services/venues'

export function VenueDetail() {
  const { venueId } = useParams()
  const { user, accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [venue, setVenue] = useState<VenueDetailType | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const [selectedPhoto, setSelectedPhoto] = useState(0)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)

  useEffect(() => {
    if (venueId === undefined || accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    getVenue(venueId, accessToken, controller.signal)
      .then((data) => {
        setVenue(data)
        setSelectedPhoto(0)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (logoutOn401(error)) {
          return
        }
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true)
          return
        }
        setLoadError(error instanceof ApiError ? error.message : 'No pudimos cargar la cancha.')
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [venueId, accessToken, retryKey, logoutOn401])

  function retry(): void {
    setLoading(true)
    setLoadError(null)
    setNotFound(false)
    setRetryKey((key) => key + 1)
  }

  async function handleArchive(): Promise<void> {
    if (accessToken === null || venue === null || archiving) {
      return
    }
    setArchiving(true)
    setArchiveError(null)
    try {
      await archiveVenue(venue.id, accessToken)
      showToast('Cancha archivada')
      navigate(ROUTES.venues)
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      setArchiveError(error instanceof ApiError ? error.message : 'No pudimos archivar la cancha.')
      setArchiving(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
        <Spinner label="Cargando cancha" />
      </main>
    )
  }

  if (notFound || (loadError === null && venue === null)) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-4">
        <p role="alert" className="text-center text-base text-gray-700">
          No encontramos esta cancha
        </p>
        <Link
          to={ROUTES.venues}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Volver a canchas
        </Link>
      </main>
    )
  }

  if (loadError !== null || venue === null) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-4">
        <p role="alert" className="text-center text-base text-red-600">
          {loadError}
        </p>
        <button
          type="button"
          onClick={retry}
          className="h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
        >
          Reintentar
        </button>
      </main>
    )
  }

  // Identidad: user del login o, tras boot por refresh (user null), el sub del JWT.
  const myUserId = user?.id ?? decodeJwtSubject(accessToken ?? '')
  const isOwner = myUserId !== null && myUserId === venue.owner.id
  const hasPhotos = venue.photos.length > 0
  const currentPhoto = hasPhotos ? venue.photos[Math.min(selectedPhoto, venue.photos.length - 1)] : undefined

  return (
    <main className="flex min-h-screen justify-center bg-gray-50 p-4">
      <div className="w-full max-w-2xl space-y-4">
        <Link to={ROUTES.venues} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Volver a canchas
        </Link>

        {hasPhotos ? (
          <div className="space-y-2">
            <VenueImage
              src={currentPhoto}
              alt={`Foto de ${venue.name}`}
              className="h-64 w-full rounded-lg border border-gray-200"
            />
            {venue.photos.length > 1 ? (
              <ul className="flex gap-2 overflow-x-auto pb-1">
                {venue.photos.map((photo, index) => (
                  <li key={photo} className="shrink-0">
                    <button
                      type="button"
                      aria-label={`Ver foto ${index + 1}`}
                      aria-pressed={index === Math.min(selectedPhoto, venue.photos.length - 1)}
                      onClick={() => setSelectedPhoto(index)}
                      className="block rounded-md border border-gray-200 focus:outline-2 focus:outline-indigo-600"
                    >
                      <VenueImage
                        src={photo}
                        alt=""
                        className="h-16 w-24 rounded-md"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <VenueImage
            src={undefined}
            alt={`Sin foto de ${venue.name}`}
            className="h-40 w-full rounded-lg border border-gray-200"
          />
        )}

        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">{venue.name}</h1>
            {venue.archived ? (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                Archivada
              </span>
            ) : null}
          </div>
          <div className="mt-2">
            <SportChips sports={venue.sports} />
          </div>
          <dl className="mt-4 space-y-1 text-sm text-gray-700">
            <div>
              <dt className="font-medium text-gray-500">Ciudad</dt>
              <dd>{venue.city}</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-500">Dirección</dt>
              <dd>{venue.address}</dd>
            </div>
            {venue.lat !== null && venue.lng !== null ? (
              <div>
                <dt className="font-medium text-gray-500">Coordenadas</dt>
                <dd>
                  {venue.lat}, {venue.lng}
                </dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-4 text-sm text-gray-500">Publicada por {venue.owner.nombre}</p>

          {isOwner ? (
            <div className="mt-4 space-y-3 border-t border-gray-200 pt-4">
              {!venue.archived ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={venueEditPath(venue.id)}
                    className="rounded-md border border-indigo-600 px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50"
                  >
                    Editar
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveOpen(true)
                      setArchiveError(null)
                    }}
                    disabled={archiving}
                    className="rounded-md border border-red-600 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                  >
                    Archivar
                  </button>
                </div>
              ) : null}

              {archiveOpen ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3">
                  <p role="alert" className="text-sm text-red-800">
                    La cancha se archivará y no aparecerá en los listados.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleArchive()}
                      disabled={archiving}
                      className="h-11 rounded-md bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {archiving ? 'Archivando…' : 'Confirmar archivo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveOpen(false)}
                      disabled={archiving}
                      className="h-11 rounded-md border border-gray-300 bg-white px-4 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                    >
                      Cancelar
                    </button>
                  </div>
                  {archiveError ? (
                    <p role="alert" className="mt-2 text-sm text-red-600">
                      {archiveError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  )
}
