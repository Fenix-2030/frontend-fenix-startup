import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { listVenues } from '../services/venues'
import type { VenueListData, VenueSummary } from '../services/venues'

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

function summary(id: string, name: string, city: string): VenueSummary {
  return {
    id,
    name,
    sports: ['futbol'],
    city,
    address: 'Av. Siempre Viva 742',
    photos: [],
    lat: null,
    lng: null,
    createdAt: '2026-10-20T00:00:00.000Z',
  }
}

function pageData(venues: VenueSummary[], total: number, offset = 0, limit = 20): VenueListData {
  return { venues, total, limit, offset }
}

function renderVenues(): { logout: ReturnType<typeof vi.fn> } {
  const router = createMemoryRouter(routes, { initialEntries: ['/venues'] })
  const logout = vi.fn()
  render(
    <AuthContext.Provider
      value={{
        user: anaUser,
        accessToken: 'at-1',
        status: 'ready',
        login: vi.fn(),
        register: vi.fn(),
        loginWithGoogle: vi.fn(),
        logout,
        updateUser: vi.fn(),
      }}
    >
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { logout }
}

describe('Venues (listado, AC-F4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('muestra las canchas como cards con chips de deportes y ciudad', async () => {
    vi.mocked(listVenues).mockResolvedValue(
      pageData([summary('v-1', 'Cancha Los Robles', 'Córdoba'), summary('v-2', 'Cancha Norte', 'Rosario')], 2),
    )
    renderVenues()

    expect(await screen.findByRole('heading', { name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cancha Norte' })).toBeInTheDocument()
    expect(screen.getAllByText('Córdoba').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Fútbol').length).toBeGreaterThan(0)
    expect(listVenues).toHaveBeenCalledWith({ limit: 20, offset: 0 }, 'at-1', expect.anything())
  })

  it('filtra por ciudad y deporte llamando GET con los query params (AC-F4)', async () => {
    const user = userEvent.setup()
    vi.mocked(listVenues).mockResolvedValue(pageData([summary('v-1', 'Cancha Los Robles', 'Córdoba')], 1))
    renderVenues()
    await screen.findByRole('heading', { name: 'Cancha Los Robles' })

    await user.type(screen.getByLabelText('Ciudad'), 'Córdoba')
    await user.selectOptions(screen.getByLabelText('Deporte'), 'futbol')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(listVenues).toHaveBeenLastCalledWith(
      { city: 'Córdoba', sport: 'futbol', limit: 20, offset: 0 },
      'at-1',
      expect.anything(),
    )
  })

  it('muestra el estado vacío con CTA cuando no hay canchas (AC-F4)', async () => {
    vi.mocked(listVenues).mockResolvedValue(pageData([], 0))
    renderVenues()

    expect(await screen.findByText('No hay canchas que coincidan')).toBeInTheDocument()
    const ctas = screen.getAllByRole('link', { name: 'Registrar cancha' })
    expect(ctas).toHaveLength(2)
    ctas.forEach((cta) => expect(cta).toHaveAttribute('href', '/venues/new'))
  })

  it('muestra el estado vacío con "Limpiar filtros" cuando hay filtros aplicados', async () => {
    const user = userEvent.setup()
    vi.mocked(listVenues).mockResolvedValue(pageData([], 0))
    renderVenues()
    await screen.findByText('No hay canchas que coincidan')

    await user.type(screen.getByLabelText('Ciudad'), 'Narnia')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    const clears = await screen.findAllByRole('button', { name: 'Limpiar filtros' })
    await user.click(clears[clears.length - 1])
    expect(listVenues).toHaveBeenLastCalledWith({ limit: 20, offset: 0 }, 'at-1', expect.anything())
  })

  it('muestra el banner de error con el message del body y permite reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(listVenues)
      .mockRejectedValueOnce(new ApiError('No pudimos cargar las canchas', 500))
      .mockResolvedValueOnce(pageData([summary('v-1', 'Cancha Los Robles', 'Córdoba')], 1))
    renderVenues()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar las canchas')

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(listVenues).toHaveBeenCalledTimes(2)
  })

  it('carga más páginas con limit/offset y agrega los resultados', async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 20 }, (_, i) => summary(`v-${i + 1}`, `Cancha ${i + 1}`, 'Córdoba'))
    vi.mocked(listVenues)
      .mockResolvedValueOnce(pageData(page1, 21, 0))
      .mockResolvedValueOnce(pageData([summary('v-21', 'Cancha 21', 'Córdoba')], 21, 20))
    renderVenues()
    await screen.findByRole('heading', { name: 'Cancha 1' })

    await user.click(screen.getByRole('button', { name: 'Cargar más' }))

    expect(await screen.findByRole('heading', { name: 'Cancha 21' })).toBeInTheDocument()
    expect(listVenues).toHaveBeenLastCalledWith(
      { limit: 20, offset: 20 },
      'at-1',
      expect.any(AbortSignal),
    )
  })

  it('descarta la respuesta tardía de "Cargar más" si mientras tanto cambió el filtro', async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 20 }, (_, i) => summary(`v-${i + 1}`, `Cancha ${i + 1}`, 'Córdoba'))
    let resolveMore: (data: VenueListData) => void = () => undefined
    const pendingMore = new Promise<VenueListData>((resolve) => {
      resolveMore = resolve
    })
    vi.mocked(listVenues)
      .mockResolvedValueOnce(pageData(page1, 40, 0))
      .mockReturnValueOnce(pendingMore)
      .mockResolvedValueOnce(pageData([summary('r-1', 'Cancha Rosario', 'Rosario')], 1, 0))
    renderVenues()
    await screen.findByRole('heading', { name: 'Cancha 1' })

    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    const moreSignal = vi.mocked(listVenues).mock.calls[1][2]
    await user.type(screen.getByLabelText('Ciudad'), 'Rosario')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(await screen.findByRole('heading', { name: 'Cancha Rosario' })).toBeInTheDocument()
    expect(moreSignal?.aborted).toBe(true)

    await act(async () => {
      resolveMore(pageData([summary('old-21', 'Cancha Vieja 21', 'Córdoba')], 40, 20))
    })

    expect(screen.queryByRole('heading', { name: 'Cancha Vieja 21' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
  })

  it('"Cargar más" vuelve a quedar disponible tras cambiar de filtro mientras cargaba', async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 20 }, (_, i) => summary(`v-${i + 1}`, `Cancha ${i + 1}`, 'Córdoba'))
    vi.mocked(listVenues)
      .mockResolvedValueOnce(pageData(page1, 40, 0))
      .mockReturnValueOnce(new Promise<VenueListData>(() => undefined))
      .mockResolvedValueOnce(pageData(page1, 40, 0))
    renderVenues()
    await screen.findByRole('heading', { name: 'Cancha 1' })

    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(await screen.findByRole('button', { name: 'Cargar más' })).toBeEnabled()
  })

  it('"Cargar más" no queda deshabilitado si el token se refresca mientras cargaba', async () => {
    const user = userEvent.setup()
    const page1 = Array.from({ length: 20 }, (_, i) => summary(`v-${i + 1}`, `Cancha ${i + 1}`, 'Córdoba'))
    vi.mocked(listVenues)
      .mockResolvedValueOnce(pageData(page1, 40, 0))
      .mockReturnValueOnce(new Promise<VenueListData>(() => undefined))
      .mockResolvedValueOnce(pageData(page1, 40, 0))
    const router = createMemoryRouter(routes, { initialEntries: ['/venues'] })
    const auth = (accessToken: string) => ({
      user: anaUser,
      accessToken,
      status: 'ready' as const,
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    })
    const { rerender } = render(
      <AuthContext.Provider value={auth('at-1')}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )
    await screen.findByRole('heading', { name: 'Cancha 1' })

    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled()

    // Refresh silencioso del access token con el "Cargar más" todavía en vuelo.
    rerender(
      <AuthContext.Provider value={auth('at-2')}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )

    expect(await screen.findByRole('button', { name: 'Cargar más' })).toBeEnabled()
  })

  it('SCRUM-47: la card muestra la comuna cuando existe', async () => {
    vi.mocked(listVenues).mockResolvedValue(
      pageData([{ ...summary('v-1', 'Cancha Los Robles', 'Santiago'), comuna: { id: 'nunoa', nombre: 'Ñuñoa' } }], 1),
    )
    renderVenues()
    expect(await screen.findByText('Ñuñoa · Santiago')).toBeInTheDocument()
  })
})
