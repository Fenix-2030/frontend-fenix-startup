import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { archiveVenue, getVenue, listVenues } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { getSelectorMemory, rememberSelector, resetSelectorMemory } from '../features/canchas/selectorMemory'

vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
}))

const motion = vi.hoisted(() => ({ mode: '3d' as '3d' | '2d' }))
vi.mock('../features/canchas/useMotionMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/canchas/useMotionMode')>()),
  useMotionMode: () => motion.mode,
}))

function captain(sport: TeamSummary['sport'], id = 'team-1'): TeamSummary {
  return {
    id,
    name: 'Los Halcones',
    sport,
    logoUrl: null,
    memberCount: 6,
    myRole: 'capitan',
    createdAt: '2026-10-20T00:00:00.000Z',
    comunas: [],
  }
}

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

function renderDetail(
  userId: string,
  entry: string | { pathname: string; state?: unknown } = '/venues/v-1',
): {
  logout: ReturnType<typeof vi.fn>
  router: ReturnType<typeof createMemoryRouter>
} {
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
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

beforeEach(() => {
  vi.clearAllMocks()
  resetSelectorMemory()
  motion.mode = '3d'
  vi.mocked(listTeams).mockResolvedValue([captain('futbol')])
  vi.mocked(listVenues).mockResolvedValue({ venues: [], total: 0, limit: 12, offset: 0 })
})

describe('VenueDetail (AC-F5, AC-F7)', () => {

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

  it('muestra datos, galería, "Cómo llegar" por coordenadas y owner (SCRUM-118, SPEC §6)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByText('Córdoba')).toBeInTheDocument()
    expect(screen.getByText('Av. Siempre Viva 742')).toBeInTheDocument()
    const maps = screen.getByRole('link', { name: 'Cómo llegar a Cancha Los Robles (abre Google Maps en otra pestaña)' })
    expect(maps).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=-31.4,-64.18')
    expect(maps).toHaveAttribute('target', '_blank')
    expect(maps).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('Abre Google Maps con la ubicación marcada.')).toBeInTheDocument()
    expect(screen.getByText('Publicada por Ana')).toBeInTheDocument()
    const gallery = screen.getByRole('region', { name: 'Fotos de Cancha Los Robles' })
    expect(within(gallery).getByRole('img', { name: 'Foto 1 de 2' })).toBeInTheDocument()
    expect(within(gallery).getByText('Foto 1 de 2', { selector: 'p' })).toBeInTheDocument()
    // Nunca el email del dueño (SCRUM-94).
    expect(screen.queryByText(/@/)).toBeNull()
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

  it('SCRUM-118 (B1): archivar invalida el listado recordado y el selector lo vuelve a pedir', async () => {
    const user = userEvent.setup()
    const summary = { ...venueDetail }
    rememberSelector('usr-1', {
      teams: [captain('futbol')],
      list: { key: 'futbol||team-1|0', venues: [summary], total: 1, seq: 1 },
      venueId: 'v-1',
    })
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(archiveVenue).mockResolvedValue(undefined)
    vi.mocked(listVenues).mockResolvedValue({ venues: [], total: 0, limit: 12, offset: 0 })
    renderDetail('usr-1')
    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Archivar cancha' })).getByRole('button', { name: 'Archivar' }))
    await screen.findByRole('heading', { level: 1, name: 'Elige tu cancha' })
    await waitFor(() => expect(listVenues).toHaveBeenCalled())
    // El listado recordado ahora es el recién pedido (sin la archivada).
    await waitFor(() => expect(getSelectorMemory('usr-1').list?.venues).toEqual([]))
    expect(screen.queryByText('Cancha Los Robles')).not.toBeInTheDocument()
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

  it('SCRUM-47: muestra la comuna en la marquesina y junto a la ciudad', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, comuna: { id: 'nunoa', nombre: 'Ñuñoa' } })
    renderDetail('usr-1')
    expect(await screen.findByText('Ñuñoa')).toBeInTheDocument()
    expect(screen.getByText('Ñuñoa · Córdoba')).toBeInTheDocument()
  })
})

