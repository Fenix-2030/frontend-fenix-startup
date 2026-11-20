import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../context/ToastProvider'
import { AuthContext } from '../context/auth-context'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getComunas } from '../services/comunas'
import { listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { getVenue, listVenues } from '../services/venues'
import type { VenueListData, VenueListParams, VenueSummary } from '../services/venues'
import { rememberSelector, resetSelectorMemory } from '../features/canchas/selectorMemory'
import canchasCss from '../features/canchas/canchas.css?raw'

vi.mock('../services/venues', () => ({
  createVenue: vi.fn(),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  updateVenue: vi.fn(),
  archiveVenue: vi.fn(),
}))

vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
}))

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: () => null,
}))

// El modo 3D/2D se controla por test: la medición de fps del navegador no es determinista en jsdom.
const motion = vi.hoisted(() => ({ mode: '3d' as '3d' | '2d' }))
vi.mock('../features/canchas/useMotionMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/canchas/useMotionMode')>()),
  useMotionMode: () => motion.mode,
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

const COMUNAS = [
  { id: 'nunoa', nombre: 'Ñuñoa' },
  { id: 'providencia', nombre: 'Providencia' },
  { id: 'macul', nombre: 'Macul' },
]

function team(overrides: Partial<TeamSummary> = {}): TeamSummary {
  return {
    id: 'team-1',
    name: 'Los Halcones',
    sport: 'futbol',
    logoUrl: null,
    memberCount: 6,
    myRole: 'capitan',
    createdAt: '2026-10-20T00:00:00.000Z',
    comunas: [COMUNAS[0], COMUNAS[1]],
    ...overrides,
  }
}

function venue(i: number, overrides: Partial<VenueSummary> = {}): VenueSummary {
  return {
    id: `v-${i}`,
    name: `Cancha ${i}`,
    sports: ['futbol'],
    city: 'Santiago',
    address: `Calle ${i}`,
    photos: [],
    lat: null,
    lng: null,
    createdAt: '2026-10-20T00:00:00.000Z',
    comuna: COMUNAS[i % 3],
    inTeamComunas: i % 3 !== 2,
    ...overrides,
  }
}

/** Backend simulado: `count` canchas, paginadas según limit/offset. */
function serve(count: number, make: (i: number) => VenueSummary = (i) => venue(i)) {
  const all = Array.from({ length: count }, (_, i) => make(i + 1))
  vi.mocked(listVenues).mockImplementation(async (params: VenueListParams): Promise<VenueListData> => {
    const offset = params.offset ?? 0
    const limit = params.limit ?? 20
    return { venues: all.slice(offset, offset + limit), total: count, limit, offset }
  })
  return all
}

function renderVenues(path: string | { pathname: string; state?: unknown } = '/venues') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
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
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthContext.Provider>,
  )
  return { router, logout }
}

const lastParams = () => vi.mocked(listVenues).mock.calls.at(-1)?.[0]
const activeCard = () => document.querySelector<HTMLElement>('[data-active="1"]')

