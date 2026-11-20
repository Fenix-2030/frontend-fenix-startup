import { track } from '../analytics/events'
import { useNavigate } from 'react-router-dom'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useToast } from '../context/toast-context'
import { createVenue } from '../services/venues'
import type { VenueCreatePayload } from '../services/venues'
import { parseLatLng } from '../utils/venueValidation'
import { VenueForm } from './VenueForm'
import type { VenueFormValues } from './VenueForm'
import { forgetSelectorList } from '../features/canchas/selectorMemory'

export function NewVenue() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()

  async function handleSubmit(values: VenueFormValues): Promise<void> {
    if (accessToken === null) {
      return
    }
    const payload: VenueCreatePayload = {
      name: values.name.trim(),
      sports: values.sports,
      city: values.city.trim(),
      address: values.address.trim(),
      comunaId: values.comunaId,
      ...parseLatLng(values.lat, values.lng),
      photos: values.photos,
    }
    try {
      const venue = await createVenue(payload, accessToken)
      forgetSelectorList()
      track({ name: 'create_venue', params: { sports: payload.sports.join(',') } })
      showToast('Cancha registrada')
      navigate(venueDetailPath(venue.id))
    } catch (error) {
      // 401: se limpia la sesión y RequireAuth redirige al login (AC-F3).
      if (logoutOn401(error)) {
        return
      }
      // 400 con errors[] u otros: los mapea VenueForm a campos/banner.
      throw error
    }
  }

  return <VenueForm mode="create" back={{ to: ROUTES.venues, label: 'Canchas' }} onSubmit={handleSubmit} />
}
