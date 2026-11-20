import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getCachedComunas, getComunas } from '../services/comunas'
import { cancelMatch, createMatch } from '../services/matches'
import { listRivals, listTeams, updateTeam } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { getVenue, getVenueOccupancy, listVenues } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { COMUNAS_FIXTURE, pickComuna, findReadyCombobox } from '../test/comunas-fixtures'
import { makeMatchDetail, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { makeTeamDetail, secondTeamSummary, teamSummary } from '../test/teams-fixtures'
import { DAY_RANGE_ERROR, DAY_REQUIRED_ERROR, SLOT_REQUIRED_ERROR, defaultTeam, validateSlot } from '../features/desafios/lanzar'

/*
 * SCRUM-155: este archivo recorre el wizard completo con user-event y consultas por rol (jsdom
 * calcula nombre accesible y visibilidad en cada una). Localmente el test más largo tarda ~1,1 s y
 * con la CPU saturada ~1,7 s, pero en el runner self-hosted (WSL) cargado uno pasó de 5 s. Además
 * de abaratar las consultas más repetidas, el archivo usa un tope de 15 s (≈9× el peor caso medido
 * bajo carga): un test colgado sigue fallando, y uno lento por el runner no.
 */
vi.setConfig({ testTimeout: 15_000 })

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))
vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
  // SCRUM-237: sin plantel cargado el flujo no tiene paso de convocatoria (vista normal).
  getTeam: vi.fn(() => new Promise(() => {})),
  updateTeam: vi.fn(),
  listRivals: vi.fn(),
}))
vi.mock('../services/venues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/venues')>()),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  getVenueOccupancy: vi.fn(),
}))
vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  // Épica SCRUM-213: los datos de gestión se prueban en NewMatch.gestion.test.tsx; aquí no llegan
  // (el flujo se pinta como la vista normal).
  getHeadToHead: vi.fn(() => new Promise(() => {})),
  createMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn(() => new Promise(() => {})) }))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
// SCRUM-63: el horario se elige en Chile (marzo 2031 = UTC−3) y viaja en ISO UTC.
const DAY = '2031-03-15'
const START_ISO = '2031-03-15T21:00:00.000Z' // 18:00 en Chile
const END_ISO = '2031-03-15T22:30:00.000Z' // 19:30 (90 min por defecto)
const TITLES = {
  rival: '¿A quién desafías?',
  venue: '¿En qué cancha?',
  slot: '¿Cuándo se juega?',
  review: 'Tu desafío está listo',
}

function renderNew(path = '/partidos/nuevo', state?: unknown) {
  const [pathname, search = ''] = path.split('?')
  const router = createMemoryRouter(routes, {
    initialEntries: [{ pathname, search: search ? `?${search}` : '', state }],
  })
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
          loginWithGoogle: vi.fn(),
          logout,
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { router, logout, user: userEvent.setup() }
}

type User = ReturnType<typeof userEvent.setup>

/** Avanza un paso. SCRUM-235: con rival elegido, el botón del primer paso dice "Seguir con {rival}". */
async function next(user: User) {
  await user.click(screen.getByRole('button', { name: /^(Siguiente|Seguir con .+)$/ }))
}

function heading(title: string) {
  return screen.findByRole('heading', { level: 1, name: title })
}

async function toRivalStep() {
  await heading(TITLES.rival)
  await screen.findByRole('radio', { name: 'Leones' })
}

async function toVenueStep(user: User) {
  await toRivalStep()
  await user.click(screen.getByRole('radio', { name: 'Leones' }))
  await next(user)
  await heading(TITLES.venue)
}

/** SCRUM-165: radio de un día de la tira ("2031-03-15"). */
function dayInput(day: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`input[name="match-day"][value="${day}"]`)
  if (!input) throw new Error(`sin día ${day} en la tira`)
  return input
}

/** SCRUM-165: abre la pestaña (Mañana/Tarde/Noche) de un inicio si no está abierta; solo se pinta su grilla. */
function openBlockOf(time: string): void {
  const hour = Number(time.slice(0, 2))
  const tab = document.getElementById(`match-start-tab-${hour < 12 ? 'manana' : hour < 18 ? 'tarde' : 'noche'}`)
  if (tab && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab)
}

/** Radio de un inicio de la grilla ("18:00"), ya con la ocupación cargada. */
async function slotRadio(time: string) {
  await screen.findByRole('tablist', { name: 'Bloque del día' })
  openBlockOf(time)
  const radio = await screen.findByRole('radio', { name: time })
  await waitFor(() => expect(radio).toBeEnabled())
  return radio
}

async function pickDay(user: User, day: string) {
  const input = dayInput(day)
  if (!input.checked) await user.click(input)
}

async function pickSlot(user: User, day = DAY, time = '18:00') {
  await pickDay(user, day)
  await user.click(await slotRadio(time))
}

async function toSlotStep(user: User) {
  await toVenueStep(user)
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  await next(user)
  await heading(TITLES.slot)
}

async function toReview(user: User) {
  await toSlotStep(user)
  await pickSlot(user)
  await next(user)
  await heading(TITLES.review)
}

function cartel(): HTMLElement {
  return screen.getByTestId('cartel')
}

function alertWith(text: string): HTMLElement | undefined {
  return screen.queryAllByRole('alert').find((el) => el.textContent?.includes(text))
}

// SCRUM-115: reloj congelado. 15:00 UTC = 12:00 del 1-mar-2031 en Chile, en cualquier zona.
const NOW = new Date('2031-03-01T15:00:00.000Z')

