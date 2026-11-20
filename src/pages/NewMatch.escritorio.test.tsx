import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import {
  CALLUP_LATER_LABEL,
  CALLUP_NOW_LABEL,
  CALLUP_PICK_HOUR_TEXT,
  DESK_MESSAGE_TITLE,
  DESK_TITLE,
  MESSAGE_LABEL,
  PLAN_BOOKING_TEXT,
  PLAN_EMPTY_TEXT,
  PLAN_LATER_TEXT,
  PLAN_NOTE,
  PLAN_TITLE,
  SEND_LABEL,
} from '../features/gestion/convocar'
import { MATCH_START_ID } from '../components/MatchSlotPicker'
import { routes } from '../router'
import { WIDE_QUERY } from './NewMatch'
import { ApiError } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { saveCallup } from '../services/callup'
import { getCachedComunas, getComunas } from '../services/comunas'
import { createMatch, getHeadToHead, listMatches } from '../services/matches'
import { getTeam, listRivals, listTeams } from '../services/teams'
import type { MemberView, TeamSummary } from '../services/teams'
import { getVenueOccupancy, listVenues } from '../services/venues'
import { makeTeamAvailability } from '../test/availability-fixtures'
import { COMUNAS_FIXTURE } from '../test/comunas-fixtures'
import { makeMatchDetail, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { captainMember, makeTeamDetail, teamSummary } from '../test/teams-fixtures'

/*
 * SCRUM-240 · Escritorio (≥ 1024 px): "Lanzar desafío" en una sola página, con los pasos como
 * secciones y el plan del partido con "Enviar desafío" fijo al costado. El flujo por pasos (bajo
 * 1024 px) sigue en NewMatch.test.tsx y NewMatch.convocar.test.tsx. Mismo tope de tiempo (runner lento).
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
  getTeam: vi.fn(),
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
vi.mock('../services/callup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/callup')>()),
  saveCallup: vi.fn(),
}))

// 12:00 del sábado 1-mar-2031 en Chile: el martes es 4-mar (día 2 de la semana).
const NOW = new Date('2031-03-01T15:00:00.000Z')
const f5: TeamSummary = { ...teamSummary, format: 'f5' }

function member(userId: string, name: string): MemberView {
  return { userId, role: 'jugador', joinedAt: '2026-10-05T00:00:00.000Z', user: { id: userId, email: `${userId}@example.com`, name } }
}
const PLAYERS = [
  member('usr-2', 'Beto'),
  member('usr-3', 'Caro'),
  member('usr-4', 'Dani'),
  member('usr-5', 'Eli'),
  member('usr-6', 'Fede'),
  member('usr-7', 'Gabi'),
]
// Plantel de 7: Ana (capitana) + 6. El martes en la noche pueden todos menos Gabi.
const ROSTER = makeTeamDetail({ format: 'f5', members: [...PLAYERS.slice(0, 2), captainMember, ...PLAYERS.slice(2)] })
const CAN_TUESDAY_NIGHT = [captainMember, ...PLAYERS.slice(0, 5)].map((item) => ({ userId: item.userId, name: item.user.name }))
const AVAILABILITY = makeTeamAvailability(
  { '2-tarde': 3 },
  { membersTotal: 7, membersAnswered: 6 },
  { '2-noche': CAN_TUESDAY_NIGHT },
)

type User = ReturnType<typeof userEvent.setup>

function renderNew() {
  const router = createMemoryRouter(routes, { initialEntries: ['/partidos/nuevo'] })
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

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const section = (name: string) => screen.getByRole('heading', { level: 2, name })
const aside = () => screen.getByRole('complementary', { name: PLAN_TITLE })
const sendButton = () => within(aside()).getByRole('button', { name: SEND_LABEL })
const ficha = (name: RegExp) => screen.getByRole('button', { name })

/** Valor de una fila del plan del costado; `null` si no está. */
function planRow(label: string): string | null {
  const term = within(aside()).queryByText(label)
  return term === null ? null : (term.nextElementSibling?.textContent ?? null)
}

async function pickRival(user: User) {
  await user.click(await screen.findByRole('radio', { name: 'Leones' }))
}

async function pickVenue(user: User) {
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
}

async function pickEight(user: User) {
  const eight = await screen.findByRole('radio', { name: '20:00' })
  await waitFor(() => expect(eight).toBeEnabled())
  await user.click(eight)
}

/** Página completa: rival, cancha y martes a las 20:00. */
async function fillAll(user: User) {
  await heading(DESK_TITLE)
  await pickRival(user)
  await pickVenue(user)
  await pickEight(user)
}

describe('/partidos/nuevo · escritorio en una sola página (SCRUM-240)', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.resetAllMocks()
    // Pantalla ancha: solo coincide la consulta de ancho mínimo (no "reducir movimiento" ni alto corto).
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === WIDE_QUERY,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    vi.mocked(getCachedComunas).mockReturnValue(null)
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(listTeams).mockResolvedValue([f5])
    vi.mocked(getTeam).mockResolvedValue(ROSTER)
    vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-2', 'Leones', 2)]))
    vi.mocked(listVenues).mockResolvedValue(
      venuesPage([{ ...makeVenue('v-1', 'Cancha Ñuñoa', true), price: { perHour: 20_000, format: null, note: null } }]),
    )
    vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
      venueId,
      from,
      days,
      blocks: [],
    }))
    vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })
    vi.mocked(listMatches).mockResolvedValue({ matches: [], total: 0, limit: 50, offset: 0 })
    vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-1' }))
    vi.mocked(saveCallup).mockResolvedValue({} as Awaited<ReturnType<typeof saveCallup>>)
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    vi.useRealTimers()
  })

  it('todos los pasos como secciones de una página, sin "Siguiente" ni progreso, y el plan al costado', async () => {
    renderNew()
    await heading(DESK_TITLE)
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: '¿Quiénes van el martes?' })).toBeInTheDocument())
    const titles = screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent)
    expect(titles).toEqual([
      '¿A quién desafías?',
      '¿En qué cancha?',
      '¿Cuándo se juega?',
      '¿Quiénes van el martes?',
      DESK_MESSAGE_TITLE,
      PLAN_TITLE,
    ])
    expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Atrás' })).not.toBeInTheDocument()
    expect(document.querySelector('.pzg-progress')).toBeNull()
    expect(document.querySelector('.pzc-dock')).toBeNull()
    expect(screen.queryByText(/^Paso \d/)).not.toBeInTheDocument()
    expect(document.querySelector('.pzg-context')).toHaveTextContent('Los Pumas · 6 disponibles el martes')
    // Columna fija: cartel, plan, nota y el único botón azul (no es submit: Enter en un campo no envía).
    expect(within(aside()).getByTestId('cartel')).toBeInTheDocument()
    expect(within(aside()).getByText(PLAN_NOTE)).toBeInTheDocument()
    expect(sendButton()).toHaveAttribute('type', 'button')
    expect(sendButton()).toHaveClass('pzc-cta')
    expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)
    expect(screen.queryByTestId('cartel-mini')).not.toBeInTheDocument()
  })

  it('"Enviar desafío" valida en orden y lleva a la primera sección que falta', async () => {
    const { user } = renderNew()
    await heading(DESK_TITLE)
    await screen.findByRole('radio', { name: 'Leones' })
    await user.click(sendButton())
    expect(await screen.findByText('Elige un equipo rival')).toBeInTheDocument()
    await waitFor(() => expect(section('¿A quién desafías?')).toHaveFocus())

    await pickRival(user)
    await user.click(sendButton())
    expect(await screen.findByText('Elige una cancha')).toBeInTheDocument()
    await waitFor(() => expect(section('¿En qué cancha?')).toHaveFocus())

    await pickVenue(user)
    await user.click(sendButton())
    // El resumen del horario ya decía "Elige la hora de inicio"; ahora además va como error del campo.
    await waitFor(() => expect(screen.getAllByText('Elige la hora de inicio')).toHaveLength(2))
    await waitFor(() => expect(document.getElementById(MATCH_START_ID)).toHaveFocus())
    expect(createMatch).not.toHaveBeenCalled()
  })

  it('el plan del costado sigue lo elegido: convocatoria sugerida al fijar la hora y cuota entre los convocados', async () => {
    const { user } = renderNew()
    await heading(DESK_TITLE)
    // Sin hora todavía no se sabe quién puede: lo dice así, sin culpar al plantel.
    expect(await screen.findByText(new RegExp(`^${CALLUP_PICK_HOUR_TEXT}`))).toBeInTheDocument()
    expect(planRow('Convocatoria')).toBe(PLAN_EMPTY_TEXT)
    expect(planRow('Reserva')).toBe(PLAN_BOOKING_TEXT)
    expect(planRow('Cuota')).toBeNull()
    expect(planRow('Aviso al equipo')).toBeNull()

    await pickRival(user)
    await pickVenue(user)
    expect(planRow('Cuota')).toBe('$5.000 c/u entre los 6 del martes · $30.000 en total')
    await pickEight(user)
    expect(screen.getByText('5 de 5 titulares · 1 en banca')).toBeInTheDocument()
    expect(planRow('Convocatoria')).toBe('5 titulares y 1 en banca')
    expect(planRow('Aviso al equipo')).toBe('Les avisamos a los 6 cuando el rival acepte')

    await user.click(ficha(/^Fede, en la banca/))
    expect(planRow('Convocatoria')).toBe('5 titulares')
    expect(planRow('Cuota')).toBe('$6.000 c/u entre los 5 convocados · $30.000 en total')
  })

  it('envía desde el costado con el mensaje y la convocatoria que está a la vista', async () => {
    const { user } = renderNew()
    await fillAll(user)
    await user.type(screen.getByRole('textbox', { name: MESSAGE_LABEL }), '¿Jugamos?')
    await user.click(sendButton())
    await heading('Desafío enviado a Leones.')
    expect(createMatch).toHaveBeenCalledWith(
      'at-1',
      expect.objectContaining({ proposerTeamId: 'team-1', rivalTeamId: 'team-2', venueId: 'v-1', message: '¿Jugamos?' }),
    )
    expect(saveCallup).toHaveBeenCalledWith('at-1', 'm-1', expect.any(Array), 'team-1')
    expect(vi.mocked(saveCallup).mock.calls[0][2]).toHaveLength(6)
    expect(screen.getByText('Convocatoria guardada. Les avisamos a los 6 cuando Leones acepte.')).toBeInTheDocument()
  })

  it('"Convocar después" pliega la sección y se puede retomar; así el desafío sale sin convocatoria', async () => {
    const { user } = renderNew()
    await fillAll(user)
    await user.click(screen.getByRole('button', { name: CALLUP_LATER_LABEL }))
    expect(screen.queryByRole('button', { name: /^Ana, capitán/ })).not.toBeInTheDocument()
    expect(planRow('Convocatoria')).toBe(PLAN_LATER_TEXT)
    expect(planRow('Aviso al equipo')).toBeNull()

    await user.click(screen.getByRole('button', { name: CALLUP_NOW_LABEL }))
    expect(ficha(/^Ana, capitán, titular/)).toBeInTheDocument()
    expect(planRow('Convocatoria')).toBe('5 titulares y 1 en banca')

    await user.click(screen.getByRole('button', { name: CALLUP_LATER_LABEL }))
    await user.click(sendButton())
    await heading('Desafío enviado a Leones.')
    expect(saveCallup).not.toHaveBeenCalled()
  })

  it('Enter en un campo (submit implícito del formulario) no envía el desafío', async () => {
    const { user } = renderNew()
    await fillAll(user)
    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await user.type(screen.getByRole('textbox', { name: MESSAGE_LABEL }), 'hola')
    expect(createMatch).not.toHaveBeenCalled()
  })

  it('un error del servidor vuelve a la sección del campo, con el foco en su título', async () => {
    vi.mocked(createMatch).mockRejectedValue(
      new ApiError('Datos de partido inválidos', 400, [{ field: 'rivalTeamId', message: 'x' }]),
    )
    const { user } = renderNew()
    await fillAll(user)
    await user.click(sendButton())
    expect(
      await screen.findByText('No puedes proponer un partido a un equipo que capitaneas. Elige otro rival.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(section('¿A quién desafías?')).toHaveFocus())
    expect(sendButton()).toBeEnabled()
  })

  it('mientras cargan los equipos la sección ya tiene el ancho de la página', async () => {
    vi.mocked(listTeams).mockReturnValue(new Promise(() => {}))
    renderNew()
    const status = await screen.findByText('Cargando tus equipos')
    expect(status.closest('section')).toHaveClass('pzc-detail')
    expect(status.closest('section')).not.toHaveClass('pzc-detail--narrow')
  })

  it('las secciones aparecen en orden a medida que se resuelve lo que va arriba, sin correr la página', async () => {
    let rivalsArrive: (page: ReturnType<typeof rivalsPage>) => void = () => undefined
    let venuesArrive: (page: ReturnType<typeof venuesPage>) => void = () => undefined
    vi.mocked(listRivals).mockReturnValue(new Promise((resolve) => (rivalsArrive = resolve)))
    vi.mocked(listVenues).mockReturnValue(new Promise((resolve) => (venuesArrive = resolve)))
    const titles = () => screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent)
    renderNew()
    await heading(DESK_TITLE)
    // El costado (cartel, plan y botón) está desde el inicio; abajo solo el rival mientras carga.
    expect(titles()).toEqual(['¿A quién desafías?', PLAN_TITLE])
    expect(sendButton()).toBeInTheDocument()

    rivalsArrive(rivalsPage([makeRival('team-2', 'Leones', 2)]))
    await waitFor(() => expect(titles()).toEqual(['¿A quién desafías?', '¿En qué cancha?', PLAN_TITLE]))

    venuesArrive(venuesPage([makeVenue('v-1', 'Cancha Ñuñoa', true)]))
    await waitFor(() => expect(titles()).toHaveLength(6))
  })

  it('si la disponibilidad o el plantel fallan, la página igual se arma (sin convocatoria)', async () => {
    vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('caído', 500))
    vi.mocked(getTeam).mockRejectedValue(new ApiError('caído', 500))
    renderNew()
    await heading(DESK_TITLE)
    await waitFor(() => expect(section(DESK_MESSAGE_TITLE)).toBeInTheDocument())
    expect(section('¿Cuándo se juega?')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: /^¿Quiénes van/ })).not.toBeInTheDocument()
  })

  it('equipo de una sola persona: sin sección de convocatoria ni su fila en el plan', async () => {
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail({ members: [captainMember] }))
    renderNew()
    await heading(DESK_TITLE)
    await screen.findByRole('radio', { name: 'Leones' })
    expect(screen.queryByRole('heading', { level: 2, name: /^¿Quiénes van/ })).not.toBeInTheDocument()
    expect(planRow('Convocatoria')).toBeNull()
    expect(planRow('Reserva')).toBe(PLAN_BOOKING_TEXT)
  })
})
