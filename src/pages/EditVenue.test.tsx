import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getVenue, updateVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'

vi.mock('../services/venues', () => ({
  createVenue: vi.fn(),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  updateVenue: vi.fn(),
  archiveVenue: vi.fn(),
}))

const venueDetail: VenueDetail = {
  id: 'v-1',
  name: 'Cancha Los Robles',
  sports: ['futbol'],
  city: 'Córdoba',
  address: 'Av. Siempre Viva 742',
  photos: ['https://cdn.example.com/f1.jpg'],
  lat: -31.4,
  lng: -64.18,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana' },
}

function renderEdit(): void {
  const router = createMemoryRouter(routes, { initialEntries: ['/venues/v-1/edit'] })
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
          accessToken: 'at-1',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

async function reachConfirm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

describe('EditVenue (AC-F6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('precarga los datos actuales y hace PATCH con SOLO los campos cambiados (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue)
      .mockResolvedValueOnce(venueDetail)
      .mockResolvedValueOnce({ ...venueDetail, name: 'Nuevo Nombre' })
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, name: 'Nuevo Nombre' })
    renderEdit()

    expect(await screen.findByRole('heading', { name: 'Editar cancha' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la cancha')).toHaveValue('Cancha Los Robles')

    await user.clear(screen.getByLabelText('Nombre de la cancha'))
    await user.type(screen.getByLabelText('Nombre de la cancha'), 'Nuevo Nombre')

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledTimes(1)
    expect(updateVenue).toHaveBeenCalledWith('v-1', { name: 'Nuevo Nombre' }, 'at-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo Nombre' })).toBeInTheDocument()
    expect(screen.getByText('Cambios guardados')).toBeInTheDocument()
  })

  it('limpia lat/lng con PATCH {lat:null,lng:null} al vaciarlos', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue)
      .mockResolvedValueOnce(venueDetail)
      .mockResolvedValueOnce({ ...venueDetail, lat: null, lng: null })
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, lat: null, lng: null })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Avanzado (opcional)' }))
    await user.clear(screen.getByLabelText('Latitud'))
    await user.clear(screen.getByLabelText('Longitud'))

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { lat: null, lng: null }, 'at-1')
  })

  it('no llama PATCH si no hubo cambios', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).not.toHaveBeenCalled()
    expect(screen.getByText('No hubo cambios para guardar')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
  })

  it('muestra el message del body ante un 409 de cancha archivada (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockRejectedValue(new ApiError('La cancha está archivada', 409))
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.type(screen.getByLabelText('Nombre de la cancha'), ' II')
    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La cancha está archivada')
    expect(screen.getByRole('heading', { name: 'Editar cancha' })).toBeInTheDocument()
  })

  it('muestra el message del body ante un 403 de permiso (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockRejectedValue(
      new ApiError('Solo el dueño de la cancha puede realizar esta acción', 403),
    )
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.type(screen.getByLabelText('Nombre de la cancha'), ' II')
    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo el dueño de la cancha puede realizar esta acción')
  })

  it('al cargar una cancha archivada muestra el aviso y deshabilita el guardado', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, archived: true })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await reachConfirm(user)

    expect(screen.getByText('La cancha está archivada y no se puede editar.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('muestra "No encontramos esta cancha" ante un 404 al cargar', async () => {
    vi.mocked(getVenue).mockRejectedValue(new ApiError('Cancha no encontrada', 404))
    renderEdit()

    expect(await screen.findByText('No encontramos esta cancha')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a canchas' })).toBeInTheDocument()
  })
})
