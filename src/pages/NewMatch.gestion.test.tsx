import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ALREADY_CHALLENGED_LINK } from '../features/gestion/RivalFicha'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { getCachedComunas, getComunas } from '../services/comunas'
import { getHeadToHead, listMatches } from '../services/matches'
import type { MatchListParams } from '../services/matches'
import { listRivals, listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { getVenueOccupancy, listVenues } from '../services/venues'
import { NO_ANSWERS, makeTeamAvailability } from '../test/availability-fixtures'
import { COMUNAS_FIXTURE } from '../test/comunas-fixtures'
import { makeMatch, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { teamSummary } from '../test/teams-fixtures'

/*
 * Épica SCRUM-213 · "Lanzar desafío" con datos de gestión: ficha del rival (SCRUM-235) y fecha y
 * cancha con disponibles y costo (SCRUM-236). El flujo normal (sin estos datos) sigue cubierto en
 * NewMatch.test.tsx. Mismo tope de tiempo que ese archivo (runner lento).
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
  listMatches: vi.fn(),
  getHeadToHead: vi.fn(),
  createMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn() }))

// 12:00 del sábado 1-mar-2031 en Chile: mañana es domingo 2 (día 7); el martes es 4-mar (día 2).
const NOW = new Date('2031-03-01T15:00:00.000Z')
const f7: TeamSummary = { ...teamSummary, format: 'f7' }
const AVAILABILITY = makeTeamAvailability(
  { '2-noche': 9, '2-tarde': 4, '7-tarde': 5 },
  { membersTotal: 12, membersAnswered: 10 },
)
const H2H = { teamAWins: 1, teamBWins: 0, draws: 1, played: 2 }
const NO_H2H = { teamAWins: 0, teamBWins: 0, draws: 0, played: 0 }

type User = ReturnType<typeof userEvent.setup>

function renderNew(path = '/partidos/nuevo') {
  const [pathname, search = ''] = path.split('?')
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname, search: search ? `?${search}` : '' }] })
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
          accessToken: 'at-1',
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
  return { router, user: userEvent.setup() }
}

function mockReceived(matches = [] as ReturnType<typeof makeMatch>[]) {
  vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => ({
    matches: params.scope === 'received' ? matches : [],
    total: params.scope === 'received' ? matches.length : 0,
    limit: 50,
    offset: 0,
  }))
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const context = () => document.querySelector('.pzg-context') as HTMLElement

async function pickRival(user: User, name = 'Leones') {
  await heading('¿A quién desafías?')
  await user.click(await screen.findByRole('radio', { name }))
}

async function toVenueStep(user: User) {
  await pickRival(user)
  await user.click(screen.getByRole('button', { name: 'Seguir con Leones' }))
  await heading('¿En qué cancha?')
}

async function toSlotStep(user: User) {
  await toVenueStep(user)
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await heading('¿Cuándo se juega?')
}

function dayInput(day: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`input[name="match-day"][value="${day}"]`)
  if (!input) throw new Error(`sin día ${day} en la tira`)
  return input
}

describe('/partidos/nuevo · datos de gestión (SCRUM-235, SCRUM-236)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.resetAllMocks()
    vi.mocked(getCachedComunas).mockReturnValue(null)
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(listTeams).mockResolvedValue([f7])
    vi.mocked(listRivals).mockResolvedValue(
      rivalsPage([makeRival('team-2', 'Leones', 2), makeRival('team-3', 'Cóndores', 0)]),
    )
    vi.mocked(listVenues).mockResolvedValue(
      venuesPage([
        { ...makeVenue('v-1', 'Cancha Ñuñoa', true), price: { perHour: 20_000, format: null, note: null } },
        makeVenue('v-2', 'Cancha Maipú', false),
      ]),
    )
    vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
      venueId,
      from,
      days,
      blocks: [],
    }))
    vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
    vi.mocked(getHeadToHead).mockResolvedValue(H2H)
    mockReceived()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('paso 1 · rival con ficha (SCRUM-235)', () => {
    it('progreso del flujo y contexto del equipo con el día de más gente', async () => {
      renderNew()
      await heading('¿A quién desafías?')
      await waitFor(() => expect(context()).toHaveTextContent('Los Pumas · 9 disponibles el martes'))
      expect(getTeamAvailability).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))
      const steps = Array.from(document.querySelectorAll('.pzg-progress__step'))
      // Un tramo por paso: rival, cancha y horario.
      expect(steps).toHaveLength(3)
      expect(steps.map((step) => step.hasAttribute('data-done'))).toEqual([true, false, false])
      expect(document.querySelector('.pzg-progress')).toHaveAttribute('aria-hidden', 'true')
    })

    it('al elegir rival: ficha con el historial dentro de su tarjeta y el botón lo nombra', async () => {
      const { user } = renderNew()
      await heading('¿A quién desafías?')
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeInTheDocument()
      await pickRival(user)
      const ficha = await screen.findByRole('group', { name: 'Ficha de Leones' })
      expect(screen.getByRole('radio', { name: 'Leones' }).closest('li')).toContainElement(ficha)
      expect(within(ficha).getByText('entre ustedes (G-E-P)').nextElementSibling).toHaveTextContent('1-1-0')
      expect(within(ficha).getByText('partidos jugados').nextElementSibling).toHaveTextContent('2')
      expect(within(ficha).getByText('comunas en común').nextElementSibling).toHaveTextContent('2')
      expect(getHeadToHead).toHaveBeenCalledWith('at-1', 'team-1', 'team-2', expect.any(AbortSignal))
      expect(screen.getByRole('button', { name: 'Seguir con Leones' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
    })

    it('"Ya te desafió": si ese rival me mandó un desafío sin responder, enlaza a ese partido', async () => {
      mockReceived([
        makeMatch({
          id: 'm-9',
          teams: [
            { id: 'team-2', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'proponente' },
            { id: 'team-1', name: 'Los Pumas', sport: 'futbol', logoUrl: null, side: 'rival' },
          ],
        }),
      ])
      vi.mocked(getHeadToHead).mockResolvedValue(NO_H2H)
      const { user } = renderNew()
      await pickRival(user)
      const ficha = await screen.findByRole('group', { name: 'Ficha de Leones' })
      expect(within(ficha).getByText(/Ya te desafió\./)).toBeInTheDocument()
      expect(within(ficha).getByRole('link', { name: ALREADY_CHALLENGED_LINK })).toHaveAttribute('href', '/partidos/m-9')
      expect(within(ficha).queryByText('entre ustedes (G-E-P)')).not.toBeInTheDocument()
      // Otro rival sin historial ni desafío: sin ficha.
      await user.click(screen.getByRole('button', { name: 'Ver todos' }))
      await user.click(await screen.findByRole('radio', { name: 'Cóndores' }))
      await waitFor(() => expect(screen.queryByRole('group', { name: /^Ficha de/ })).not.toBeInTheDocument())
    })

    it('sin historial ni desafío pendiente (o si el historial falla), la fila queda como la vista normal', async () => {
      vi.mocked(getHeadToHead).mockRejectedValue(new ApiError('Prohibido', 403))
      const { user } = renderNew()
      await pickRival(user)
      await waitFor(() => expect(getHeadToHead).toHaveBeenCalled())
      expect(screen.queryByRole('group', { name: /^Ficha de/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Seguir con Leones' })).toBeInTheDocument()
    })
  })

  describe('día con más gente (SCRUM-236)', () => {
    it('sin `?dia=`, el flujo parte en el mejor día de la semana y su franja', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      expect(dayInput('2031-03-04')).toBeChecked()
      expect(await screen.findByRole('tab', { name: /^Noche/, selected: true })).toBeInTheDocument()
    })

    it('si el mejor día ya es mañana, igual abre el bloque de su franja con más gente', async () => {
      vi.mocked(getTeamAvailability).mockResolvedValue(makeTeamAvailability({ '7-noche': 8, '7-tarde': 2 }))
      const { user } = renderNew()
      await toSlotStep(user)
      expect(dayInput('2031-03-02')).toBeChecked()
      // Sin disponibilidad, el domingo abriría en Tarde.
      expect(await screen.findByRole('tab', { name: /^Noche/, selected: true })).toBeInTheDocument()
    })

    it('con `?dia=` se respeta el día pedido', async () => {
      const { user } = renderNew('/partidos/nuevo?teamId=team-1&dia=2031-03-02')
      await heading('¿A quién desafías?')
      await waitFor(() => expect(context()).toHaveTextContent('Los Pumas · 5 disponibles el domingo'))
      await toSlotStep(user)
      expect(dayInput('2031-03-02')).toBeChecked()
    })

    it('si nadie marcó sus días, el flujo es el normal: sin contexto, sin conteos y en el primer día', async () => {
      vi.mocked(getTeamAvailability).mockResolvedValue(NO_ANSWERS)
      const { user } = renderNew()
      await toSlotStep(user)
      expect(dayInput('2031-03-02')).toBeChecked()
      expect(screen.getByRole('radio', { name: 'domingo 2 de marzo' })).toBeInTheDocument()
      expect(document.querySelector('.pzl-day__crew')).toBeNull()
      expect(document.querySelector('.pzg-crew')).toBeNull()
    })

    it('si la disponibilidad falla, también es el flujo normal', async () => {
      vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('caído', 500))
      const { user } = renderNew()
      await toVenueStep(user)
      expect(context()).toBeEmptyDOMElement()
      expect(await screen.findByText('$30.000 por 90 min')).toBeInTheDocument()
    })
  })

  describe('paso de cancha · costo (SCRUM-236)', () => {
    it('cancha con precio: total del partido y cuota entre los disponibles del día, hacia arriba a $100', async () => {
      const { user } = renderNew()
      await toVenueStep(user)
      expect(context()).toHaveTextContent('Los Pumas · 9 disponibles el martes')
      const option = (await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).closest('li') as HTMLElement
      // 20.000 × 1,5 = 30.000; entre 9 = 3.333 → $3.400.
      expect(within(option).getByText('$3.400 c/u')).toBeInTheDocument()
      expect(option.querySelector('.pzg-cost')).toHaveTextContent('$3.400 c/u entre los 9 del martes · $30.000 por 90 min')
      expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).toHaveAccessibleDescription(
        /\$3\.400 c\/u entre los 9 del martes · \$30\.000 por 90 min$/,
      )
    })

    it('cancha sin precio: sin costo', async () => {
      const { user } = renderNew()
      await toVenueStep(user)
      const option = (await screen.findByRole('radio', { name: 'Cancha Maipú' })).closest('li') as HTMLElement
      expect(option.querySelector('.pzg-cost')).toBeNull()
    })

    it('con la hora ya elegida, la cuota se reparte entre los que pueden a esa hora', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      fireEvent.click(document.getElementById('match-start-tab-tarde') as HTMLElement)
      const start = await screen.findByRole('radio', { name: '16:00' })
      await waitFor(() => expect(start).toBeEnabled())
      await user.click(start)
      expect(screen.getByText('A las 16:00 pueden 4. Te faltan 3.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await heading('¿En qué cancha?')
      const option = (await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).closest('li') as HTMLElement
      // 30.000 entre 4 = $7.500.
      expect(option.querySelector('.pzg-cost')).toHaveTextContent('$7.500 c/u entre los 4 del martes · $30.000 por 90 min')
    })
  })

  describe('paso de horario · disponibles (SCRUM-236)', () => {
    it('días con conteo y etiqueta contra el formato; horas con el conteo de su franja', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      expect(screen.getByRole('radio', { name: 'martes 4 de marzo, 9 disponibles, te sobran 2' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'domingo 2 de marzo, 5 disponibles, faltan 2' })).toBeInTheDocument()
      expect(screen.getByText('Los martes pueden 9 en la noche. Te sobran 2.')).toBeInTheDocument()
      const eight = await screen.findByRole('radio', { name: '20:00' })
      await waitFor(() => expect(eight).toBeEnabled())
      expect(eight.closest('label')?.querySelector('.pzl-chip__crew')).toHaveTextContent('pueden 9')
      await user.click(eight)
      expect(screen.getByText('A las 20:00 pueden 9. Te sobran 2.')).toBeInTheDocument()
      const steps = Array.from(document.querySelectorAll('.pzg-progress__step'))
      expect(steps.map((step) => step.hasAttribute('data-done'))).toEqual([true, true, true])
    })

    it('al cambiar de día a mano ya no se mueve solo', async () => {
      const { user } = renderNew()
      await toSlotStep(user)
      await user.click(dayInput('2031-03-02'))
      expect(dayInput('2031-03-02')).toBeChecked()
      expect(screen.getByText('Los domingos pueden 5 en la tarde. Te faltan 2.')).toBeInTheDocument()
    })
  })
})
