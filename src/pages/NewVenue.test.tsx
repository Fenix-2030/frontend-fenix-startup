import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { createVenue, getVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'

vi.mock('../services/venues', () => ({
  createVenue: vi.fn(),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  updateVenue: vi.fn(),
  archiveVenue: vi.fn(),
}))

const anaUser = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

const venueDetail: VenueDetail = {
  id: 'v-1',
  name: 'Cancha Los Robles',
  sports: ['futbol'],
  city: 'Córdoba',
  address: 'Av. Siempre Viva 742',
  photos: ['https://cdn.example.com/f1.jpg'],
  lat: null,
  lng: null,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana' },
}

function renderPath(path: string): { logout: ReturnType<typeof vi.fn> } {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const logout = vi.fn()
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: anaUser,
          accessToken: 'at-1',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          logout,
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { logout }
}

async function completeForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Nombre de la cancha'), 'Cancha Los Robles')
  await user.click(screen.getByRole('button', { name: 'Fútbol' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.type(screen.getByLabelText('Ciudad'), 'Córdoba')
  await user.type(screen.getByLabelText('Dirección'), 'Av. Siempre Viva 742')
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.type(screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/f1.jpg')
  await user.click(screen.getByRole('button', { name: 'Agregar' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

describe('NewVenue (AC-F1, AC-F3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('completa los 4 pasos, hace POST con el body exacto y navega al detalle con toast (AC-F1)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockResolvedValue(venueDetail)
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(createVenue).toHaveBeenCalledTimes(1)
    expect(createVenue).toHaveBeenCalledWith(
      {
        name: 'Cancha Los Robles',
        sports: ['futbol'],
        city: 'Córdoba',
        address: 'Av. Siempre Viva 742',
        photos: ['https://cdn.example.com/f1.jpg'],
      },
      'at-1',
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByText('Cancha registrada')).toBeInTheDocument()
  })

  it('ante un 400 con errors[] marca los campos y NO navega (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [{ field: 'city', message: 'La ciudad es obligatoria' }]),
    )
    renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(await screen.findByText('La ciudad es obligatoria')).toBeInTheDocument()
    expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Registrar cancha' })).toBeInTheDocument()
  })

  it('ante un 401 limpia la sesión (RequireAuth redirige al login) (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    const { logout } = renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('heading', { level: 1, name: 'Registrar cancha' })).toBeInTheDocument()
  })
})
