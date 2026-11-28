import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS, buttonClass } from '../components/ui/styles'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useToast } from '../context/toast-context'
import { ApiError } from '../services/api'
import { getVenue, updateVenue } from '../services/venues'
import type { VenueDetail, VenueUpdatePayload } from '../services/venues'
import { decodeJwtSubject } from '../utils/jwt'
import { parseLatLng } from '../utils/venueValidation'
import { VenueForm } from './VenueForm'
import type { VenueFormValues } from './VenueForm'
import { errorMessage } from '../utils/errors'
import { forgetSelectorList } from '../features/canchas/selectorMemory'

function sameSports(a: VenueDetail['sports'], b: VenueFormValues['sports']): boolean {
  return a.length === b.length && a.every((sport, index) => sport === b[index])
}

function samePhotos(a: VenueDetail['photos'], b: VenueFormValues['photos']): boolean {
  return a.length === b.length && a.every((photo, index) => photo === b[index])
}

export function EditVenue() {
  const { venueId } = useParams()
  const { user, accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [venue, setVenue] = useState<VenueDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (venueId === undefined || accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    getVenue(venueId, accessToken, controller.signal)
      .then(setVenue)
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (logoutOn401(error)) {
          return
        }
        if (error instanceof ApiError && error.status === 404) {
          setLoadError('No encontramos esta cancha')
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
  }, [venueId, accessToken, logoutOn401])

  if (loading) {
    return (
      <Page width="form" header={<CourtHeader width="form" back={{ to: ROUTES.venues, label: 'Canchas' }} />}>
        <LoadingSkeleton label="Cargando cancha" layout="form" />
      </Page>
    )
  }

  if (loadError !== null || venue === null) {
    return (
      <Page width="form" header={<CourtHeader width="form" back={{ to: ROUTES.venues, label: 'Canchas' }} />}>
        <div className={`flex flex-col items-center gap-5 p-6 text-center ${CARD_CLASS}`}>
          <p role="alert" className="text-t3 titulo">
            {loadError ?? 'No encontramos esta cancha'}
          </p>
          <Link to={ROUTES.venues} className={buttonClass('primary')}>
            Volver a canchas
          </Link>
        </div>
      </Page>
    )
  }

  // Identidad: user del login o, tras boot por refresh (user null), el sub del JWT.
  const myUserId = user?.id ?? decodeJwtSubject(accessToken ?? '')
  if (myUserId === null || myUserId !== venue.owner.id) {
    return (
      <Page width="form" header={<CourtHeader width="form" back={{ to: ROUTES.venues, label: 'Canchas' }} />}>
        <div className={`flex flex-col items-center gap-5 p-6 text-center ${CARD_CLASS}`}>
          <p role="alert" className="text-t3 titulo">
            Solo el dueño de la cancha puede editarla
          </p>
          <Link to={venueDetailPath(venue.id)} className={buttonClass('primary')}>
            Volver al detalle
          </Link>
        </div>
      </Page>
    )
  }

  async function handleSubmit(values: VenueFormValues): Promise<void> {
    if (accessToken === null || venue === null) {
      return
    }
    const current = venue
    // PATCH parcial: solo campos cambiados (lat/lng aceptan null para limpiar).
    const payload: VenueUpdatePayload = {}
    const name = values.name.trim()
    if (name !== current.name) {
      payload.name = name
    }
    if (!sameSports(current.sports, values.sports)) {
      payload.sports = values.sports
    }
    const city = values.city.trim()
    if (city !== current.city) {
      payload.city = city
    }
    const address = values.address.trim()
    if (address !== current.address) {
      payload.address = address
    }
    // SCRUM-47: comunaId solo si cambió (el BE previo a SCRUM-47 lo ignora).
    if (values.comunaId !== '' && values.comunaId !== (current.comuna?.id ?? '')) {
      payload.comunaId = values.comunaId
    }
    const latLng = parseLatLng(values.lat, values.lng)
    // Si cambia lat o lng se mandan SIEMPRE los dos (el BE valida el par junto).
    if ((latLng.lat ?? null) !== current.lat || (latLng.lng ?? null) !== current.lng) {
      payload.lat = latLng.lat ?? null
      payload.lng = latLng.lng ?? null
    }
    if (!samePhotos(current.photos, values.photos)) {
      payload.photos = values.photos
    }

    if (Object.keys(payload).length === 0) {
      showToast('No hubo cambios para guardar')
      navigate(venueDetailPath(current.id))
      return
    }

    try {
      const updated = await updateVenue(current.id, payload, accessToken)
      forgetSelectorList() // El selector vuelve a pedir el listado con los datos nuevos.
      showToast('Cambios guardados')
      navigate(venueDetailPath(updated.id))
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      // 400/403/409: banner con el message del body (409 → "La cancha está archivada").
      throw error
    }
  }

  return (
    <VenueForm
      mode="edit"
      back={{ to: venueDetailPath(venue.id), label: venue.name }}
      blockedNotice={venue.archived ? 'La cancha está archivada y no se puede editar.' : null}
      initialValues={{
        name: venue.name,
        sports: venue.sports,
        address: venue.address,
        city: venue.city,
        comunaId: venue.comuna?.id ?? '',
        lat: venue.lat?.toString() ?? '',
        lng: venue.lng?.toString() ?? '',
        photos: venue.photos,
      }}
      initialComuna={venue.comuna ?? null}
      onSubmit={handleSubmit}
    />
  )
}