beforeEach(() => {
  vi.clearAllMocks()
  resetSelectorMemory()
  motion.mode = '3d'
  vi.mocked(listTeams).mockResolvedValue([team()])
  vi.mocked(getComunas).mockResolvedValue(COMUNAS)
  vi.mocked(getVenue).mockReturnValue(new Promise(() => undefined))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SCRUM-76 · selector "Encuentra cancha" (dirección 1a)', () => {
  it('AC-1: pide primero las canchas del deporte del capitán con forTeamId, de a 12', async () => {
    serve(20)
    renderVenues()
    expect(screen.getByRole('heading', { level: 1, name: 'Elige tu cancha' })).toBeInTheDocument()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(await screen.findByRole('region', { name: 'Canchas' })).toHaveAttribute('aria-roledescription', 'carrusel')
    expect(listVenues).toHaveBeenCalledTimes(1)
    expect(lastParams()).toEqual({ sport: 'futbol', forTeamId: 'team-1', comunaId: undefined, limit: 12, offset: 0 })
    expect(screen.getByText('20 canchas de fútbol · tus comunas primero', { selector: '.pzc-result' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('20 canchas de fútbol · tus comunas primero')
    expect(screen.getByRole('button', { name: 'Fútbol' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('tarjetas: nombre accesible completo, solo la activa en el orden de foco, contador', async () => {
    serve(5)
    renderVenues()
    const first = await screen.findByRole('button', { name: 'Cancha 1, Providencia, Fútbol, en tus comunas' })
    await waitFor(() => expect(first).toHaveAttribute('tabindex', '0'))
    expect(first).toHaveAttribute('data-active', '1')
    const second = screen.getByRole('button', { name: 'Cancha 2, Macul, Fútbol' })
    expect(second).toHaveAttribute('tabindex', '-1')
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancha anterior' })).toHaveAttribute('aria-disabled', 'true')
    // Las tarjetas invisibles quedan inert (se aplica en un efecto tras el render).
    await waitFor(() => {
      const hidden = document.querySelectorAll('[data-hidden="1"]')
      expect(hidden.length).toBeGreaterThan(0)
      hidden.forEach((el) => expect(el).toHaveAttribute('inert'))
    })
  })

  it('AC-1: flechas, teclado (← → Inicio Fin) y foco itinerante', async () => {
    const user = userEvent.setup()
    serve(5)
    renderVenues()
    await screen.findByText('1 de 5')
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    expect(screen.getByText('2 de 5')).toBeInTheDocument()
    expect(activeCard()).toHaveAccessibleName(/^Cancha 2,/)

    activeCard()?.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('3 de 5')).toBeInTheDocument()
    await waitFor(() => expect(activeCard()).toHaveFocus())
    await user.keyboard('{End}')
    expect(await screen.findByText('5 de 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancha siguiente' })).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Home}')
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
  })

  it('tocar una vecina la trae al centro; tocar la activa (o "Ver cancha") abre el detalle', async () => {
    const user = userEvent.setup()
    serve(5)
    const { router } = renderVenues()
    await screen.findByText('1 de 5')
    await user.click(screen.getByRole('button', { name: /^Cancha 2,/ }))
    expect(screen.getByText('2 de 5')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/venues')

    await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-2'), { timeout: 2000 })
  })

  it('tocar la tarjeta activa abre su detalle', async () => {
    const user = userEvent.setup()
    serve(3)
    const { router } = renderVenues()
    await user.click(await screen.findByRole('button', { name: /^Cancha 1,/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'), { timeout: 2000 })
  })

  it('swipe: arrastrar a la izquierda avanza; un arrastre vertical no mueve el carrusel', async () => {
    serve(6)
    renderVenues()
    await screen.findByText('1 de 6')
    const scene = screen.getByTestId('pzc-scene')
    // jsdom no trae PointerEvent: se usan MouseEvent con el tipo de puntero (mismo clientX/Y).
    const ptr = (target: EventTarget, type: string, x: number, y: number) =>
      act(() => {
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }))
      })
    ptr(scene, 'pointerdown', 300, 300)
    ptr(window, 'pointermove', 150, 305)
    ptr(window, 'pointerup', 150, 305)
    await waitFor(() => expect(screen.queryByText('1 de 6')).toBeNull())

    const before = screen.getByText(/de 6$/).textContent
    ptr(scene, 'pointerdown', 300, 300)
    ptr(window, 'pointermove', 290, 380)
    ptr(window, 'pointerup', 290, 380)
    expect(screen.getByText(/de 6$/).textContent).toBe(before)
  })

  it('rueda horizontal avanza de a una; la vertical no se captura', async () => {
    serve(6)
    renderVenues()
    await screen.findByText('1 de 6')
    const scene = screen.getByTestId('pzc-scene')
    fireEvent.wheel(scene, { deltaY: 120, deltaX: 0 })
    expect(screen.getByText('1 de 6')).toBeInTheDocument()
    fireEvent.wheel(scene, { deltaX: 80, deltaY: 0 })
    expect(await screen.findByText('2 de 6')).toBeInTheDocument()
  })

  it('AC-2: prefetch de la página siguiente al acercarse al final (paginado, sin traer todo)', async () => {
    const user = userEvent.setup()
    serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await waitFor(() => expect(listVenues).toHaveBeenCalledTimes(2))
    expect(lastParams()).toMatchObject({ offset: 12, limit: 12 })
  })

  it('AC-2: cambiar deporte y comuna re-pide con sport/comunaId y vuelve a la primera', async () => {
    const user = userEvent.setup()
    serve(5)
    renderVenues()
    await screen.findByText('1 de 5')
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))

    serve(4, (i) => venue(i, { sports: ['basquetbol'] }))
    await user.click(screen.getByRole('button', { name: 'Básquet' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ sport: 'basquetbol', forTeamId: 'team-1' }))
    expect(await screen.findByText('1 de 4')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('4 canchas de básquet · tus comunas primero'))

    serve(2)
    await user.selectOptions(screen.getByLabelText('Comuna'), 'nunoa')
    await waitFor(() => expect(lastParams()).toMatchObject({ comunaId: 'nunoa', forTeamId: 'team-1' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2 canchas de básquet en Ñuñoa'))
  })

  it('el combobox ofrece primero las comunas del equipo y luego el catálogo', async () => {
    serve(2)
    renderVenues()
    const select = await screen.findByLabelText('Comuna')
    await waitFor(() => expect(within(select).getAllByRole('option').length).toBe(1 + 2 + 3))
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent('Tus comunas primero')
    expect(within(select).getAllByRole('group').map((g) => g.getAttribute('label'))).toEqual(['Comunas de tu equipo', 'Todas las comunas'])
  })

  it('estado vacío con comuna: registrar o "Ver todas las comunas"', async () => {
    const user = userEvent.setup()
    serve(2)
    renderVenues()
    await screen.findByText('1 de 2')
    serve(0)
    await user.selectOptions(screen.getByLabelText('Comuna'), 'macul')
    expect(await screen.findByRole('heading', { name: 'Aún no hay canchas de fútbol en Macul' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Registrar una cancha' })).toHaveAttribute('href', '/venues/new')
    serve(2)
    await user.click(screen.getByRole('button', { name: 'Ver todas las comunas' }))
    expect(await screen.findByText('1 de 2')).toBeInTheDocument()
    expect(lastParams()?.comunaId).toBeUndefined()
  })

  it('una sola cancha: tarjeta centrada, "1 de 1" y "Ver cancha"', async () => {
    const user = userEvent.setup()
    serve(1)
    const { router } = renderVenues()
    expect(await screen.findByText('1 de 1')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Canchas' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'), { timeout: 2000 })
  })

  it('error de red: alerta con "Reintentar" que conserva los filtros', async () => {
    const user = userEvent.setup()
    serve(3)
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('No hay conexión', undefined, [], 'network'))
    renderVenues()
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('heading', { name: 'No pudimos cargar las canchas' })).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('1 de 3')).toBeInTheDocument()
    expect(lastParams()).toMatchObject({ sport: 'futbol', forTeamId: 'team-1' })
  })

  it('400 de la query con comuna: se restablece el filtro de comuna', async () => {
    const user = userEvent.setup()
    serve(3)
    renderVenues()
    await screen.findByText('1 de 3')
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('comunaId inválido', 400))
    await user.selectOptions(screen.getByLabelText('Comuna'), 'macul')
    await waitFor(() => expect(screen.getByLabelText('Comuna')).toHaveValue('team'))
    expect(await screen.findByText('1 de 3')).toBeInTheDocument()
  })

  it('401: cierra la sesión local y vuelve al login', async () => {
    vi.mocked(listVenues).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    const { logout } = renderVenues()
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('sin equipo: sin forTeamId y "Todas las comunas"; equipo sin comunas: aviso', async () => {
    vi.mocked(listTeams).mockResolvedValue([])
    serve(2)
    renderVenues()
    await screen.findByText('1 de 2')
    expect(lastParams()?.forTeamId).toBeUndefined()
    expect(within(screen.getByLabelText('Comuna')).getAllByRole('option')[0]).toHaveTextContent('Todas las comunas')
    expect(screen.queryByText(/Agrega las comunas de tu equipo/)).toBeNull()
  })

  it('capitán de un equipo sin comunas: aviso para agregarlas', async () => {
    vi.mocked(listTeams).mockResolvedValue([team({ comunas: [] })])
    serve(2)
    renderVenues()
    expect(await screen.findByText('Agrega las comunas de tu equipo para ver primero las cercanas.')).toBeInTheDocument()
  })

  it('jugador (no capitán): no ordena por su equipo', async () => {
    vi.mocked(listTeams).mockResolvedValue([team({ myRole: 'jugador' })])
    serve(2)
    renderVenues()
    await screen.findByText('1 de 2')
    expect(lastParams()?.forTeamId).toBeUndefined()
  })

  it('AC-4: sin foto → ilustración del deporte; foto que falla → la misma ilustración', async () => {
    serve(2, (i) => venue(i, i === 1 ? { photos: ['https://img.example/x.jpg'] } : {}))
    renderVenues()
    const first = await screen.findByRole('button', { name: /^Cancha 1,/ })
    const img = first.querySelector('img')
    expect(img).toHaveAttribute('src', 'https://img.example/x.jpg')
    expect(img).toHaveAttribute('loading', 'lazy')
    fireEvent.error(img as HTMLImageElement)
    expect(first.querySelector('img')).toBeNull()
    expect(first.querySelector('svg[data-sport="futbol"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: /^Cancha 2,/ }).querySelector('svg[data-sport="futbol"]')).not.toBeNull()
  })

  it('comuna null → "Comuna sin indicar"', async () => {
    serve(2, (i) => venue(i, { comuna: null, inTeamComunas: false }))
    renderVenues()
    expect(await screen.findByRole('button', { name: 'Cancha 1, Comuna sin indicar, Fútbol' })).toBeInTheDocument()
  })

  it('AC-5: versión 2D — grilla con las mismas acciones y "Ver más canchas"', async () => {
    const user = userEvent.setup()
    motion.mode = '2d'
    serve(15)
    const { router } = renderVenues()
    const grid = await screen.findByRole('list', { name: 'Canchas' })
    expect(within(grid).getAllByRole('listitem')).toHaveLength(12)
    expect(screen.queryByRole('region', { name: 'Canchas' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver cancha' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Ver más canchas (12 de 15)' }))
    await waitFor(() => expect(within(grid).getAllByRole('listitem')).toHaveLength(15))
    await user.click(within(grid).getByRole('button', { name: /^Cancha 14,/ }))
    expect(router.state.location.pathname).toBe('/venues/v-14')
  })

  it('AC-5: en 2D el filtro muestra el estado de carga (sin fases 3D)', async () => {
    const user = userEvent.setup()
    motion.mode = '2d'
    serve(3)
    renderVenues()
    await screen.findByRole('list', { name: 'Canchas' })
    let resolve: (d: VenueListData) => void = () => undefined
    vi.mocked(listVenues).mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.getByTestId('pzc-skeleton')).toBeInTheDocument()
    await act(async () => resolve({ venues: [venue(1, { sports: ['otro'] }), venue(2, { sports: ['otro'] })], total: 2, limit: 12, offset: 0 }))
    expect(await screen.findByText('2 canchas de otros deportes · tus comunas primero', { selector: '.pzc-result' })).toBeInTheDocument()
  })

  it('3D: el cambio de filtro aleja el listado anterior (fase de salida) antes de aplicar el nuevo', async () => {
    const user = userEvent.setup()
    serve(3)
    renderVenues()
    await screen.findByText('1 de 3')
    let resolve: (d: VenueListData) => void = () => undefined
    vi.mocked(listVenues).mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.getByText('Buscando canchas…')).toBeInTheDocument()
    expect(screen.queryByTestId('pzc-skeleton')).toBeNull()
    const card = activeCard()
    expect(card?.style.transform).toContain('translateZ(-500px)')
    expect(card?.style.opacity).toBe('0')
    await act(async () => resolve({ venues: [venue(7, { sports: ['otro'] }), venue(8, { sports: ['otro'] })], total: 2, limit: 12, offset: 0 }))
    expect(await screen.findByText('1 de 2')).toBeInTheDocument()
    await waitFor(() => expect(activeCard()?.style.opacity).toBe('1'))
  })

  it('2D: si falla "Ver más", se conserva la grilla con un aviso y se puede reintentar', async () => {
    const user = userEvent.setup()
    motion.mode = '2d'
    serve(15)
    renderVenues()
    const grid = await screen.findByRole('list', { name: 'Canchas' })
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('No hay conexión', undefined, [], 'network'))
    await user.click(screen.getByRole('button', { name: 'Ver más canchas (12 de 15)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar más canchas')
    expect(within(grid).getAllByRole('listitem')).toHaveLength(12)
    await user.click(screen.getByRole('button', { name: 'Ver más canchas (12 de 15)' }))
    await waitFor(() => expect(within(grid).getAllByRole('listitem')).toHaveLength(15))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('3D: si falla el prefetch, el carrusel sigue y se reintenta al seguir navegando', async () => {
    const user = userEvent.setup()
    serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('No hay conexión', undefined, [], 'network'))
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await waitFor(() => expect(listVenues).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('region', { name: 'Canchas' })).toBeInTheDocument()
    expect(screen.getByText('9 de 30')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await waitFor(() => expect(listVenues).toHaveBeenCalledTimes(3))
    expect(lastParams()).toMatchObject({ offset: 12 })
  })

  it('"Fin" con un prefetch en vuelo: espera y carga todo lo que falte hasta la última', async () => {
    const user = userEvent.setup()
    const all = serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    let release: () => void = () => undefined
    vi.mocked(listVenues).mockImplementationOnce(
      (params: VenueListParams) =>
        new Promise((r) => {
          release = () => r({ venues: all.slice(params.offset ?? 0, (params.offset ?? 0) + 12), total: 30, limit: 12, offset: params.offset ?? 0 })
        }),
    )
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await waitFor(() => expect(listVenues).toHaveBeenCalledTimes(2))
    activeCard()?.focus()
    await user.keyboard('{End}')
    await act(async () => release())
    expect(await screen.findByText('30 de 30')).toBeInTheDocument()
    await waitFor(() => expect(activeCard()).toHaveAccessibleName(/^Cancha 30,/))
  })

  it('"Fin" pulsado dos veces con un prefetch en vuelo: una sola carga del resto, sin duplicados', async () => {
    const user = userEvent.setup()
    const all = serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    let release: () => void = () => undefined
    vi.mocked(listVenues).mockImplementationOnce(
      (params: VenueListParams) =>
        new Promise((r) => {
          release = () => r({ venues: all.slice(params.offset ?? 0, (params.offset ?? 0) + 12), total: 30, limit: 12, offset: params.offset ?? 0 })
        }),
    )
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await waitFor(() => expect(listVenues).toHaveBeenCalledTimes(2))
    activeCard()?.focus()
    await user.keyboard('{End}{End}')
    await act(async () => release())
    expect(await screen.findByText('30 de 30')).toBeInTheDocument()
    const offsets = vi.mocked(listVenues).mock.calls.map((c) => c[0].offset)
    expect(offsets).toEqual([0, 12, 24])
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    expect(screen.getByText('30 de 30')).toBeInTheDocument()
  })

  it('3D: el aviso de prefetch fallido se ve en la escena', async () => {
    const user = userEvent.setup()
    serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('No hay conexión', undefined, [], 'network'))
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar más canchas')
    expect(screen.getByRole('region', { name: 'Canchas' })).toBeInTheDocument()
  })

  it('SCRUM-119 AC-1: el aviso de la escena 3D tiene su hueco antes del error, sin ocupar lugar en el flujo', async () => {
    const user = userEvent.setup()
    serve(30)
    renderVenues()
    await screen.findByText('1 de 30')
    const slot = screen.getByTestId('pzc-more-slot')
    expect(slot).toBeEmptyDOMElement()
    // El hueco va justo antes de la escena.
    const next = slot.nextElementSibling as HTMLElement
    expect(next === screen.getByTestId('pzc-scene') || next.contains(screen.getByTestId('pzc-scene'))).toBe(true)
    // Contrato CSS (jsdom no calcula layout). Corrección de QA (rebote 1): el hueco NO ocupa lugar
    // (0 px; la paginación sigue sobre la barra fija en el primer viewport) y el aviso se superpone
    // sin capturar el toque, así su aparición tampoco mueve la escena.
    const slotRule = /\.pzc-more-slot \{([^}]*)\}/.exec(canchasCss)?.[1] ?? ''
    expect(slotRule).toMatch(/position: relative;/)
    expect(slotRule).toMatch(/(^|\s)height: 0;/)
    expect(slotRule).not.toMatch(/min-height|padding/)
    const errorRule = /\.pzc-more-slot \.pzc-more-error \{([^}]*)\}/.exec(canchasCss)?.[1] ?? ''
    expect(errorRule).toMatch(/position: absolute;/)
    expect(errorRule).toMatch(/pointer-events: none;/)
    vi.mocked(listVenues).mockRejectedValueOnce(new ApiError('No hay conexión', undefined, [], 'network'))
    for (let i = 0; i < 8; i++) await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar más canchas')
    // El aviso aparece DENTRO del hueco reservado: el mismo nodo sigue antes de la escena.
    expect(screen.getByTestId('pzc-more-slot')).toBe(slot)
    expect(slot).toContainElement(alert)
  })

  /** Evento de puntero con tipo (jsdom no trae PointerEvent; React lee `pointerType` del evento nativo). */
  function pointer(type: string, x: number, y: number, pointerType: string) {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    return e
  }

  it('SCRUM-119 AC-3: con mouse, 8 px de temblor vertical siguen siendo clic; con touch, 8 px es gesto', async () => {
    serve(5)
    renderVenues()
    await screen.findByText('1 de 5')
    const tap = (pointerType: string) => {
      const target = screen.getByRole('button', { name: /^Cancha 2,/ })
      act(() => {
        target.dispatchEvent(pointer('pointerdown', 300, 300, pointerType))
        window.dispatchEvent(pointer('pointermove', 300, 308, pointerType))
        window.dispatchEvent(pointer('pointerup', 300, 308, pointerType))
        target.click()
      })
    }
    tap('touch')
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    tap('mouse')
    expect(await screen.findByText('2 de 5')).toBeInTheDocument()
  })

  // SCRUM-156: con touch el clic sintético del tap llega DESPUÉS de un setTimeout(0); la supresión
  // del gesto no puede depender de ese tiempo.
  const flushTimers = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0))
      await new Promise((r) => setTimeout(r, 0))
    })

  it.each([8, 12])(
    'SCRUM-156 AC-4: touch con %i px verticales → pointerup → timers → clic: no elige la tarjeta; un tap limpio después sí',
    async (dy) => {
      serve(5)
      const { router } = renderVenues()
      await screen.findByText('1 de 5')
      const target = () => screen.getByRole('button', { name: /^Cancha 2,/ })
      act(() => {
        target().dispatchEvent(pointer('pointerdown', 300, 300, 'touch'))
        window.dispatchEvent(pointer('pointermove', 300, 300 + dy, 'touch'))
        window.dispatchEvent(pointer('pointerup', 300, 300 + dy, 'touch'))
      })
      await flushTimers()
      act(() => target().click())
      await flushTimers()
      expect(screen.getByText('1 de 5')).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/venues')

      // La supresión no queda pegada: un tap sin movimiento elige la tarjeta (AC-2).
      act(() => {
        target().dispatchEvent(pointer('pointerdown', 300, 300, 'touch'))
        window.dispatchEvent(pointer('pointerup', 300, 302, 'touch'))
        target().click()
      })
      expect(await screen.findByText('2 de 5')).toBeInTheDocument()
    },
  )

  it('SCRUM-156 AC-5: el clic tardío tras un arrastre horizontal tampoco elige la tarjeta activa', async () => {
    serve(5)
    const { router } = renderVenues()
    await screen.findByText('1 de 5')
    const scene = screen.getByTestId('pzc-scene')
    act(() => {
      scene.dispatchEvent(pointer('pointerdown', 300, 300, 'touch'))
      window.dispatchEvent(pointer('pointermove', 150, 302, 'touch'))
      window.dispatchEvent(pointer('pointerup', 150, 302, 'touch'))
    })
    const moved = await screen.findByText(/^[2-5] de 5$/)
    const after = moved.textContent
    await flushTimers()
    const active = screen.getAllByRole('button').find((b) => b.classList.contains('pzc-node') && b.dataset.active === '1')
    if (!active) throw new Error('sin tarjeta activa')
    act(() => active.click())
    // Se espera más que el pico 3D (620 ms): si el clic hubiera elegido, ya habría navegado.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800))
    })
    // El clic del arrastre no abrió la tarjeta activa ni movió el carrusel.
    expect(router.state.location.pathname).toBe('/venues')
    expect(screen.getByText(after ?? '')).toBeInTheDocument()
  })

  it('SCRUM-156: tras un gesto vertical sin clic (pointercancel), Enter sobre una tarjeta funciona', async () => {
    const user = userEvent.setup()
    serve(5)
    renderVenues()
    await screen.findByText('1 de 5')
    const target = screen.getByRole('button', { name: /^Cancha 2,/ })
    act(() => {
      target.dispatchEvent(pointer('pointerdown', 300, 300, 'touch'))
      window.dispatchEvent(pointer('pointermove', 300, 340, 'touch'))
      window.dispatchEvent(pointer('pointercancel', 300, 340, 'touch'))
    })
    await flushTimers()
    act(() => target.focus())
    await user.keyboard('{Enter}')
    expect(await screen.findByText('2 de 5')).toBeInTheDocument()
  })

  it('SCRUM-119 AC-2: si se desmonta a mitad de un gesto vertical no queda ningún listener en window', async () => {
    serve(5)
    const { router } = renderVenues()
    await screen.findByText('1 de 5')
    const added = vi.spyOn(window, 'addEventListener')
    const removed = vi.spyOn(window, 'removeEventListener')
    const target = screen.getByRole('button', { name: /^Cancha 2,/ })
    act(() => {
      target.dispatchEvent(pointer('pointerdown', 300, 300, 'touch'))
      window.dispatchEvent(pointer('pointermove', 302, 360, 'touch'))
    })
    const gestureListeners = added.mock.calls.filter(([type]) => type === 'pointerup' || type === 'pointercancel')
    expect(gestureListeners.length).toBeGreaterThan(0)
    await act(async () => {
      await router.navigate('/teams')
    })
    expect(screen.queryByTestId('pzc-scene')).toBeNull()
    for (const [type, fn] of gestureListeners) {
      expect(removed.mock.calls.some(([t, f]) => t === type && f === fn), `${type} sin quitar`).toBe(true)
    }
    added.mockRestore()
    removed.mockRestore()
  })

  it('un gesto vertical sobre una tarjeta no la elige al soltar', async () => {
    serve(5)
    const { router } = renderVenues()
    await screen.findByText('1 de 5')
    const target = screen.getByRole('button', { name: /^Cancha 2,/ })
    act(() => {
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300, button: 0 }))
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 302, clientY: 360 }))
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 302, clientY: 380 }))
      target.click()
    })
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/venues')
  })

  it('3D: durante la salida de un filtro no se navega al listado viejo (dock y flechas inactivos)', async () => {
    const user = userEvent.setup()
    serve(5)
    const { router } = renderVenues()
    await screen.findByText('1 de 5')
    vi.mocked(listVenues).mockReturnValueOnce(new Promise(() => undefined))
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.queryByRole('button', { name: 'Ver cancha' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cancha siguiente' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/venues')
  })

  it('si fallan equipos y comunas, el selector sigue sin afinidad y con "Todas las comunas"', async () => {
    vi.mocked(listTeams).mockRejectedValue(new ApiError('No hay conexión', undefined, [], 'network'))
    vi.mocked(getComunas).mockRejectedValue(new ApiError('No hay conexión', undefined, [], 'network'))
    serve(3)
    renderVenues()
    expect(await screen.findByText('1 de 3')).toBeInTheDocument()
    expect(lastParams()?.forTeamId).toBeUndefined()
    const options = within(screen.getByLabelText('Comuna')).getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Todas las comunas')
  })

  it('"Cancha anterior" retrocede; otras teclas no mueven el carrusel', async () => {
    const user = userEvent.setup()
    serve(4)
    renderVenues()
    await screen.findByText('1 de 4')
    await user.click(screen.getByRole('button', { name: 'Cancha siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Cancha anterior' }))
    expect(screen.getByText('1 de 4')).toBeInTheDocument()
    activeCard()?.focus()
    await user.keyboard('a')
    expect(screen.getByText('1 de 4')).toBeInTheDocument()
  })

  it('estado de carga inicial: esqueleto sin layout shift', () => {
    vi.mocked(listVenues).mockReturnValue(new Promise(() => undefined))
    renderVenues()
    return waitFor(() => expect(screen.getByTestId('pzc-skeleton')).toBeInTheDocument())
  })

  it('dock: "Registrar cancha" lleva al alta', async () => {
    serve(3)
    renderVenues()
    await screen.findByText('1 de 3')
    expect(screen.getByRole('link', { name: 'Registrar cancha' })).toHaveAttribute('href', '/venues/new')
  })

  describe('SCRUM-118 · momento pico "entrar a la cancha" (SPEC §5)', () => {
    it('elegir la activa: avanza en Z, la cancha pasa a rasante, "Saltar" visible y a los 620 ms el detalle', async () => {
      const user = userEvent.setup()
      serve(5)
      const { router } = renderVenues()
      await screen.findByText('1 de 5')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      const card = activeCard() as HTMLElement
      expect(card.style.transform).toContain('translateZ(260px)')
      expect(card.style.transition).toBe('transform 650ms cubic-bezier(.2,.7,.2,1), opacity 400ms ease')
      expect((card.querySelector('.pzc-card__art') as HTMLElement).style.transform).toBe('rotateX(55deg)')
      expect(screen.getByRole('button', { name: 'Saltar' })).toBeInTheDocument()
      // Las demás se alejan y quedan inert.
      const others = document.querySelectorAll<HTMLElement>('.pzc-node[data-active="0"]')
      others.forEach((el) => expect(el.style.opacity).toBe('0'))
      expect(router.state.location.pathname).toBe('/venues')
      await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'), { timeout: 2000 })
      expect(router.state.location.state).toEqual({ enter: true })
    })

    it('"Saltar" y Escape van directo al detalle', async () => {
      const user = userEvent.setup()
      serve(5)
      const first = renderVenues()
      await screen.findByText('1 de 5')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      await user.click(screen.getByRole('button', { name: 'Saltar' }))
      expect(first.router.state.location.pathname).toBe('/venues/v-1')
    })

    it('tocar de nuevo la tarjeta durante el pico abre el detalle sin esperar', async () => {
      const user = userEvent.setup()
      serve(5)
      const { router } = renderVenues()
      await screen.findByText('1 de 5')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      expect(router.state.location.pathname).toBe('/venues')
      fireEvent.click(activeCard() as HTMLElement)
      expect(router.state.location.pathname).toBe('/venues/v-1')
    })

    it('una sola cancha: tocarla otra vez durante el pico abre sin esperar', async () => {
      const user = userEvent.setup()
      serve(1)
      const { router } = renderVenues()
      await screen.findByText('1 de 1')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      fireEvent.click(activeCard() as HTMLElement)
      expect(router.state.location.pathname).toBe('/venues/v-1')
    })

    it('Escape durante el pico abre el detalle sin esperar', async () => {
      const user = userEvent.setup()
      serve(5)
      const { router } = renderVenues()
      await screen.findByText('1 de 5')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      await user.keyboard('{Escape}')
      expect(router.state.location.pathname).toBe('/venues/v-1')
    })

    it('2D: sin pico, abre el detalle directo', async () => {
      const user = userEvent.setup()
      motion.mode = '2d'
      serve(3)
      const { router } = renderVenues()
      await user.click(await screen.findByRole('button', { name: /^Cancha 2,/ }))
      expect(router.state.location.pathname).toBe('/venues/v-2')
      expect(router.state.location.state).toEqual({ enter: false })
    })

    it('una sola cancha en 3D: se agranda y se inclina antes de abrir', async () => {
      const user = userEvent.setup()
      serve(1)
      const { router } = renderVenues()
      await screen.findByText('1 de 1')
      await user.click(screen.getByRole('button', { name: 'Ver cancha' }))
      const card = activeCard() as HTMLElement
      expect(card.style.transform).toBe('scale(1.06)')
      expect((card.querySelector('.pzc-card__art') as HTMLElement).style.transform).toBe('rotateX(55deg)')
      await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'), { timeout: 2000 })
    })

    it('volver del detalle: misma cancha activa, sin volver a pedir, camino inverso y foco en la tarjeta', async () => {
      const all = serve(5)
      rememberSelector('usr-1', {
        sport: 'futbol',
        comuna: 'team',
        teams: [team()],
        list: { key: 'futbol||team-1|0', venues: all, total: 5, seq: 1 },
        venueId: 'v-3',
      })
      renderVenues({ pathname: '/venues', state: { returnTo: 'v-3' } })
      expect(screen.getByText('3 de 5')).toBeInTheDocument()
      // Pose del pico sin transición…
      expect(activeCard()?.style.transform).toContain('translateZ(260px)')
      expect(activeCard()?.style.transition).toBe('none')
      // …y luego al reposo con la transición del pico; el foco vuelve a la tarjeta.
      await waitFor(() => expect(activeCard()?.style.transform).not.toContain('translateZ(260px)'))
      await waitFor(() => expect(activeCard()).toHaveFocus(), { timeout: 2000 })
      expect(activeCard()).toHaveAccessibleName(/^Cancha 3,/)
      expect(listVenues).not.toHaveBeenCalled()
    })

    it('(B1) entrar a /venues sin volver del detalle pide el listado aunque haya uno recordado', async () => {
      const all = serve(5)
      rememberSelector('usr-1', {
        sport: 'futbol',
        comuna: 'team',
        teams: [team()],
        list: { key: 'futbol||team-1|0', venues: all.slice(0, 2), total: 2, seq: 1 },
      })
      renderVenues()
      expect(await screen.findByText('1 de 5')).toBeInTheDocument()
      expect(listVenues).toHaveBeenCalledTimes(1)
    })

    it('(B2) la memoria de otro usuario no se restaura ni siquiera al volver', async () => {
      serve(5)
      rememberSelector('usr-otro', {
        sport: 'basquetbol',
        comuna: 'team',
        teams: [team()],
        list: { key: 'basquetbol||team-1|0', venues: [], total: 0, seq: 1 },
        venueId: 'v-3',
      })
      renderVenues({ pathname: '/venues', state: { returnTo: 'v-3' } })
      expect(await screen.findByText('1 de 5')).toBeInTheDocument()
      expect(listVenues).toHaveBeenCalledWith(expect.objectContaining({ sport: 'futbol' }), 'at-1', expect.anything())
    })

    it('volver en 2D: la tarjeta de la que se volvió recibe el foco', async () => {
      motion.mode = '2d'
      const all = serve(5)
      rememberSelector('usr-1', {
        sport: 'futbol',
        comuna: 'team',
        teams: [team()],
        list: { key: 'futbol||team-1|0', venues: all, total: 5, seq: 1 },
        venueId: 'v-4',
      })
      renderVenues({ pathname: '/venues', state: { returnTo: 'v-4' } })
      await waitFor(() => expect(screen.getByRole('button', { name: /^Cancha 4,/ })).toHaveFocus())
    })
  })
})