describe('SCRUM-223 · precio en el detalle de la cancha', () => {
  const priced: VenueDetail = { ...venueDetail, price: { perHour: 25000, format: 'f7', note: 'Incluye petos y balón' } }

  it('AC4: muestra el precio como lo vio el dueño en la vista previa (total de 90 min, cuota y detalle)', async () => {
    vi.mocked(getVenue).mockResolvedValue(priced)
    renderDetail('usr-2')

    const heading = await screen.findByRole('heading', { level: 2, name: 'Precio' })
    const block = heading.parentElement as HTMLElement
    expect(block).toHaveTextContent('Partido de 90 min: $37.500')
    expect(block).toHaveTextContent('Entre 14 jugadores: $2.679 cada uno')
    expect(within(block).getByText('Incluye petos y balón')).toBeInTheDocument()
  })

  it('AC4: sin formato muestra solo el total; sin detalle no hay línea de detalle', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, price: { perHour: 20000, format: null, note: null } })
    renderDetail('usr-2')

    const block = (await screen.findByRole('heading', { level: 2, name: 'Precio' })).parentElement as HTMLElement
    expect(block).toHaveTextContent('Partido de 90 min: $30.000')
    expect(block).not.toHaveTextContent('jugadores')
    expect(block.querySelector('.pzq-note')).toBeNull()
  })

  it.each([
    ['no viene en la respuesta (backend anterior)', venueDetail],
    ['viene en null', { ...venueDetail, price: null }],
    ['viene con una forma que no se entiende', { ...venueDetail, price: { perHour: 'gratis' } } as unknown as VenueDetail],
  ])('AC5: si `price` %s no se muestra nada y el detalle sigue completo', async (_label, data) => {
    vi.mocked(getVenue).mockResolvedValue(data)
    renderDetail('usr-2')

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Precio' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Partido de 90 min/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Deportes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Jugar aquí' })).toBeInTheDocument()
  })

  it('AC4: el dueño ve el acceso "Precio" (con y sin precio cargado), junto a Editar y Archivar', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    const { router } = renderDetail('usr-1')

    const link = await screen.findByRole('link', { name: 'Precio' })
    expect(link).toHaveAttribute('href', '/venues/v-1/precio')
    expect(link).toHaveClass('pzc-secondary')
    expect(link.parentElement).toContainElement(screen.getByRole('link', { name: 'Editar' }))
    // Sigue habiendo un solo botón azul en la vista ("Jugar aquí").
    expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)

    await userEvent.setup().click(link)
    await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1/precio'))
    expect(await screen.findByRole('heading', { level: 1, name: '¿Cuánto cuesta jugar aquí?' })).toBeInTheDocument()
  })

  it('AC4: quien no es el dueño ve el precio pero no el acceso "Precio"', async () => {
    vi.mocked(getVenue).mockResolvedValue(priced)
    renderDetail('usr-2')

    expect(await screen.findByRole('heading', { level: 2, name: 'Precio' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Precio' })).not.toBeInTheDocument()
  })

  it('cancha archivada: el dueño no tiene el acceso "Precio"; el precio guardado se sigue viendo', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...priced, archived: true })
    renderDetail('usr-1')

    expect(await screen.findByText('Archivada')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Precio' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Precio' })).toBeInTheDocument()
  })
})

describe('SCRUM-118 · detalle "Marquesina" y "Jugar aquí"', () => {
  it('foco al título; "Jugar aquí" lleva a proponer con equipo y cancha preseleccionados (AC-3)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')
    const title = await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })
    expect(title).toHaveFocus()
    expect(await screen.findByRole('link', { name: 'Jugar aquí' })).toHaveAttribute(
      'href',
      '/partidos/nuevo?teamId=team-1&venueId=v-1',
    )
  })

  it('sin equipo capitaneado del deporte: "Arma tu equipo para jugar aquí" → pantalla intermedia → /teams/new', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([])
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, sports: ['basquetbol'] })
    renderDetail('usr-2')
    await user.click(await screen.findByRole('button', { name: 'Arma tu equipo para jugar aquí' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Arma tu equipo de básquet' })).toHaveFocus()
    expect(screen.getByText(/tienes que ser capitán de un equipo de básquet/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Armar mi equipo' })).toHaveAttribute('href', '/teams/new')
    await user.click(screen.getByRole('button', { name: 'Volver a la cancha' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
  })

  it('(B2) los equipos recordados de otro usuario no se usan para "Jugar aquí"', async () => {
    rememberSelector('usr-otro', { teams: [captain('futbol', 'team-DE-A')], sport: 'futbol' })
    vi.mocked(listTeams).mockRejectedValue(new ApiError('Error del servidor', 500))
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')
    const cta = await screen.findByRole('link', { name: 'Jugar aquí' })
    await waitFor(() => expect(listTeams).toHaveBeenCalled())
    expect(cta.getAttribute('href')).not.toContain('team-DE-A')
    expect(cta).toHaveAttribute('href', '/partidos/nuevo?venueId=v-1')
  })

  it('(B2) si leer los equipos falla, se descartan los recordados del mismo usuario', async () => {
    rememberSelector('usr-2', { teams: [captain('futbol', 'team-viejo')] })
    vi.mocked(listTeams).mockRejectedValue(new ApiError('Error del servidor', 500))
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Jugar aquí' })).toHaveAttribute('href', '/partidos/nuevo?venueId=v-1'),
    )
  })

  it('si los equipos no se pueden leer, "Jugar aquí" lleva solo la cancha', async () => {
    vi.mocked(listTeams).mockRejectedValue(new ApiError('No hay conexión', undefined, [], 'network'))
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')
    expect(await screen.findByRole('link', { name: 'Jugar aquí' })).toHaveAttribute('href', '/partidos/nuevo?venueId=v-1')
  })

  it('cancha archivada: sin CTA para jugar', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, archived: true })
    renderDetail('usr-2')
    expect(await screen.findByText('Archivada')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Jugar aquí' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Arma tu equipo/ })).toBeNull()
  })

  it('galería: anterior/siguiente con contador; foto rota y sin fotos → ilustración con pie', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2')
    const gallery = await screen.findByRole('region', { name: 'Fotos de Cancha Los Robles' })
    await user.click(within(gallery).getByRole('button', { name: 'Foto siguiente' }))
    expect(within(gallery).getByText('Foto 2 de 2', { selector: 'p' })).toBeInTheDocument()
    await user.click(within(gallery).getByRole('button', { name: 'Foto anterior' }))
    expect(within(gallery).getByText('Foto 1 de 2', { selector: 'p' })).toBeInTheDocument()
    // Deslizar con el dedo (scroll-snap) también mueve el contador.
    const track = gallery.querySelector('.pzc-gallery__track') as HTMLElement
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })
    track.scrollLeft = 300
    fireEvent.scroll(track)
    expect(within(gallery).getByText('Foto 2 de 2', { selector: 'p' })).toBeInTheDocument()
    track.scrollLeft = 0
    fireEvent.scroll(track)
    expect(within(gallery).getByText('Foto 1 de 2', { selector: 'p' })).toBeInTheDocument()
    fireEvent.error(within(gallery).getByRole('img', { name: 'Foto 1 de 2' }))
    expect(within(gallery).getByText('No pudimos cargar esta foto')).toBeInTheDocument()
  })

  it('sin fotos: ilustración con "Aún no hay fotos de esta cancha"; "Cómo llegar" por dirección', async () => {
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, photos: [], lat: null, lng: null })
    renderDetail('usr-2')
    expect(await screen.findByText('Aún no hay fotos de esta cancha')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Cómo llegar/ }).getAttribute('href')).toContain('query=Av.%20Siempre%20Viva%20742')
    expect(screen.getByText('Abre Google Maps buscando la dirección.')).toBeInTheDocument()
  })

  it('"Volver a las canchas" vuelve al selector indicando la cancha (camino inverso)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    const { router } = renderDetail('usr-2')
    await user.click(await screen.findByRole('button', { name: 'Volver a las canchas' }))
    expect(router.state.location.pathname).toBe('/venues')
    expect(router.state.location.state).toEqual({ returnTo: 'v-1' })
  })

  it('desde el momento pico (3D) el título se revela con clip-path; en 2D aparece entero', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2', { pathname: '/venues/v-1', state: { enter: true } })
    const title = await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })
    await waitFor(() => expect(title.style.clipPath).toBe('inset(0 0 0 0)'))
  })

  it('en 2D no hay revelado: el título aparece entero desde el inicio', async () => {
    motion.mode = '2d'
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-2', { pathname: '/venues/v-1', state: { enter: true } })
    const title = await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })
    expect(title.style.clipPath).toBe('inset(0 0 0 0)')
  })
})