describe('/partidos/nuevo · El Desafío en Pizarra (SCRUM-80)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.resetAllMocks()
    vi.mocked(getCachedComunas).mockReturnValue(null)
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(listTeams).mockResolvedValue([teamSummary, secondTeamSummary])
    vi.mocked(listRivals).mockResolvedValue(
      rivalsPage([makeRival('team-2', 'Leones', 1), makeRival('team-3', 'Cóndores', 0)]),
    )
    vi.mocked(listVenues).mockResolvedValue(
      venuesPage([makeVenue('v-1', 'Cancha Ñuñoa', true), makeVenue('v-2', 'Cancha Maipú', false)]),
    )
    vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
      venueId,
      from,
      days,
      blocks: [],
    }))
  })

  it('arranca sin implementación previa de createMatch (sin mocks filtrados entre tests)', () => {
    expect(vi.mocked(createMatch).getMockImplementation()).toBeUndefined()
  })

  describe('equipo', () => {
    it('cargando: esqueleto del cartel; sin equipos que capitanee: mensaje y enlace a crear equipo', async () => {
      vi.mocked(listTeams).mockResolvedValue([secondTeamSummary])
      renderNew()
      // SCRUM-137: un único landmark <main> también mientras carga.
      expect(screen.getAllByRole('main')).toHaveLength(1)
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Cargando tus equipos')
      expect(await screen.findByText('Necesitas ser capitán de un equipo para proponer partidos')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Crear equipo' })).toHaveAttribute('href', '/teams/new')
      expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
    })

    it('error al cargar equipos → Reintentar', async () => {
      vi.mocked(listTeams).mockRejectedValueOnce(new ApiError('Error interno', 500))
      const { user } = renderNew()
      expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      await toRivalStep()
    })

    it('"Desafías con" solo con más de un equipo capitaneado; ?teamId= preselecciona y cambiar limpia el rival', async () => {
      const tigres: TeamSummary = { ...teamSummary, id: 'team-9', name: 'Tigres' }
      vi.mocked(listTeams).mockResolvedValue([teamSummary, tigres, secondTeamSummary])
      const { user } = renderNew('/partidos/nuevo?teamId=team-9')
      await toRivalStep()
      expect(screen.getAllByRole('main')).toHaveLength(1)
      const select = screen.getByLabelText('Desafías con')
      expect(select).toHaveValue('team-9')
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Los Pumas · Fútbol',
        'Tigres · Fútbol',
      ])
      expect(within(cartel()).getByText('Tigres')).toBeInTheDocument()

      await user.click(screen.getByRole('radio', { name: 'Leones' }))
      await user.selectOptions(select, 'team-1')
      await waitFor(() =>
        expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: '', limit: 20, offset: 0 }, expect.anything()),
      )
      expect(await screen.findByRole('radio', { name: 'Leones' })).not.toBeChecked()
      expect(within(cartel()).getByText('Tu rival')).toBeInTheDocument()
    })

    it('con un solo equipo capitaneado no hay selector', async () => {
      renderNew()
      await toRivalStep()
      expect(screen.queryByLabelText('Desafías con')).not.toBeInTheDocument()
    })
  })

  describe('AC-1 · cartel en vivo', () => {
    it('arranca con tu escudo, el hueco "?" y la franja vacía; cada elección entra al cartel y queda en todos los pasos', async () => {
      const { user } = renderNew()
      await toRivalStep()
      const live = cartel()
      expect(live).toHaveAttribute('aria-hidden', 'true')
      expect(within(live).getByText('Los Pumas')).toBeInTheDocument()
      expect(within(live).getByText('?')).toBeInTheDocument()
      expect(within(live).getByText('Tu rival')).toBeInTheDocument()
      expect(live.querySelectorAll('.pzl-strip__empty')).toHaveLength(2)
      expect(screen.getByText('Los Pumas contra un rival por elegir')).toHaveClass('pzc-sr')

      await user.click(screen.getByRole('radio', { name: 'Leones' }))
      const rivalName = within(cartel()).getByText('Leones')
      expect(rivalName).toHaveClass('pzl-dato')
      expect(within(cartel()).queryByText('?')).not.toBeInTheDocument()

      await next(user)
      await heading(TITLES.venue)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      expect(within(cartel()).getByText('Leones')).toBeInTheDocument()
      expect(within(cartel()).getByText('Cancha Ñuñoa')).toHaveClass('pzl-dato')

      await next(user)
      await heading(TITLES.slot)
      await pickSlot(user)
      expect(within(cartel()).getByText('sábado 15 · 18:00 · 90 min')).toHaveClass('pzl-dato')

      await next(user)
      await heading(TITLES.review)
      expect(within(cartel()).getByText('Leones')).toBeInTheDocument()
      expect(within(cartel()).getByText('Cancha Ñuñoa')).toBeInTheDocument()
      expect(screen.getByText('Los Pumas contra Leones, Cancha Ñuñoa, sábado 15, 18:00, 90 minutos')).toBeInTheDocument()
    })
  })

  describe('AC-2 · rival', () => {
    it('3 sugeridos con "N comunas en común"; "Ver todos" abre el buscador con todos', async () => {
      vi.mocked(listRivals).mockResolvedValue(
        rivalsPage([
          makeRival('r-1', 'Leones', 2),
          makeRival('r-2', 'Pumas Sur', 1),
          makeRival('r-3', 'Toros', 1),
          makeRival('r-4', 'Zorros', 1),
          makeRival('r-5', 'Cóndores', 0),
        ]),
      )
      const { user } = renderNew()
      await toRivalStep()
      expect(screen.getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['r-1', 'r-2', 'r-3'])
      expect(screen.getByRole('radio', { name: 'Leones' })).toHaveAccessibleDescription('2 comunas en común')
      expect(screen.getByRole('radio', { name: 'Toros' })).toHaveAccessibleDescription('1 comuna en común')
      expect(screen.queryByLabelText('Buscar equipo por nombre')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      expect(screen.getByLabelText('Buscar equipo por nombre')).toBeInTheDocument()
      expect(screen.getAllByRole('radio')).toHaveLength(5)
      expect(screen.getByRole('radio', { name: 'Cóndores' })).toHaveAccessibleDescription('Maipú')
    })

    it('sin rival elegido no avanza; la selección es única', async () => {
      const { user } = renderNew()
      await toRivalStep()
      await next(user)
      expect(screen.getByText('Elige un equipo rival')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      await user.click(screen.getByRole('radio', { name: 'Cóndores' }))
      await user.click(screen.getByRole('radio', { name: 'Leones' }))
      expect(screen.getByRole('radio', { name: 'Cóndores' })).not.toBeChecked()
      expect(screen.queryByText('Elige un equipo rival')).not.toBeInTheDocument()
    })

    it('buscador: 1 letra muestra la pista y no busca; ≥2 letras busca con debounce', async () => {
      const { user } = renderNew()
      await toRivalStep()
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      vi.mocked(listRivals).mockClear()

      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'L')
      expect(screen.getByText('Escribe al menos 2 letras')).toBeInTheDocument()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(listRivals).not.toHaveBeenCalled()

      vi.mocked(listRivals).mockResolvedValue(rivalsPage([]))
      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'e')
      expect(await screen.findByText('No encontramos equipos de Fútbol con “Le”')).toBeInTheDocument()
      expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: 'Le', limit: 20, offset: 0 }, expect.anything())

      await user.clear(screen.getByLabelText('Buscar equipo por nombre'))
      expect(await screen.findByText('No encontramos equipos de Fútbol para proponer')).toBeInTheDocument()
    })

    it('el rival elegido sigue visible y marcado aunque la búsqueda ya no lo traiga', async () => {
      const { user } = renderNew()
      await toRivalStep()
      await user.click(screen.getByRole('radio', { name: 'Leones' }))
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-3', 'Cóndores')]))
      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'Có')
      expect(await screen.findByText('Elegido (no aparece en esta búsqueda)')).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Leones' })).toBeChecked()
    })

    it('"Cargar más" (en Ver todos) pide el offset siguiente', async () => {
      vi.mocked(listRivals)
        .mockResolvedValueOnce(rivalsPage([makeRival('team-2', 'Leones', 1)], 2))
        .mockResolvedValueOnce(rivalsPage([makeRival('team-3', 'Cóndores')], 2, 1))
      const { user } = renderNew()
      await toRivalStep()
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      await user.click(screen.getByRole('button', { name: 'Cargar más' }))
      expect(await screen.findByRole('radio', { name: 'Cóndores' })).toBeInTheDocument()
      expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: '', limit: 20, offset: 1 }, expect.anything())
    })

    it('error al cargar rivales → Reintentar', async () => {
      vi.mocked(listRivals).mockRejectedValueOnce(new ApiError('Error interno', 500))
      const { user } = renderNew()
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('radio', { name: 'Leones' })).toBeInTheDocument()
    })

    it('teamHasComunas=false → aviso; "Agregar comunas" guarda (PATCH comunaIds) y vuelve a pedir rivales', async () => {
      vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, comunas: [] }])
      vi.mocked(listRivals).mockResolvedValueOnce(rivalsPage([], 0, 0, false))
      vi.mocked(updateTeam).mockResolvedValue(makeTeamDetail({ comunas: [{ id: 'macul', nombre: 'Macul' }] }))
      const { user } = renderNew()
      expect(await screen.findByText('Agrega las comunas de tu equipo para ver rivales cerca')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Ver todos' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Agregar comunas' }))
      await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
      expect(screen.getByText('Elige entre 1 y 5 comunas', { selector: '[role="alert"]' })).toBeInTheDocument()
      expect(updateTeam).not.toHaveBeenCalled()

      await pickComuna(user, 'Comunas del equipo', 'mac', 'Macul')
      const calls = vi.mocked(listRivals).mock.calls.length
      await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
      expect(updateTeam).toHaveBeenCalledWith('at-1', 'team-1', { comunaIds: ['macul'] })
      expect(await screen.findByRole('radio', { name: 'Leones' })).toBeInTheDocument()
      expect(vi.mocked(listRivals).mock.calls.length).toBeGreaterThan(calls)
      expect(screen.queryByLabelText('Comunas del equipo')).not.toBeInTheDocument()
      // SCRUM-129 AC-6 (review PR #51): el formulario se desmonta y el foco va al título del paso.
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: TITLES.rival })).toHaveFocus())
    })

    it('QA D2: con la lista de comunas abierta, un solo clic en "Guardar" guarda (la lista flota y el botón no se mueve)', async () => {
      vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, comunas: [] }])
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([], 0, 0, false))
      vi.mocked(updateTeam).mockResolvedValue(makeTeamDetail({ comunas: [{ id: 'nunoa', nombre: 'Ñuñoa' }] }))
      const { user } = renderNew()
      await user.click(await screen.findByRole('button', { name: 'Agregar comunas' }))
      const input = await findReadyCombobox('Comunas del equipo')
      await user.type(input, 'ñu')
      await user.click(screen.getByRole('option', { name: 'Ñuñoa' }))
      expect(screen.getByRole('listbox', { name: 'Opciones: Comunas del equipo' })).toBeInTheDocument()
      // SCRUM-136: la lista del Combobox de Base UI flota (no empuja el botón); con ella abierta el
      // resto queda aria-hidden, por eso el botón se busca por su texto.
      const save = screen.getByText('Guardar comunas del equipo')

      await user.pointer({ keys: '[MouseLeft>]', target: save })
      await user.pointer({ keys: '[/MouseLeft]', target: save })
      expect(updateTeam).toHaveBeenCalledTimes(1)
      expect(updateTeam).toHaveBeenCalledWith('at-1', 'team-1', { comunaIds: ['nunoa'] })
    })

    it('error al guardar comunas: se muestra en el campo', async () => {
      vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, comunas: [] }])
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([], 0, 0, false))
      vi.mocked(updateTeam).mockRejectedValue(
        new ApiError('Datos de equipo inválidos', 400, [{ field: 'comunaIds', message: 'Comuna inexistente' }]),
      )
      const { user } = renderNew()
      await user.click(await screen.findByRole('button', { name: 'Agregar comunas' }))
      await pickComuna(user, 'Comunas del equipo', 'mac', 'Macul')
      await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
      expect(await screen.findByText('Comuna inexistente')).toBeInTheDocument()
    })

    it('sin sugeridos → "No hay equipos de Fútbol en tus comunas" con "Ver todos" y "Agregar comunas" (precargadas)', async () => {
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-3', 'Cóndores', 0)]))
      const { user } = renderNew()
      expect(await screen.findByText('No hay equipos de Fútbol en tus comunas')).toBeInTheDocument()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Agregar comunas' }))
      expect(await screen.findByRole('button', { name: /Quitar Ñuñoa/ })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      expect(screen.getByRole('radio', { name: 'Cóndores' })).toBeInTheDocument()
    })

    it('Enter en el buscador no lanza el desafío', async () => {
      const { user } = renderNew()
      await toRivalStep()
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'Le{Enter}')
      expect(screen.getByRole('heading', { level: 1, name: TITLES.rival })).toBeInTheDocument()
      expect(createMatch).not.toHaveBeenCalled()
    })
  })

  describe('AC-3 · cancha', () => {
    it('canchas por equipo y deporte, "En tus comunas" primero; sin cancha no avanza', async () => {
      const { user } = renderNew()
      await toVenueStep(user)
      expect(screen.getByText('Paso 2 de 3')).toBeInTheDocument()
      expect(listVenues).toHaveBeenCalledWith(
        { forTeamId: 'team-1', sport: 'futbol', limit: 10, offset: 0 },
        'at-1',
        expect.anything(),
      )
      expect(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).toHaveAccessibleDescription(
        /En tus comunas/,
      )
      expect(screen.getByRole('radio', { name: 'Cancha Maipú' })).not.toHaveAccessibleDescription(/En tus comunas/)
      await next(user)
      expect(screen.getByText('Elige una cancha')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: TITLES.venue })).toBeInTheDocument()
    })

    it('sin canchas → "Todavía no hay canchas de Fútbol en Fénix" y "Registra una cancha" en otra pestaña', async () => {
      vi.mocked(listVenues).mockResolvedValue(venuesPage([]))
      const { user } = renderNew()
      await toVenueStep(user)
      expect(await screen.findByText('Todavía no hay canchas de Fútbol en Fénix')).toBeInTheDocument()
      const link = screen.getByRole('link', { name: /Registra una cancha/ })
      expect(link).toHaveAttribute('href', '/venues/new')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    })

    it('tolera un BE sin forTeamId (400 en ese campo → reintenta sin él)', async () => {
      vi.mocked(listVenues).mockImplementation((params) =>
        params.forTeamId
          ? Promise.reject(new ApiError('Parámetros inválidos', 400, [{ field: 'forTeamId', message: 'x' }]))
          : Promise.resolve(venuesPage([makeVenue('v-1', 'Cancha Ñuñoa')])),
      )
      const { user } = renderNew()
      await toVenueStep(user)
      expect(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).toBeInTheDocument()
      expect(listVenues).toHaveBeenLastCalledWith({ sport: 'futbol', limit: 10, offset: 0 }, 'at-1', expect.anything())
    })

    it('error al cargar canchas → Reintentar; "Cargar más" pide el offset siguiente', async () => {
      vi.mocked(listVenues)
        .mockRejectedValueOnce(new ApiError('Error interno', 500))
        .mockResolvedValueOnce(venuesPage([makeVenue('v-1', 'Cancha Ñuñoa', true)], 2))
        .mockResolvedValueOnce(venuesPage([makeVenue('v-2', 'Cancha Maipú')], 2, 1))
      const { user } = renderNew()
      await toVenueStep(user)
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
      await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
      expect(await screen.findByRole('radio', { name: 'Cancha Maipú' })).toBeInTheDocument()
    })

    it('"Atrás" conserva rival y cancha aunque la primera página ya no los traiga', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      vi.mocked(listVenues).mockResolvedValue(venuesPage([makeVenue('v-2', 'Cancha Maipú', false)], 15))
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-4', 'Toros', 1)], 30))
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await heading(TITLES.venue)
      expect(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).toHaveAccessibleDescription(/Elegida/)
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await heading(TITLES.rival)
      expect(await screen.findByRole('radio', { name: 'Toros' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Leones' })).toBeChecked()
    })

    describe('SCRUM-118 · "Jugar aquí" llega con ?venueId=', () => {
      function presetVenue(over: Partial<VenueDetail> = {}): VenueDetail {
        return {
          ...makeVenue('v-9', 'Cancha Macul'),
          archived: false,
          updatedAt: '2026-10-20T00:00:00.000Z',
          owner: { id: 'usr-7', nombre: 'Rosa' },
          ...over,
        }
      }

      it('se salta el paso de cancha: "Paso 2 de 2" y la cancha ya está en el cartel', async () => {
        vi.mocked(getVenue).mockResolvedValue(presetVenue())
        const { user } = renderNew('/partidos/nuevo?teamId=team-1&venueId=v-9')
        await toRivalStep()
        expect(getVenue).toHaveBeenCalledWith('v-9', 'at-1', expect.anything())
        await waitFor(() => expect(screen.getByText('Paso 1 de 2')).toBeInTheDocument())
        expect(within(cartel()).getByText('Cancha Macul')).toBeInTheDocument()
        await user.click(screen.getByRole('radio', { name: 'Leones' }))
        await next(user)
        await heading(TITLES.slot)
        expect(screen.getByText('Paso 2 de 2')).toBeInTheDocument()
        expect(listVenues).not.toHaveBeenCalled()
        await pickSlot(user)
        await next(user)
        await heading(TITLES.review)
        expect(screen.getByText(/Cancha Macul ·/)).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: 'Atrás' }))
        await user.click(screen.getByRole('button', { name: 'Atrás' }))
        await heading(TITLES.rival)
      })

      it('SCRUM-198 · revancha: llega con el rival (state) y la cancha precargados y va directo al horario', async () => {
        vi.mocked(getVenue).mockResolvedValue(presetVenue())
        const { user } = renderNew('/partidos/nuevo?teamId=team-1&venueId=v-9', {
          rival: { id: 'team-77', name: 'Deportivo Revancha', sport: 'futbol', logoUrl: null },
        })
        await heading(TITLES.rival)
        // El rival precargado queda elegido aunque no venga en la lista de sugeridos.
        expect(await screen.findByRole('radio', { name: 'Deportivo Revancha' })).toBeChecked()
        await waitFor(() => expect(within(cartel()).getByText('Cancha Macul')).toBeInTheDocument())
        expect(within(cartel()).getByText('Deportivo Revancha')).toBeInTheDocument()
        await next(user)
        await heading(TITLES.slot)
        await pickSlot(user)
        await next(user)
        await heading(TITLES.review)
        vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-9' }))
        await user.click(screen.getByRole('button', { name: /Enviar desafío/ }))
        await waitFor(() =>
          expect(createMatch).toHaveBeenCalledWith('at-1', expect.objectContaining({ proposerTeamId: 'team-1', rivalTeamId: 'team-77', venueId: 'v-9' })),
        )
      })

      it('SCRUM-199 · revancha desde un equipo que no capitaneo: se explica y no se cambia a otro equipo mío', async () => {
        const otro: TeamSummary = { ...teamSummary, id: 'team-9', name: 'Otro equipo' }
        vi.mocked(listTeams).mockResolvedValue([otro, { ...teamSummary, id: 'team-1', name: 'Halcones', myRole: 'jugador' }])
        vi.mocked(getVenue).mockResolvedValue(presetVenue())
        renderNew('/partidos/nuevo?teamId=team-1&venueId=v-9', {
          rival: { id: 'team-77', name: 'Deportivo Revancha', sport: 'futbol', logoUrl: null },
          rematchFrom: { teamId: 'team-1', teamName: 'Halcones' },
        })
        expect(await screen.findByRole('heading', { name: 'No puedes pedir esta revancha' })).toBeInTheDocument()
        expect(screen.getByText('La revancha se pide desde Halcones y solo su capitán puede lanzarla.')).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
        expect(screen.queryByText('Otro equipo')).not.toBeInTheDocument()
      })

      it('SCRUM-199 · revancha desde mi equipo capitaneado: solo ese equipo, sin "Desafías con"', async () => {
        const otro: TeamSummary = { ...teamSummary, id: 'team-9', name: 'Otro equipo' }
        vi.mocked(listTeams).mockResolvedValue([otro, teamSummary])
        vi.mocked(getVenue).mockResolvedValue(presetVenue())
        renderNew('/partidos/nuevo?teamId=team-1&venueId=v-9', {
          rival: { id: 'team-77', name: 'Deportivo Revancha', sport: 'futbol', logoUrl: null },
          rematchFrom: { teamId: 'team-1', teamName: 'Los Pumas' },
        })
        await heading(TITLES.rival)
        expect(await screen.findByRole('radio', { name: 'Deportivo Revancha' })).toBeChecked()
        expect(screen.queryByLabelText('Desafías con')).not.toBeInTheDocument()
      })

      it('SCRUM-129 AC-2: sin ?teamId=, "Desafías con" preselecciona el primer equipo cuyo deporte admite la cancha', async () => {
        const aros: TeamSummary = { ...teamSummary, id: 'team-b', name: 'Aros', sport: 'basquetbol' }
        vi.mocked(listTeams).mockResolvedValue([aros, teamSummary])
        vi.mocked(getVenue).mockResolvedValue(presetVenue({ sports: ['futbol'] }))
        renderNew('/partidos/nuevo?venueId=v-9')
        await toRivalStep()
        await waitFor(() => expect(screen.getByLabelText('Desafías con')).toHaveValue('team-1'))
        expect(within(cartel()).getByText('Cancha Macul')).toBeInTheDocument()
      })

      it('SCRUM-129 AC-2: si ningún equipo admite la cancha, queda el primero', async () => {
        const aros: TeamSummary = { ...teamSummary, id: 'team-b', name: 'Aros', sport: 'basquetbol' }
        const halcones: TeamSummary = { ...teamSummary, id: 'team-h', name: 'Halcones', sport: 'basquetbol' }
        vi.mocked(listTeams).mockResolvedValue([aros, halcones])
        vi.mocked(getVenue).mockResolvedValue(presetVenue({ sports: ['futbol'] }))
        renderNew('/partidos/nuevo?venueId=v-9')
        await toRivalStep()
        await waitFor(() => expect(getVenue).toHaveBeenCalled())
        expect(screen.getByLabelText('Desafías con')).toHaveValue('team-b')
      })

      it('cancha de otro deporte o archivada: no se salta el paso', async () => {
        vi.mocked(getVenue).mockResolvedValue(presetVenue({ sports: ['basquetbol'] }))
        const { user } = renderNew('/partidos/nuevo?venueId=v-9')
        await toVenueStep(user)
        expect(screen.getByText('Paso 2 de 3')).toBeInTheDocument()
        expect(screen.queryByRole('radio', { name: 'Cancha Macul' })).not.toBeInTheDocument()
      })

      it('un error al leer la cancha se ignora y el paso de cancha funciona normal', async () => {
        vi.mocked(getVenue).mockRejectedValue(new ApiError('No encontrado', 404))
        const { user } = renderNew('/partidos/nuevo?venueId=v-404')
        await toVenueStep(user)
        await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
        expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).toBeChecked()
      })
    })
  })

  describe('AC-4 · horario (selector de SCRUM-63 en Pizarra)', () => {
    // Confirmado 19:00–20:00 del 15-mar en Chile (UTC−3).
    const BLOCK = { startAt: '2031-03-15T22:00:00.000Z', endAt: '2031-03-15T23:00:00.000Z' }

    function occupancyWith(blocks: { startAt: string; endAt: string }[]) {
      vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
        venueId,
        from,
        days,
        blocks,
      }))
    }

    async function toGrid(user: User, day = DAY) {
      await toSlotStep(user)
      await pickDay(user, day)
      await slotRadio('12:00')
    }

    /**
     * Radio de un inicio por el texto de su chip. SCRUM-155: `getByRole('radio', { name })` cuesta
     * ~27 ms por llamada (nombre accesible + visibilidad de las 39 radios) frente a ~2 ms de esta
     * búsqueda; con 10+ consultas por test, bajo carga del runner el test pasaba de 5 s. El nombre
     * accesible se sigue verificando con getByRole donde el test lo afirma.
     */
    function startInput(time: string): HTMLInputElement {
      openBlockOf(time)
      const label = screen.getByText(time, { selector: '.pzl-chip__time' }).closest('label')
      const input = label?.querySelector<HTMLInputElement>('input[type="radio"]')
      if (!input) throw new Error(`sin radio para ${time}`)
      return input
    }

    function isOff(time: string): boolean {
      return startInput(time).getAttribute('aria-disabled') === 'true'
    }

    async function chooseDuration(user: User, label: '1 h' | '1 h 30' | '2 h') {
      await user.click(screen.getByRole('radio', { name: label }))
    }

    it('SCRUM-165: aviso honesto acortado y tira de 14 días desde mañana (en Chile), con el primero elegido', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      expect(screen.getByText('Marcamos los partidos confirmados en Fénix. Confirma con la cancha.')).toHaveClass('pzl-note')
      expect(document.querySelector('input[type="date"]')).toBeNull()
      const days = within(screen.getByRole('group', { name: 'Día' })).getAllByRole('radio')
      expect(days).toHaveLength(14)
      expect(days.map((radio) => (radio as HTMLInputElement).value)[0]).toBe('2031-03-02')
      expect(days.map((radio) => (radio as HTMLInputElement).value)[13]).toBe('2031-03-15')
      expect(days[0]).toBeChecked()
      expect(days[0]).toHaveAccessibleName('domingo 2 de marzo')
      // Sábado y domingo llevan la marca de fin de semana; el día visible es "dom 2".
      const chip = days[0].closest('label') as HTMLElement
      expect(chip).toHaveAttribute('data-weekend')
      expect(chip).toHaveTextContent('dom2')
      expect(days[1].closest('label')).not.toHaveAttribute('data-weekend')
      // Sin "mañana" en la tira (chocaría con el bloque Mañana).
      expect(within(screen.getByRole('group', { name: 'Día' })).queryByText(/mañana/i)).toBeNull()
    })

    it('SCRUM-234: `?dia=` y `?franja=` (panel del capitán) abren el horario en ese día y bloque', async () => {
      const { user } = renderNew('/partidos/nuevo?teamId=team-1&dia=2031-03-05&franja=manana')
      await toSlotStep(user)
      expect(dayInput('2031-03-05')).toBeChecked()
      expect(await screen.findByRole('tab', { name: /^Mañana/, selected: true })).toBeInTheDocument()
    })

    it('SCRUM-234: un `?dia=` fuera de los 14 días o una franja desconocida se ignoran', async () => {
      const { user } = renderNew('/partidos/nuevo?dia=2031-04-20&franja=madrugada')
      await toSlotStep(user)
      // Parte en mañana (dom 2-mar) y en la pestaña por defecto del fin de semana.
      expect(dayInput('2031-03-02')).toBeChecked()
      expect(await screen.findByRole('tab', { name: /^Tarde/, selected: true })).toBeInTheDocument()
    })

    it('SCRUM-165: pestaña por defecto Tarde el fin de semana y Noche de lunes a viernes; la elegida se respeta', async () => {
      occupancyWith([])
      const { user } = renderNew()
      await toSlotStep(user)
      // dom 2-mar → Tarde.
      expect(await screen.findByRole('tab', { name: 'Tarde, 12 horarios libres' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: 'Mañana, 8 horarios libres' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Noche, 11 horarios libres' })).toBeInTheDocument()
      expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'match-start-tab-tarde')
      expect(screen.getByRole('list', { name: 'Inicios de la tarde, de 12:00 a 17:30' })).toBeInTheDocument()
      // lun 3-mar → Noche.
      await pickDay(user, '2031-03-03')
      expect(await screen.findByRole('tab', { name: /^Noche/, selected: true })).toBeInTheDocument()
      expect(screen.getByRole('list', { name: 'Inicios de la noche, de 18:00 a 23:00' })).toBeInTheDocument()
      // Flechas en las pestañas (roving tabindex); la elegida se mantiene al cambiar de día.
      await user.click(screen.getByRole('tab', { name: /^Noche/ }))
      await user.keyboard('{ArrowLeft}')
      expect(screen.getByRole('tab', { name: /^Tarde/ })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: /^Tarde/ })).toHaveFocus()
      await user.keyboard('{End}')
      expect(screen.getByRole('tab', { name: /^Noche/ })).toHaveFocus()
      await user.keyboard('{Home}')
      expect(screen.getByRole('tab', { name: /^Mañana/ })).toHaveAttribute('aria-selected', 'true')
      await pickDay(user, '2031-03-04')
      expect(screen.getByRole('tab', { name: /^Mañana/ })).toHaveAttribute('aria-selected', 'true')
    })

    it('SCRUM-165: si el bloque por defecto no tiene libres se abre el siguiente; "Ver Tarde (n)" desde un bloque lleno', async () => {
      // lun 3-mar: confirmado 18:00–00:30 (toda la noche con 90 min) → abre Tarde.
      vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
        venueId,
        from,
        days,
        blocks: from === '2031-03-03' ? [{ startAt: '2031-03-03T21:00:00.000Z', endAt: '2031-03-04T03:30:00.000Z' }] : [],
      }))
      const { user } = renderNew()
      await toSlotStep(user)
      await pickDay(user, '2031-03-03')
      expect(await screen.findByRole('tab', { name: 'Tarde, 10 horarios libres', selected: true })).toBeInTheDocument()
      const noche = screen.getByRole('tab', { name: 'Noche, 0 horarios libres' })
      expect(noche.querySelector('.pzb-badge')).toHaveAttribute('data-zero')
      await user.click(noche)
      expect(screen.getByText(/Sin horarios libres en la noche\./)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver Tarde (10)' }))
      expect(screen.getByRole('tab', { name: /^Tarde/ })).toHaveAttribute('aria-selected', 'true')
    })

    it('SCRUM-165: día sin horarios libres → aviso con "Ver <día siguiente>" y "Probar 1 h"; se oculta el resumen', async () => {
      // lun 3-mar: confirmados 08:00–15:00 y 16:00–00:30 → con 90 min no queda ninguno; con 1 h, las 15:00.
      vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
        venueId,
        from,
        days,
        blocks:
          from === '2031-03-03'
            ? [
                { startAt: '2031-03-03T11:00:00.000Z', endAt: '2031-03-03T18:00:00.000Z' },
                { startAt: '2031-03-03T19:00:00.000Z', endAt: '2031-03-04T03:30:00.000Z' },
              ]
            : [],
      }))
      const { user } = renderNew()
      await toSlotStep(user)
      await pickDay(user, '2031-03-03')
      const empty = await screen.findByText('No quedan horarios libres el lun 3')
      expect(empty.closest('[role="status"]')).toBeInTheDocument()
      expect(screen.getByText('La cancha tiene partidos confirmados todo el día con 1 h 30.')).toBeInTheDocument()
      expect(screen.queryByText('Elige la hora de inicio')).toBeNull()
      // 15:00 + 60 min cabe entre los dos confirmados.
      await user.click(screen.getByRole('button', { name: 'Probar 1 h' }))
      expect(screen.getByRole('radio', { name: '1 h' })).toBeChecked()
      expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus()
      expect(await screen.findByRole('tab', { name: 'Tarde, 1 horario libre', selected: true })).toBeInTheDocument()
      await user.click(screen.getByRole('radio', { name: '1 h 30' }))
      await user.click(await screen.findByRole('button', { name: 'Ver mar 4' }))
      expect(dayInput('2031-03-04')).toBeChecked()
      expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus()
    })

    it('inicios solo en :00 y :30, duración 60/90/120 (90 por defecto) y payload ISO UTC', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      const { user } = renderNew()
      await toGrid(user)
      const durations = within(screen.getByRole('group', { name: 'Duración' })).getAllByRole('radio')
      expect(durations.map((radio) => radio.closest('label')?.textContent)).toEqual(['1 h', '1 h 30', '2 h'])
      expect(screen.getByRole('radio', { name: '1 h 30' })).toBeChecked()
      const starts = within(screen.getByRole('group', { name: 'Inicio' }))
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent ?? '')
      expect(starts.every((label) => /^\d{2}:(00|30)$/.test(label))).toBe(true)

      await chooseDuration(user, '2 h')
      await user.click(await slotRadio('18:00'))
      await next(user)
      expect(await screen.findByText('sáb 15 mar · 18:00–20:00')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      expect(createMatch).toHaveBeenCalledWith(
        'at-1',
        expect.objectContaining({ startAt: '2031-03-15T21:00:00.000Z', endAt: '2031-03-15T23:00:00.000Z' }),
      )
    })

    it('pide la ocupación con from = día elegido y days=2, una vez por cancha/día', async () => {
      const { user } = renderNew()
      await toGrid(user)
      expect(getVenueOccupancy).toHaveBeenLastCalledWith('at-1', 'v-1', { from: DAY, days: 2 }, expect.any(AbortSignal))
      const calls = vi.mocked(getVenueOccupancy).mock.calls.length
      await chooseDuration(user, '1 h')
      await user.click(await slotRadio('18:00'))
      await next(user)
      await heading(TITLES.review)
      expect(getVenueOccupancy).toHaveBeenCalledTimes(calls)
    })

    it('"Tomado": borde discontinuo, hora tachada y etiqueta, según la duración', async () => {
      occupancyWith([BLOCK])
      const { user } = renderNew()
      await toGrid(user)
      // SCRUM-165: sin la lista "Ocupado…" sobre la grilla (P7); el conteo va en la pestaña.
      expect(screen.queryByRole('list', { name: 'Horarios ocupados' })).toBeNull()
      expect(screen.getByRole('tab', { name: /^Noche/ })).toHaveAccessibleName('Noche, 7 horarios libres')

      await chooseDuration(user, '1 h')
      expect(['18:30', '19:00', '19:30'].every(isOff)).toBe(true)
      expect(isOff('18:00') || isOff('20:00')).toBe(false)
      // El nombre accesible del inicio tomado se afirma con getByRole (una vez).
      const taken = screen.getByRole('radio', { name: '19:00' })
      expect(taken).toHaveAccessibleDescription('Ocupado 19:00–20:00')
      const chip = taken.closest('label') as HTMLElement
      expect(chip).toHaveAttribute('data-off')
      expect(within(chip).getByText('Tomado')).toHaveAttribute('aria-hidden', 'true')
      expect(startInput('18:00').closest('label')).not.toHaveAttribute('data-off')

      await chooseDuration(user, '2 h')
      expect(['17:30', '18:00', '18:30', '19:00', '19:30'].every(isOff)).toBe(true)
      expect(isOff('17:00') || isOff('20:00')).toBe(false)

      await user.click(startInput('19:00'))
      expect(startInput('19:00')).not.toBeChecked()
      expect(startInput('19:00')).toHaveAccessibleDescription('Ocupado 19:00–20:00')
    })

    it('si al cambiar la duración el inicio elegido choca, se deselecciona con error de campo', async () => {
      occupancyWith([BLOCK])
      const { user } = renderNew()
      await toGrid(user)
      await chooseDuration(user, '1 h')
      await user.click(await slotRadio('17:30'))
      await chooseDuration(user, '2 h')
      expect(screen.getByRole('radio', { name: '17:30' })).not.toBeChecked()
      expect(screen.getByText('Elige otro horario: ese se cruza con un partido confirmado')).toBeInTheDocument()
      await next(user)
      expect(screen.getByRole('heading', { level: 1, name: TITLES.slot })).toBeInTheDocument()
      await user.click(await slotRadio('20:00'))
      expect(screen.queryByText('Elige otro horario: ese se cruza con un partido confirmado')).not.toBeInTheDocument()
    })

    it('SCRUM-165 AC-5: un confirmado del día siguiente 00:30–01:30 deshabilita 23:00 con 120 min, no con 60', async () => {
      occupancyWith([{ startAt: '2031-03-16T03:30:00.000Z', endAt: '2031-03-16T04:30:00.000Z' }])
      const { user } = renderNew()
      await toGrid(user)
      await chooseDuration(user, '2 h')
      expect(isOff('23:00')).toBe(true)
      expect(screen.getByRole('radio', { name: '23:00' })).toHaveAccessibleDescription('Ocupado 00:30–01:30 (día siguiente)')
      await chooseDuration(user, '1 h')
      expect(isOff('23:00')).toBe(false)
    })

    it('SCRUM-165 AC-4: con 23:00 elegido, pasar de 60 a 120 min no lo deselecciona (la ventana es solo del inicio)', async () => {
      const { user } = renderNew()
      await toGrid(user)
      await chooseDuration(user, '1 h')
      await user.click(await slotRadio('23:00'))
      await chooseDuration(user, '2 h')
      expect(startInput('23:00')).toBeChecked()
      await next(user)
      expect(await screen.findByText('sáb 15 mar · 23:00 – dom 16 mar · 01:00')).toBeInTheDocument()
    })

    it('SCRUM-165: si la sesión cruza la medianoche, el primer día dice "hoy" y lo pasado es "Ya pasó" (data-past), distinto de "Tomado"', async () => {
      occupancyWith([{ startAt: '2031-03-02T22:00:00.000Z', endAt: '2031-03-02T23:00:00.000Z' }]) // 19:00–20:00 del 2-mar
      const { user } = renderNew()
      await toSlotStep(user)
      // Pasó la medianoche: ahora son las 12:00 del 2-mar en Chile y la tira (fija al entrar) empieza hoy.
      vi.setSystemTime(new Date('2031-03-02T15:00:00.000Z'))
      await user.click(screen.getByRole('radio', { name: '1 h' }))
      expect(dayInput('2031-03-02')).toHaveAccessibleName('hoy, domingo 2 de marzo')
      expect(dayInput('2031-03-02').closest('label')).toHaveTextContent('hoy2')
      expect(isOff('12:00')).toBe(true)
      openBlockOf('11:30')
      const past = screen.getByRole('radio', { name: '11:30' })
      expect(past).toHaveAccessibleDescription('Ya pasó')
      const pastChip = past.closest('label') as HTMLElement
      expect(pastChip).toHaveAttribute('data-off')
      expect(pastChip).toHaveAttribute('data-past')
      expect(within(pastChip).getByText('Ya pasó')).toHaveAttribute('aria-hidden', 'true')
      expect(within(pastChip).queryByText('Tomado')).toBeNull()
      expect(isOff('12:30')).toBe(false)
      const takenChip = startInput('19:00').closest('label') as HTMLElement
      expect(takenChip).toHaveAttribute('data-off')
      expect(takenChip).not.toHaveAttribute('data-past')
      expect(within(takenChip).getByText('Tomado')).toBeInTheDocument()
    })

    it('cargando → estado y chips inactivos; error → aviso con Reintentar', async () => {
      let rejectFirst: (reason: unknown) => void = () => undefined
      vi.mocked(getVenueOccupancy).mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          }),
      )
      const { user } = renderNew()
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      await next(user)
      expect(await screen.findByRole('status', { name: 'Cargando horarios…' })).toBeInTheDocument()
      // Las horas se ven de inmediato (deterministas), deshabilitadas; los contadores son pastillas vacías.
      expect(screen.getByRole('radio', { name: '12:00' })).toBeDisabled()
      expect(screen.getByRole('radio', { name: '12:00' }).closest('label')).toHaveAttribute('data-loading')
      expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-busy', 'true')
      expect(screen.getByRole('tab', { name: 'Tarde' }).querySelector('.pzb-badge')).toHaveAttribute('data-loading')

      rejectFirst(new ApiError('Error interno', 500))
      expect(await screen.findByText(/No pudimos ver la ocupación de la cancha/)).toBeInTheDocument()
      // Con error se puede elegir igual y no hay contadores.
      expect(screen.getByRole('radio', { name: '12:00' })).toBeEnabled()
      expect(screen.getByRole('tab', { name: 'Tarde' }).querySelector('.pzb-badge')).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('tab', { name: 'Tarde, 12 horarios libres' })).toBeInTheDocument()
      expect(screen.queryByText(/No pudimos ver la ocupación de la cancha/)).toBeNull()
    })

    it('401 en la ocupación cierra la sesión', async () => {
      vi.mocked(getVenueOccupancy).mockRejectedValue(new ApiError('Sesión inválida', 401))
      const { user, logout } = renderNew()
      await toSlotStep(user)
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    // SCRUM-165 retira el toggle "Ver/Ocultar madrugada" de SCRUM-127 (AC-4): la ventana es 08:00–23:00.
    it('SCRUM-165 AC-1 y AC-2: inicios de 08:00 a 23:00 (31) y sin bloque Madrugada ni su botón', async () => {
      const { user } = renderNew()
      await toGrid(user)
      // Solo se pinta el bloque abierto: se recorren las tres pestañas.
      const tabs = screen.getAllByRole('tab')
      expect(tabs.map((tab) => tab.textContent?.replace(/\d|,.*$/g, '').trim())).toEqual(['Mañana', 'Tarde', 'Noche'])
      const starts: string[] = []
      for (const tab of tabs) {
        fireEvent.click(tab)
        starts.push(
          ...within(screen.getByRole('tabpanel'))
            .getAllByRole('radio')
            .map((radio) => radio.closest('label')?.querySelector('.pzl-chip__time')?.textContent ?? ''),
        )
      }
      expect(starts).toHaveLength(31)
      expect([starts[0], starts[starts.length - 1]]).toEqual(['08:00', '23:00'])
      for (const time of ['00:00', '05:30', '07:30', '23:30']) {
        expect(screen.queryByText(time, { selector: '.pzl-chip__time' })).not.toBeInTheDocument()
      }
      expect(screen.queryByRole('button', { name: /madrugada/i })).not.toBeInTheDocument()
      expect(screen.queryByText('Madrugada')).not.toBeInTheDocument()
      expect(document.getElementById('match-start-panel-madrugada')).toBeNull()
    })

    it('las flechas mueven la selección dentro de la grilla y de la duración', async () => {
      const { user } = renderNew()
      await toGrid(user)
      await user.click(await slotRadio('18:00'))
      await user.keyboard('{ArrowRight}')
      expect(screen.getByRole('radio', { name: '18:30' })).toBeChecked()
      expect(screen.getByRole('radio', { name: '18:30' })).toHaveFocus()
      await user.click(screen.getByRole('radio', { name: '1 h 30' }))
      await user.keyboard('{ArrowRight}')
      expect(screen.getByRole('radio', { name: '2 h' })).toBeChecked()
    })

    it('SCRUM-165: cambiar de día conserva la hora si sigue libre y la borra si está tomada; Enter en el día no lanza', async () => {
      // 14-mar: confirmado 18:00–19:30 en Chile.
      vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
        venueId,
        from,
        days,
        blocks: from === '2031-03-14' ? [{ startAt: '2031-03-14T21:00:00.000Z', endAt: '2031-03-14T22:30:00.000Z' }] : [],
      }))
      const { user } = renderNew()
      await toGrid(user)
      await user.click(await slotRadio('18:00'))
      const pick = () => document.querySelector('.pzl-pick') as HTMLElement
      expect(pick()).toHaveAttribute('aria-live', 'polite')
      expect(pick()).toHaveTextContent('sábado 15 · 18:00 a 19:30')
      expect(screen.getByTestId('cartel-mini')).toHaveTextContent('sáb 15 · 18:00–19:30')
      fireEvent.submit(dayInput(DAY).closest('form') as HTMLFormElement)
      expect(createMatch).not.toHaveBeenCalled()

      await pickDay(user, '2031-03-13')
      await waitFor(() => expect(startInput('18:00')).toBeEnabled())
      expect(startInput('18:00')).toBeChecked()
      expect(pick()).toHaveTextContent('jueves 13 · 18:00 a 19:30')

      await pickDay(user, '2031-03-14')
      await waitFor(() => expect(isOff('18:00')).toBe(true))
      expect(startInput('18:00')).not.toBeChecked()
      expect(pick()).toHaveTextContent('Elige la hora de inicio')
      expect(pick()).toHaveAttribute('data-empty')
      // Se borra sin error de campo y no vuelve al pasar a un día libre.
      expect(screen.queryByText('Elige otro horario: ese se cruza con un partido confirmado')).toBeNull()
      await pickDay(user, '2031-03-13')
      await waitFor(() => expect(startInput('18:00')).toBeEnabled())
      expect(startInput('18:00')).not.toBeChecked()
    })

    it('SCRUM-165: recorrer los días con las flechas pide la ocupación una sola vez, para el día final (debounce 250 ms)', async () => {
      const { user } = renderNew()
      await toGrid(user, '2031-03-02')
      const before = vi.mocked(getVenueOccupancy).mock.calls.length
      dayInput('2031-03-02').focus()
      await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
      expect(dayInput('2031-03-05')).toBeChecked()
      expect(dayInput('2031-03-05')).toHaveFocus()
      await waitFor(() =>
        expect(getVenueOccupancy).toHaveBeenLastCalledWith('at-1', 'v-1', { from: '2031-03-05', days: 2 }, expect.any(AbortSignal)),
      )
      const froms = vi.mocked(getVenueOccupancy).mock.calls.slice(before).map((call) => call[2].from)
      expect(froms).toEqual(['2031-03-05'])
    })

    it('SCRUM-165 AC-3: 23:00 con 2 h → el resumen dice "termina el dom 16 (día siguiente)" y el cartel compacto "(+1)"', async () => {
      const { user } = renderNew()
      await toGrid(user)
      await user.click(screen.getByRole('radio', { name: '2 h' }))
      await user.click(await slotRadio('23:00'))
      const pick = document.querySelector('.pzl-pick') as HTMLElement
      expect(within(pick).getByText('sábado 15 · 23:00 a 01:00')).toHaveClass('pzl-pick__main')
      expect(within(pick).getByText('termina el dom 16 (día siguiente)')).toHaveClass('pzl-pick__next')
      expect(screen.getByTestId('cartel-mini')).toHaveTextContent('sáb 15 · 23:00–01:00 (+1) · Cancha Ñuñoa')
      expect(screen.getByTestId('cartel-mini')).toHaveAttribute('aria-hidden', 'true')
      expect(screen.getByTestId('cartel-mini')).toHaveTextContent('Los Pumas vs Leones')
    })

    it('SCRUM-129 AC-1 / SCRUM-165: la tira solo ofrece de mañana a mañana + 13; los bordes son válidos', async () => {
      // Con radios ya no se puede escribir un día fuera de rango; validateSlot lo sigue cubriendo (reglas puras).
      const { user } = renderNew()
      await toSlotStep(user)
      for (const day of ['2031-03-01', '2031-03-16', '2032-03-01']) {
        expect(document.querySelector(`input[name="match-day"][value="${day}"]`)).toBeNull()
      }
      await pickSlot(user, '2031-03-15', '12:00')
      await next(user)
      await heading(TITLES.review)
      expect(createMatch).not.toHaveBeenCalled()
    })
  })

  describe('SCRUM-129 · reglas puras', () => {
    const BOUNDS = { min: '2031-03-02', max: '2031-03-15' }
    const START = '2031-03-10T15:00:00.000Z'

    it('validateSlot: día requerido, día dentro de los límites y luego el inicio', () => {
      expect(validateSlot('', '', 90, [], NOW, BOUNDS)).toEqual({ day: DAY_REQUIRED_ERROR, startAt: SLOT_REQUIRED_ERROR })
      expect(validateSlot('2031-03-01', START, 90, [], NOW, BOUNDS)).toEqual({ day: DAY_RANGE_ERROR })
      expect(validateSlot('2031-03-16', START, 90, [], NOW, BOUNDS)).toEqual({ day: DAY_RANGE_ERROR })
      expect(validateSlot('2031-03-02', '', 90, [], NOW, BOUNDS)).toEqual({ startAt: SLOT_REQUIRED_ERROR })
      expect(validateSlot('2031-03-10', START, 90, [], NOW, BOUNDS)).toEqual({})
      // Dentro del rango siguen las reglas del inicio: pasado, ocupado y tope de 1 año (con límites amplios).
      expect(validateSlot('2031-03-01', '2031-03-01T14:00:00.000Z', 90, [], NOW, { min: '2031-03-01', max: '2031-03-15' })).toEqual({
        startAt: 'El inicio debe ser en el futuro',
      })
      const block = { startAt: '2031-03-10T15:30:00.000Z', endAt: '2031-03-10T16:30:00.000Z' }
      expect(validateSlot('2031-03-10', START, 90, [block], NOW, BOUNDS)).toEqual({
        startAt: 'Elige otro horario: ese se cruza con un partido confirmado',
      })
      expect(validateSlot('2032-03-10', '2032-03-10T15:00:00.000Z', 90, [], NOW, { min: '2031-03-02', max: '2033-01-01' })).toEqual({
        startAt: 'El partido debe ser dentro del próximo año',
      })
    })

    it('defaultTeam: ?teamId=, luego el que admite la cancha, luego el primero', () => {
      const basket: TeamSummary = { ...teamSummary, id: 'team-b', name: 'Aros', sport: 'basquetbol' }
      const futbol: TeamSummary = { ...teamSummary, id: 'team-f', name: 'Pumas' }
      const cancha = { sports: ['futbol' as const], archived: false }
      expect(defaultTeam([basket, futbol], null, cancha)).toBe(futbol)
      expect(defaultTeam([basket, futbol], 'team-b', cancha)).toBe(basket)
      expect(defaultTeam([basket, futbol], null, null)).toBe(basket)
      expect(defaultTeam([basket], null, cancha)).toBe(basket)
      expect(defaultTeam([basket, futbol], null, { ...cancha, archived: true })).toBe(basket)
      expect(defaultTeam([], null, cancha)).toBeUndefined()
    })
  })

  describe('AC-5 · revisión y envío', () => {
    it('revisión con el cartel completo; "Enviar desafío" hace volar el cartel y al 201 "Desafío enviado"', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      const { user } = renderNew()
      await toReview(user)
      expect(screen.getByText('Revisión')).toBeInTheDocument()
      expect(screen.getByText('El otro capitán lo recibe en su bandeja y lo acepta o lo rechaza.')).toBeInTheDocument()
      expect(screen.getByText('sáb 15 mar · 18:00–19:30')).toBeInTheDocument()
      expect(screen.getByText('Cancha Ñuñoa · Ñuñoa, Santiago')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      expect(createMatch).toHaveBeenCalledWith('at-1', {
        sport: 'futbol',
        venueId: 'v-1',
        startAt: START_ISO,
        endAt: END_ISO,
        proposerTeamId: 'team-1',
        rivalTeamId: 'team-2',
      })
      // El vuelo (560 ms) corre antes del "enviado".
      expect(cartel()).toHaveAttribute('data-flying')
      const sent = await screen.findByRole('heading', { level: 1, name: 'Desafío enviado a Leones.' })
      await waitFor(() => expect(sent).toHaveFocus())
      expect(screen.getByText('Lo verá en su bandeja de Fénix.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos?tab=enviados')
    })

    it('"Retirar desafío": confirmación "No se puede deshacer", Cancelar y 204 → "Retiraste el desafío"', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      vi.mocked(cancelMatch).mockResolvedValue(undefined)
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      let dialog = screen.getByRole('dialog', { name: '¿Retirar este desafío?' })
      expect(within(dialog).getByText('No se puede deshacer.')).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      dialog = screen.getByRole('dialog', { name: '¿Retirar este desafío?' })
      await user.click(within(dialog).getByRole('button', { name: 'Retirar desafío' }))
      expect(cancelMatch).toHaveBeenCalledWith('at-1', 'm-new')
      expect(await screen.findByRole('heading', { level: 1, name: 'Retiraste el desafío' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Retirar desafío' })).not.toBeInTheDocument()
    })

    it('retirar: 409 → explica y ya no ofrece retirar; otro error → mensaje y se puede reintentar', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      vi.mocked(cancelMatch)
        .mockRejectedValueOnce(new ApiError('Error interno', 500))
        .mockRejectedValueOnce(new ApiError('El partido ya no está pendiente', 409))
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))

      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')

      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByText('Este desafío ya cambió de estado. Revísalo en tus desafíos.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Retirar desafío' })).not.toBeInTheDocument()
    })

    it('QA D1: al cerrar "¿Retirar este desafío?" con Escape o Cancelar el foco vuelve a "Retirar desafío"', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      vi.mocked(cancelMatch).mockRejectedValueOnce(new ApiError('El partido ya no está pendiente', 409))
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      const retire = await screen.findByRole('button', { name: 'Retirar desafío' })

      await user.click(retire)
      expect(screen.getByRole('dialog', { name: '¿Retirar este desafío?' })).toBeInTheDocument()
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Retirar desafío' })).toHaveFocus())

      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Retirar desafío' })).toHaveFocus())

      // 409: el botón desaparece; el foco cae en el título (respaldo estable), no en <body>.
      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByText('Este desafío ya cambió de estado. Revísalo en tus desafíos.')).toBeInTheDocument()
      await waitFor(() =>
        expect(screen.getByRole('heading', { level: 1, name: 'Desafío enviado a Leones.' })).toHaveFocus(),
      )
    })

    it('reducir movimiento (en vivo) → versión 2D: el "enviado" no espera el vuelo', async () => {
      const original = window.matchMedia
      window.matchMedia = vi.fn((query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
      try {
        vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
        const { user } = renderNew()
        await toReview(user)
        expect(cartel().closest('.pzl')).toHaveAttribute('data-mode', '2d')
        await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
        expect(
          await screen.findByRole('heading', { name: 'Desafío enviado a Leones.' }, { timeout: 300 }),
        ).toBeInTheDocument()
      } finally {
        window.matchMedia = original
      }
    })

    it('si el inicio pasó mientras estaba en la revisión, no lanza y vuelve al horario', async () => {
      const { user } = renderNew()
      await toReview(user)
      vi.setSystemTime(new Date('2031-03-16T12:00:00.000Z'))
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      expect(createMatch).not.toHaveBeenCalled()
      await heading(TITLES.slot)
      expect(screen.getByText('El inicio debe ser en el futuro')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
    })
  })

  describe('AC-6 · errores al lanzar', () => {
    async function launchWith(error: unknown) {
      vi.mocked(createMatch).mockRejectedValue(error)
      const rendered = renderNew()
      await toReview(rendered.user)
      await rendered.user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      return rendered
    }

    function invalid(field: string, message: string) {
      return new ApiError('Datos de partido inválidos', 400, [{ field, message }])
    }

    it('400 equipo propio → paso del rival con el copy de §2, sin perder el cartel', async () => {
      await launchWith(invalid('rivalTeamId', 'No puedes proponer un partido a un equipo que capitaneas'))
      expect(await heading(TITLES.rival)).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: TITLES.rival })).toHaveFocus())
      expect(
        await screen.findByText('No puedes proponer un partido a un equipo que capitaneas. Elige otro rival.'),
      ).toBeInTheDocument()
      expect(cartel()).not.toHaveAttribute('data-flying')
      expect(within(cartel()).getByText('Leones')).toBeInTheDocument()
      expect(within(cartel()).getByText('Cancha Ñuñoa')).toBeInTheDocument()
    })

    it('400 deporte → paso de cancha con el copy de §2', async () => {
      await launchWith(invalid('sport', 'El deporte debe coincidir'))
      expect(await heading(TITLES.venue)).toBeInTheDocument()
      expect(
        await screen.findByText(
          'El deporte debe coincidir con el de ambos equipos y estar admitido por la cancha. Elige otra cancha.',
        ),
      ).toBeInTheDocument()
    })

    it('400 fecha técnica → horario con "Esa fecha ya no se puede usar" y foco en Inicio', async () => {
      await launchWith(invalid('startAt', 'startAt debe ser una fecha ISO 8601 en el futuro'))
      expect(await heading(TITLES.slot)).toBeInTheDocument()
      expect(screen.getByText('Esa fecha ya no se puede usar. Elige otra.')).toBeInTheDocument()
      expect(screen.queryByText(/ISO 8601/)).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
    })

    it('400 de bloque/duración → horario con el copy de §2 y foco en Duración', async () => {
      await launchWith(invalid('endAt', 'La duración debe ser de 60, 90 o 120 minutos'))
      expect(await screen.findByText('Elige un inicio en punto o y media, y 60, 90 o 120 minutos.')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('group', { name: 'Duración' })).toHaveFocus())
    })

    it('400 de inicio legible (:00/:30) → copy de bloque', async () => {
      await launchWith(invalid('startAt', 'El inicio debe ser en punto o y media'))
      expect(await screen.findByText('Elige un inicio en punto o y media, y 60, 90 o 120 minutos.')).toBeInTheDocument()
    })

    it('400 técnico en endAt → "El fin debe ser posterior al inicio"', async () => {
      await launchWith(invalid('endAt', 'endAt debe ser posterior a startAt'))
      expect(await screen.findByText('El fin debe ser posterior al inicio')).toBeInTheDocument()
    })

    it('SCRUM-165 AC-6: 400 de ventana del BE (SCRUM-166) → horario con su texto exacto y foco en Inicio', async () => {
      await launchWith(invalid('startAt', 'El partido debe empezar entre las 08:00 y las 23:00 (hora de Chile)'))
      expect(await heading(TITLES.slot)).toBeInTheDocument()
      expect(
        screen.getByText('El partido debe empezar entre las 08:00 y las 23:00 (hora de Chile)', { selector: '.pzl-error' }),
      ).toBeInTheDocument()
      expect(screen.queryByText('Elige un inicio en punto o y media, y 60, 90 o 120 minutos.')).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
    })

    it('SCRUM-115: 400 de horizonte del BE muestra el mensaje de horizonte', async () => {
      await launchWith(invalid('startAt', 'startAt no puede superar 1 año desde hoy'))
      expect(await screen.findByText('El partido debe ser dentro del próximo año')).toBeInTheDocument()
    })

    it('400 de proposerTeamId o de un campo desconocido → aviso general con el mensaje del BE', async () => {
      await launchWith(
        new ApiError('Datos de partido inválidos', 400, [
          { field: 'proposerTeamId', message: 'Equipo proponente inválido' },
          { field: 'otro', message: 'Campo raro' },
        ]),
      )
      await heading(TITLES.rival)
      expect(alertWith('Equipo proponente inválido Campo raro')).toBeDefined()
    })

    it('400 solo con campos desconocidos → aviso general y se queda en la revisión', async () => {
      await launchWith(invalid('otro', 'Campo raro'))
      await waitFor(() => expect(alertWith('Campo raro')).toBeDefined())
      expect(screen.getByRole('heading', { level: 1, name: TITLES.review })).toBeInTheDocument()
    })

    it('409 horario tomado → horario, bloque "Tomado" y "Usar <hora>" con la siguiente libre', async () => {
      vi.mocked(createMatch).mockRejectedValue(
        new ApiError('La cancha ya tiene un partido confirmado en ese horario', 409),
      )
      const { user } = renderNew()
      await toReview(user)
      const before = vi.mocked(getVenueOccupancy).mock.calls.length
      vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
        venueId,
        from,
        days,
        blocks: [{ startAt: START_ISO, endAt: END_ISO }],
      }))
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))

      await heading(TITLES.slot)
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: TITLES.slot })).toHaveFocus())
      expect(vi.mocked(getVenueOccupancy).mock.calls.length).toBeGreaterThan(before)
      await waitFor(() =>
        expect(alertWith('Esa hora se acaba de tomar en Cancha Ñuñoa. Te sugerimos las 19:30.')).toBeDefined(),
      )
      const taken = screen.getByRole('radio', { name: '18:00' })
      expect(taken).not.toBeChecked()
      expect(taken.closest('label')).toHaveAttribute('data-off')
      // El aviso del 409 no se repite como error de campo.
      expect(screen.queryByText('Elige otro horario: ese se cruza con un partido confirmado')).not.toBeInTheDocument()

      // "Usar 19:30" abre también el bloque de esa hora aunque se esté mirando otro.
      await user.click(screen.getByRole('tab', { name: /^Tarde/ }))
      await user.click(screen.getByRole('button', { name: 'Usar 19:30' }))
      expect(screen.getByRole('tab', { name: /^Noche/ })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('radio', { name: '19:30' })).toBeChecked()
      expect(alertWith('Esa hora se acaba de tomar')).toBeUndefined()
    })

    it('403 → "Solo el capitán del equipo puede lanzar desafíos." en la revisión', async () => {
      await launchWith(new ApiError('Solo el capitán puede proponer partidos', 403))
      await waitFor(() => expect(alertWith('Solo el capitán del equipo puede lanzar desafíos.')).toBeDefined())
      expect(screen.getByRole('button', { name: 'Enviar desafío' })).toBeEnabled()
    })

    it('404 de cancha → vuelve a elegir cancha', async () => {
      await launchWith(new ApiError('Cancha no encontrada', 404))
      await heading(TITLES.venue)
      expect(alertWith('Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo.')).toBeDefined()
      expect(within(cartel()).queryByText('Cancha Ñuñoa')).not.toBeInTheDocument()
    })

    it('404 de equipo → vuelve a elegir rival y el cartel recupera el hueco', async () => {
      await launchWith(new ApiError('Equipo no encontrado', 404))
      await heading(TITLES.rival)
      expect(alertWith('Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo.')).toBeDefined()
      expect(within(cartel()).getByText('?')).toBeInTheDocument()
    })

    it('SCRUM-129 AC-3: otro 404 (p. ej. "Cancha cerrada") → aviso general sin borrar la cancha ni el rival', async () => {
      await launchWith(new ApiError('Cancha cerrada', 404))
      await waitFor(() => expect(alertWith('Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo.')).toBeDefined())
      expect(screen.getByRole('heading', { level: 1, name: TITLES.review })).toBeInTheDocument()
      expect(within(cartel()).getByText('Cancha Ñuñoa')).toBeInTheDocument()
      expect(within(cartel()).getByText('Leones')).toBeInTheDocument()
    })

    it('red caída → "Se cortó la conexión…" con Reintentar, que vuelve a lanzar', async () => {
      vi.mocked(createMatch)
        .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
        .mockResolvedValueOnce(makeMatchDetail({ id: 'm-new' }))
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      expect(
        await screen.findByText('Se cortó la conexión. Tu cartel sigue aquí: reintenta cuando vuelvas a tener señal.'),
      ).toBeInTheDocument()
      expect(within(cartel()).getByText('Leones')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('heading', { name: 'Desafío enviado a Leones.' })).toBeInTheDocument()
      expect(createMatch).toHaveBeenCalledTimes(2)
    })

    it('otro error → mensaje del BE', async () => {
      await launchWith(new ApiError('Error interno', 500))
      await waitFor(() => expect(alertWith('Error interno')).toBeDefined())
    })

    it('401 al lanzar cierra la sesión', async () => {
      const { logout } = await launchWith(new ApiError('Sesión inválida', 401))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })
  })

  describe('SCRUM-157 · foco tras un error general al lanzar', () => {
    async function launchWith(error: unknown) {
      vi.mocked(createMatch).mockRejectedValue(error)
      const rendered = renderNew()
      await toReview(rendered.user)
      await rendered.user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      return rendered
    }
    const stepHeading = () => screen.getByRole('heading', { level: 1, name: TITLES.review })

    it.each([
      ['500', new ApiError('Error interno', 500), 'Error interno'],
      ['403', new ApiError('Solo el capitán puede proponer partidos', 403), 'Solo el capitán del equipo puede lanzar desafíos.'],
      ['otro 404', new ApiError('Cancha cerrada', 404), 'Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo.'],
      [
        '400 solo con error general',
        new ApiError('Datos inválidos', 400, [{ field: 'otro', message: 'Campo raro' }]),
        'Campo raro',
      ],
    ])('AC-1: %s → aviso role="alert" y foco en el título del paso (nunca <body>)', async (_name, error, text) => {
      await launchWith(error)
      await waitFor(() => expect(alertWith(text)).toBeDefined())
      await waitFor(() => expect(stepHeading()).toHaveFocus())
      expect(document.activeElement).not.toBe(document.body)
    })

    it('AC-2 y AC-4: sin red → foco en "Reintentar"; un segundo error seguido lo vuelve a mover', async () => {
      vi.mocked(createMatch)
        .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
        .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
        .mockRejectedValueOnce(new ApiError('Error interno', 500))
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveFocus())

      // Reintentar → sin red otra vez: mismo destino, el foco se mueve de nuevo.
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      await waitFor(() => expect(createMatch).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveFocus())

      // Reintentar → 500: el foco pasa al título del paso.
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      await waitFor(() => expect(alertWith('Error interno')).toBeDefined())
      await waitFor(() => expect(stepHeading()).toHaveFocus())
    })

    it('AC-4: dos 500 seguidos (con Tab entre medio) → el foco vuelve al título las dos veces', async () => {
      const { user } = await launchWith(new ApiError('Error interno', 500))
      await waitFor(() => expect(stepHeading()).toHaveFocus())
      await user.tab()
      expect(stepHeading()).not.toHaveFocus()
      await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
      await waitFor(() => expect(createMatch).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(stepHeading()).toHaveFocus())
    })

    it.each([
      ['Cancha no encontrada', TITLES.venue],
      ['Equipo no encontrado', TITLES.rival],
    ])('AC-3: 404 "%s" → el foco sigue yendo al paso que hay que corregir', async (message, title) => {
      await launchWith(new ApiError(message, 404))
      await heading(title)
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: title })).toHaveFocus())
    })
  })

  describe('AC-7 · accesibilidad', () => {
    it('cada cambio de paso mueve el foco al título y anuncia "Paso N de 3" por aria-live', async () => {
      const { user } = renderNew()
      await toRivalStep()
      const progress = screen.getByText('Paso 1 de 3')
      expect(progress).toHaveAttribute('aria-live', 'polite')
      await user.click(screen.getByRole('radio', { name: 'Leones' }))
      await next(user)
      expect(await heading(TITLES.venue)).toHaveFocus()
      expect(progress).toHaveTextContent('Paso 2 de 3')
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      await next(user)
      expect(await heading(TITLES.slot)).toHaveFocus()
      expect(progress).toHaveTextContent('Paso 3 de 3')
    })
  })
})
