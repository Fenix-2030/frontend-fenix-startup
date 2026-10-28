import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { Spinner } from '../components/Spinner'
import { SportChips } from '../components/SportChips'
import { VenueImage } from '../components/VenueImage'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS, buttonClass, chipClass } from '../components/ui/styles'
import { ROUTES, venueEditPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useToast } from '../context/toast-context'
import { ApiError } from '../services/api'
import { archiveVenue, getVenue } from '../services/venues'
import { decodeJwtSubject } from '../utils/jwt'
import type { VenueDetail as VenueDetailType } from '../services/venues'
import { errorMessage } from '../utils/errors'

/**
 * Wrapper con `key={venueId}`: al navegar de una cancha a otra con el componente montado
 * se remonta la vista (vuelve a "cargando", sin restos de la cancha anterior ni de su
 * modal/errores); las respuestas tardías de la anterior las descarta el AbortController.
 */
export function VenueDetail() {
  const { venueId } = useParams()
  return <VenueDetailView key={venueId} venueId={venueId} />
}

function VenueDetailView({ venueId }: { venueId: string | undefined }) {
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
        setLoadError(errorMessage(error, 'No pudimos cargar la cancha.'))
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
      // Como en equipos: se cierra el modal en fallo; el banner de error queda visible.
      setArchiveOpen(false)
      setArchiveError(errorMessage(error, 'No pudimos archivar la cancha.'))
      setArchiving(false)
    }
  }

  const header = (title?: string, extra?: ReactNode) => (
    <CourtHeader width="medium" back={{ to: ROUTES.venues, label: 'Canchas' }} title={title}>
      {extra}
    </CourtHeader>
  )

  if (loading) {
    return (
      <Page width="medium" header={header()}>
        <Spinner label="Cargando cancha" />
      </Page>
    )
  }

  if (notFound || (loadError === null && venue === null)) {
    return (
      <Page width="medium" header={header()}>
        <div className={`flex flex-col items-center gap-5 p-6 text-center ${CARD_CLASS}`}>
          <p role="alert" className="text-t3 titulo">
            No encontramos esta cancha
          </p>
          <Link to={ROUTES.venues} className={buttonClass('primary')}>
            Volver a canchas
          </Link>
        </div>
      </Page>
    )
  }

  if (loadError !== null || venue === null) {
    return (
      <Page width="medium" header={header()}>
        <Banner onRetry={retry}>{loadError}</Banner>
      </Page>
    )
  }

  // Identidad: user del login o, tras boot por refresh (user null), el sub del JWT.
  const myUserId = user?.id ?? decodeJwtSubject(accessToken ?? '')
  const isOwner = myUserId !== null && myUserId === venue.owner.id
  const hasPhotos = venue.photos.length > 0
  const currentPhoto = hasPhotos ? venue.photos[Math.min(selectedPhoto, venue.photos.length - 1)] : undefined
  const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3'

  return (
    <Page
      width="medium"
      header={header(
        venue.name,
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <SportChips sports={venue.sports} />
          {venue.archived ? <span className={chipClass('tiza')}>Archivada</span> : null}
        </div>,
      )}
    >
      <div className="space-y-4">
        {hasPhotos ? (
          <div className="space-y-2">
            <VenueImage
              src={currentPhoto}
              alt={`Foto de ${venue.name}`}
              className="h-56 w-full rounded-cancha shadow-pintada sm:h-72"
            />
            {venue.photos.length > 1 ? (
              <ul className="flex gap-2 overflow-x-auto p-1">
                {venue.photos.map((photo, index) => {
                  const selected = index === Math.min(selectedPhoto, venue.photos.length - 1)
                  return (
                    <li key={photo} className="shrink-0">
                      <button
                        type="button"
                        aria-label={`Ver foto ${index + 1}`}
                        aria-pressed={selected}
                        onClick={() => setSelectedPhoto(index)}
                        className={`block overflow-hidden rounded-cancha border-3 ${selected ? 'border-cancha' : 'border-transparent'}`}
                      >
                        <VenueImage src={photo} alt="" className="h-16 w-24" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </div>
        ) : (
          <VenueImage src={undefined} alt={`Sin foto de ${venue.name}`} className="h-40 w-full rounded-cancha sm:h-48" />
        )}

        <div className={`px-4 py-1 sm:px-6 ${CARD_CLASS}`}>
          <dl className="divide-y-2 divide-losa text-base">
            {venue.comuna ? (
              <div className={rowClass}>
                <dt className="text-tiza">Comuna</dt>
                <dd className="min-w-0 text-right font-bold break-words">{venue.comuna.nombre}</dd>
              </div>
            ) : null}
            <div className={rowClass}>
              <dt className="text-tiza">Ciudad</dt>
              <dd className="min-w-0 text-right font-bold break-words">{venue.city}</dd>
            </div>
            <div className={rowClass}>
              <dt className="text-tiza">Dirección</dt>
              <dd className="min-w-0 text-right font-bold break-words">{venue.address}</dd>
            </div>
            {venue.lat !== null && venue.lng !== null ? (
              <div className={rowClass}>
                <dt className="text-tiza">Coordenadas</dt>
                <dd className="min-w-0 text-right font-bold break-words">
                  {venue.lat}, {venue.lng}
                </dd>
              </div>
            ) : null}
          </dl>
          <p className="border-t-2 border-losa py-3 text-sm text-tiza">Publicada por {venue.owner.nombre}</p>
        </div>

        {isOwner ? (
          <div className="space-y-3">
            {!venue.archived ? (
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Link to={venueEditPath(venue.id)} className={buttonClass('secondary')}>
                  Editar
                </Link>
                <Button
                  variant="danger"
                  onClick={() => {
                    setArchiveOpen(true)
                    setArchiveError(null)
                  }}
                  disabled={archiving}
                >
                  Archivar
                </Button>
              </div>
            ) : null}

            {archiveError ? <Banner>{archiveError}</Banner> : null}
          </div>
        ) : null}
      </div>
      {archiveOpen ? (
        <ConfirmModal
          title="Archivar cancha"
          message="La cancha se archivará y no aparecerá en los listados."
          confirmLabel="Archivar"
          danger
          busy={archiving}
          onConfirm={() => void handleArchive()}
          onCancel={() => setArchiveOpen(false)}
        />
      ) : null}
    </Page>
  )
}