describe('SCRUM-149 · landmark <main> en cada estado de VenueDetail', () => {
  function expectRootMain(): HTMLElement {
    const mains = screen.getAllByRole('main')
    expect(mains).toHaveLength(1)
    const [main] = mains
    expect(main.tagName).toBe('MAIN')
    expect(main).toHaveClass('pz-app', 'pzc')
    return main
  }

  it('cargando: la raíz es <main class="pz-app pzc">', async () => {
    vi.mocked(getVenue).mockReturnValue(new Promise<VenueDetail>(() => {}))
    renderDetail('usr-1')
    const status = await screen.findByRole('status', { name: 'Cargando cancha' })
    expect(expectRootMain()).toContainElement(status)
  })

  it('error 500: la raíz es <main class="pz-app pzc">', async () => {
    vi.mocked(getVenue).mockRejectedValue(new ApiError('Fallo de red', 500))
    renderDetail('usr-1')
    const heading = await screen.findByRole('heading', { level: 1, name: 'No pudimos cargar la cancha' })
    expect(expectRootMain()).toContainElement(heading)
  })

  it('404: la raíz es <main class="pz-app pzc">', async () => {
    vi.mocked(getVenue).mockRejectedValue(new ApiError('Cancha no encontrada', 404))
    renderDetail('usr-1')
    // El h1 lleva role="alert", así que se busca por texto.
    const heading = await screen.findByText('No encontramos esta cancha')
    expect(expectRootMain()).toContainElement(heading)
  })

  it('detalle: un solo <main> con data-mode que contiene el título de la cancha (AC-1)', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')
    const title = await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })
    const main = expectRootMain()
    expect(main).toContainElement(title)
    expect(main).toHaveAttribute('data-mode', '3d')
  })

  it('detalle en 2D: data-mode="2d" se mantiene en el <main>', async () => {
    motion.mode = '2d'
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderDetail('usr-1')
    await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })
    expect(expectRootMain()).toHaveAttribute('data-mode', '2d')
  })

  it('"Tu plantel": la raíz es <main class="pz-app pzc">', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([])
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, sports: ['basquetbol'] })
    renderDetail('usr-2')
    await user.click(await screen.findByRole('button', { name: 'Arma tu equipo para jugar aquí' }))
    const heading = screen.getByRole('heading', { level: 1, name: 'Arma tu equipo de básquet' })
    expect(expectRootMain()).toContainElement(heading)
  })
})
