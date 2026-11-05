import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { archiveVenue, getVenue, listVenues } from '../services/venues'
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
  sports: ['futbol', 'basquetbol'],
  city: 'Córdoba',
  address: 'Av. Siempre Viva 742',
  photos: ['https://cdn.example.com/f1.jpg', 'https://cdn.example.com/f2.jpg'],
  lat: -31.4,
  lng: -64.18,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', nombre: 'Ana' },
}

function renderDetail(userId: string): {
  logout: ReturnType<typeof vi.fn>
  router: ReturnType<typeof createMemoryRouter>
} {
  const router = createMemoryRouter(routes, { initialEntries: ['/venues/v-1'] })
  const logout = vi.fn()
  const value: AuthContextValue = {
    user: {
      id: userId,
      email: 'ana@example.com',
      nombre: 'Ana',
      createdAt: '2026-10-20T00:00:00.000Z',
    },
    accessToken: 'at-1',
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout,
    updateUser: vi.fn(),
  }
  render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { logout, router }
}

describe('VenueDetail (AC-F5, AC-F7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('el owner ve Editar y Archivar (AC-F5)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/venues/v-1/edit')
    expect(screen.getByRole('button', { name: 'Archivar' })).toBeInTheDocument()
  })

  it('un NO owner ve los datos pero no las acciones (AC-F5)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument()
  })

  it('muestra "No encontramos esta cancha" ante un 404 (AC-F5)', async () => {
    vi.mocked(getVenue).mockRejectedValue(new ApiError('Cancha no encontrada', 404))
    renderDetail('usr-1')

    expect(await screen.findByText('No encontramos esta cancha')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a canchas' })).toBeInTheDocument()
  })

  it('muestra datos, galería, coordenadas y owner', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByText('Córdoba')).toBeInTheDocument()
    expect(screen.getByText('Av. Siempre Viva 742')).toBeInTheDocument()
    expect(screen.getByText('-31.4, -64.18')).toBeInTheDocument()
    expect(screen.getByText('Publicada por Ana')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Foto de Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver foto 2' })).toBeInTheDocument()
  })

  it('muestra el badge Archivada y no ofrece Archivar cuando ya está archivada', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, archived: true })
    renderDetail('usr-1')

    expect(await screen.findByText('Archivada')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archivar' })).not.toBeInTheDocument()
  })

  it('muestra el banner de error con reintentar ante un fallo de red', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue)
      .mockRejectedValueOnce(new ApiError('Fallo de red', 500))
      .mockResolvedValueOnce(venueDetail)
    renderDetail('usr-1')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Fallo de red')

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
  })

  it('archiva tras confirmación y navega al listado con toast (AC-F7)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(archiveVenue).mockResolvedValue(undefined)
    vi.mocked(listVenues).mockResolvedValue({ venues: [], total: 0, limit: 20, offset: 0 })
    renderDetail('usr-1')

    await user.click(await screen.findByRole('button', { name: 'Archivar' }))

    const dialog = screen.getByRole('dialog', { name: 'Archivar cancha' })
    expect(within(dialog).getByText('La cancha se archivará y no aparecerá en los listados.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Archivar' }))

    expect(archiveVenue).toHaveBeenCalledWith('v-1', 'at-1')
    // SCRUM-76: el listado es el selector "Encuentra cancha".
    expect(await screen.findByRole('heading', { level: 1, name: 'Elige tu cancha' })).toBeInTheDocument()
    expect(screen.getByText('Cancha archivada')).toBeInTheDocument()
  })

  it('muestra el error del body si falla el archivo', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(archiveVenue).mockRejectedValue(new ApiError('Solo el dueño de la cancha puede realizar esta acción', 403))
    renderDetail('usr-1')

    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archivar' }))

    expect(await screen.findByText('Solo el dueño de la cancha puede realizar esta acción')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
  })

  it('Cancelar cierra el modal sin archivar', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')

    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(archiveVenue).not.toHaveBeenCalled()
  })

  it('con el archivo en curso el modal queda ocupado (botones deshabilitados)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(archiveVenue).mockReturnValue(new Promise<void>(() => undefined))
    renderDetail('usr-1')

    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archivar' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Procesando…' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  })

  it('al navegar a otra cancha con el componente montado vuelve a cargar y no muestra la anterior', async () => {
    vi.mocked(getVenue).mockResolvedValueOnce(venueDetail)
    const { router } = renderDetail('usr-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()

    let resolveSecond: (venue: VenueDetail) => void = () => undefined
    vi.mocked(getVenue).mockReturnValueOnce(
      new Promise<VenueDetail>((resolve) => {
        resolveSecond = resolve
      }),
    )
    await act(async () => {
      await router.navigate('/venues/v-2')
    })

    expect(screen.getByRole('status', { name: 'Cargando cancha' })).toBeInTheDocument()
    expect(screen.queryByText('Cancha Los Robles')).not.toBeInTheDocument()
    expect(getVenue).toHaveBeenLastCalledWith('v-2', 'at-1', expect.any(AbortSignal))

    await act(async () => {
      resolveSecond({ ...venueDetail, id: 'v-2', name: 'Cancha Norte' })
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Norte' })).toBeInTheDocument()
  })

  it('ignora la respuesta tardía de la cancha anterior tras navegar a otra', async () => {
    let resolveFirst: (venue: VenueDetail) => void = () => undefined
    vi.mocked(getVenue).mockReturnValueOnce(
      new Promise<VenueDetail>((resolve) => {
        resolveFirst = resolve
      }),
    )
    const { router } = renderDetail('usr-1')
    vi.mocked(getVenue).mockResolvedValueOnce({ ...venueDetail, id: 'v-2', name: 'Cancha Norte' })
    await act(async () => {
      await router.navigate('/venues/v-2')
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Norte' })).toBeInTheDocument()

    await act(async () => {
      resolveFirst(venueDetail)
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Cancha Norte' })).toBeInTheDocument()
    expect(screen.queryByText('Cancha Los Robles')).not.toBeInTheDocument()
  })
})

describe('VenueDetail identidad por JWT (sesión restaurada por refresh)', () => {
  it('el owner ve las acciones aunque user sea null (sub del JWT)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    const payload = btoa(JSON.stringify({ sub: 'usr-1' }))
    const router = createMemoryRouter(routes, { initialEntries: ['/venues/v-1'] })
    render(
      <ToastProvider>
        <AuthContext.Provider
          value={{
            user: null,
            accessToken: `h.${payload}.s`,
            status: 'ready',
            login: vi.fn(),
            register: vi.fn(),
            loginWithGoogle: vi.fn(),
            logout: vi.fn(),
            updateUser: vi.fn(),
          }}
        >
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </ToastProvider>,
    )

    expect(await screen.findByRole('link', { name: 'Editar' })).toBeInTheDocument()
  })

  it('SCRUM-47: muestra la comuna cuando existe', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, comuna: { id: 'nunoa', nombre: 'Ñuñoa' } })
    renderDetail('usr-1')
    expect(await screen.findByText('Ñuñoa')).toBeInTheDocument()
    expect(screen.getByText('Comuna')).toBeInTheDocument()
  })
})
