import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getCachedComunas, getComunas } from '../services/comunas'
import { createMatch, getMatch } from '../services/matches'
import { listRivals, listTeams, updateTeam } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { getVenue, getVenueOccupancy, listVenues } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { COMUNAS_FIXTURE, pickComuna } from '../test/comunas-fixtures'
import { makeMatchDetail, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { makeTeamDetail, secondTeamSummary, teamSummary } from '../test/teams-fixtures'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))
vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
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
  createMatch: vi.fn(),
  getMatch: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
// SCRUM-63: el horario se elige en Chile (marzo 2031 = UTC−3) y viaja en ISO UTC.
const DAY = '2031-03-15'
const START_ISO = '2031-03-15T21:00:00.000Z' // 18:00 en Chile
const END_ISO = '2031-03-15T22:30:00.000Z' // 19:30 (90 min por defecto)

function renderNew(path = '/partidos/nuevo') {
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

async function next(user: User) {
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

async function toRivalStep(user: User) {
  await screen.findByRole('radio', { name: 'Los Pumas' })
  await next(user)
  await screen.findByRole('heading', { name: /Paso 2 de 4: Rival/ })
}

async function toVenueStep(user: User) {
  await toRivalStep(user)
  await user.click(await screen.findByRole('radio', { name: 'Leones' }))
  await next(user)
  await screen.findByRole('heading', { name: /Paso 3 de 4/ })
}

/** Radio de un inicio de la grilla ("18:00"), ya con la ocupación cargada. */
async function slotRadio(time: string) {
  const radio = await screen.findByRole('radio', { name: time })
  await waitFor(() => expect(radio).toBeEnabled())
  return radio
}

async function pickSlot(user: User, day = DAY, time = '18:00') {
  fireEvent.change(screen.getByLabelText('Día'), { target: { value: day } })
  await user.click(await slotRadio(time))
}

async function toConfirmStep(user: User) {
  await toVenueStep(user)
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  await pickSlot(user)
  await next(user)
  await screen.findByRole('heading', { name: /Paso 4 de 4: Confirmar/ })
}


/**
 * SCRUM-83: el toast es un `role="status"`, pero no el único (el Spinner del detalle también
 * lo es mientras carga). Se busca el que tiene el texto, no "el" status de la página.
 */
async function findToast(text: string) {
  let toast: HTMLElement | undefined
  await waitFor(() => {
    toast = screen.getAllByRole('status').find((el) => el.textContent?.includes(text))
    expect(toast).toBeDefined()
  })
  return toast as HTMLElement
}

// SCRUM-115: reloj congelado (DAY cae en 2031, fuera del tope de 1 año respecto a la fecha real).
// 15:00 UTC = 12:00 del 1-mar-2031 en Chile, en cualquier zona del proceso.
const NOW = new Date('2031-03-01T15:00:00.000Z')

describe('/partidos/nuevo (propuesta en 4 pasos)', () => {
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

  it('sin equipos que capitanee: mensaje y enlace a crear equipo', async () => {
    vi.mocked(listTeams).mockResolvedValue([secondTeamSummary])
    renderNew()
    expect(await screen.findByText('Necesitas ser capitán de un equipo para proponer partidos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear equipo' })).toHaveAttribute('href', '/teams/new')
    expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
  })

  it('paso 1: solo equipos donde soy capitán; con uno solo queda preseleccionado', async () => {
    renderNew()
    const radio = await screen.findByRole('radio', { name: 'Los Pumas' })
    expect(radio).toBeChecked()
    expect(screen.queryByRole('radio', { name: 'Rápidos' })).not.toBeInTheDocument()
  })

  it('paso 1: ?teamId= preselecciona entre varios; sin elegir no avanza', async () => {
    const other: TeamSummary = { ...teamSummary, id: 'team-9', name: 'Tigres' }
    vi.mocked(listTeams).mockResolvedValue([teamSummary, other])
    renderNew('/partidos/nuevo?teamId=team-9')
    expect(await screen.findByRole('radio', { name: 'Tigres' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Los Pumas' })).not.toBeChecked()
  })

  it('paso 1 sin preselección: "Siguiente" pide elegir el equipo', async () => {
    vi.mocked(listTeams).mockResolvedValue([teamSummary, { ...teamSummary, id: 'team-9', name: 'Tigres' }])
    const { user } = renderNew()
    await screen.findByRole('radio', { name: 'Tigres' })
    await next(user)
    expect(screen.getByText('Elige el equipo que propone el partido')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Paso 1 de 4/ })).toBeInTheDocument()
  })

  it('equipo sin comunas: bloque con ComunaPicker, no avanza hasta guardarlas (PATCH comunaIds)', async () => {
    vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, comunas: [] }])
    vi.mocked(updateTeam).mockResolvedValue(makeTeamDetail({ comunas: [{ id: 'macul', nombre: 'Macul' }] }))
    const { user } = renderNew()

    expect(await screen.findByText('Completa las comunas de Los Pumas')).toBeInTheDocument()
    await next(user)
    expect(screen.getAllByText('Guarda las comunas del equipo para continuar').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /Paso 1 de 4/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
    expect(screen.getByText('Elige entre 1 y 5 comunas', { selector: '[role="alert"]' })).toBeInTheDocument()
    expect(updateTeam).not.toHaveBeenCalled()

    await pickComuna(user, 'Comunas del equipo', 'mac', 'Macul')
    await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
    expect(await screen.findByText('Comunas guardadas')).toBeInTheDocument()
    expect(updateTeam).toHaveBeenCalledWith('at-1', 'team-1', { comunaIds: ['macul'] })
    expect(screen.queryByText('Completa las comunas de Los Pumas')).not.toBeInTheDocument()

    await next(user)
    expect(await screen.findByRole('heading', { name: /Paso 2 de 4/ })).toBeInTheDocument()
  })

  it('error al guardar comunas: se muestra en el campo', async () => {
    vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, comunas: [] }])
    vi.mocked(updateTeam).mockRejectedValue(
      new ApiError('Datos de equipo inválidos', 400, [{ field: 'comunaIds', message: 'Comuna inexistente' }]),
    )
    const { user } = renderNew()
    await pickComuna(user, 'Comunas del equipo', 'mac', 'Macul')
    await user.click(screen.getByRole('button', { name: 'Guardar comunas del equipo' }))
    expect(await screen.findByText('Comuna inexistente')).toBeInTheDocument()
  })

  it('rivales con teamHasComunas=false: vuelve al paso 1 a pedir las comunas', async () => {
    vi.mocked(listRivals).mockResolvedValue(rivalsPage([], 0, 0, false))
    const { user } = renderNew()
    await toRivalStep(user).catch(() => undefined)
    expect(await screen.findByText('Completa las comunas de Los Pumas')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Paso 1 de 4/ })).toHaveFocus()
  })

  it('paso 2: lista de rivales con comunas en común, foco en el heading y selección única', async () => {
    const { user } = renderNew()
    await toRivalStep(user)
    expect(screen.getByRole('heading', { name: /Paso 2 de 4/ })).toHaveFocus()
    expect(listRivals).toHaveBeenCalledWith('at-1', 'team-1', { q: '', limit: 20, offset: 0 }, expect.anything())
    expect(await screen.findByText('1 comuna en común')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Comunas de Leones' })).toHaveTextContent('Ñuñoa')

    await next(user)
    expect(screen.getByText('Elige un equipo rival')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Cóndores' }))
    await user.click(screen.getByRole('radio', { name: 'Leones' }))
    expect(screen.getByRole('radio', { name: 'Leones' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Cóndores' })).not.toBeChecked()
    expect(screen.queryByText('Elige un equipo rival')).not.toBeInTheDocument()
  })

  it('buscador: 1 letra muestra la pista y no busca; ≥2 letras busca con debounce', async () => {
    const { user } = renderNew()
    await toRivalStep(user)
    await screen.findByRole('radio', { name: 'Leones' })
    vi.mocked(listRivals).mockClear()

    await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'L')
    expect(screen.getByText('Escribe al menos 2 letras')).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(listRivals).not.toHaveBeenCalled()

    vi.mocked(listRivals).mockResolvedValue(rivalsPage([]))
    await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'e')
    expect(await screen.findByText('No encontramos equipos de Fútbol con “Le”')).toBeInTheDocument()
    expect(listRivals).toHaveBeenCalledTimes(1)
    expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: 'Le', limit: 20, offset: 0 }, expect.anything())

    await user.clear(screen.getByLabelText('Buscar equipo por nombre'))
    expect(await screen.findByText('No encontramos equipos de Fútbol para proponer')).toBeInTheDocument()
    expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: '', limit: 20, offset: 0 }, expect.anything())
  })

  it('rivales: "Cargar más" pide el offset siguiente', async () => {
    vi.mocked(listRivals)
      .mockResolvedValueOnce(rivalsPage([makeRival('team-2', 'Leones', 1)], 2))
      .mockResolvedValueOnce(rivalsPage([makeRival('team-3', 'Cóndores')], 2, 1))
    const { user } = renderNew()
    await toRivalStep(user)
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
    expect(await screen.findByRole('radio', { name: 'Cóndores' })).toBeInTheDocument()
    expect(listRivals).toHaveBeenLastCalledWith('at-1', 'team-1', { q: '', limit: 20, offset: 1 }, expect.anything())
  })

  it('Enter en el buscador no envía el formulario', async () => {
    const { user } = renderNew()
    await toRivalStep(user)
    await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'Le{Enter}')
    expect(screen.getByRole('heading', { name: /Paso 2 de 4/ })).toBeInTheDocument()
    expect(createMatch).not.toHaveBeenCalled()
  })

  it('paso 3: canchas por equipo con badge "En tus comunas" y validaciones de horario', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    expect(listVenues).toHaveBeenCalledWith(
      { forTeamId: 'team-1', sport: 'futbol', limit: 10, offset: 0 },
      'at-1',
      expect.anything(),
    )
    const nunoa = (await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).closest('li') as HTMLElement
    expect(within(nunoa).getByText('En tus comunas')).toBeInTheDocument()
    const maipu = screen.getByRole('radio', { name: 'Cancha Maipú' }).closest('li') as HTMLElement
    expect(within(maipu).queryByText('En tus comunas')).not.toBeInTheDocument()

    await next(user)
    expect(screen.getByText('Elige una cancha')).toBeInTheDocument()
    expect(screen.getByText('Elige la hora de inicio')).toBeInTheDocument()
    expect(screen.getByText('Elige una cancha para ver sus horarios.')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Cancha Ñuñoa' }))
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '' } })
    expect(screen.getByText('Elige el día para ver los horarios.')).toBeInTheDocument()
    await next(user)
    expect(screen.getByText('Elige el día del partido')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Día')).toHaveFocus())

    await pickSlot(user)
    await next(user)
    expect(await screen.findByRole('heading', { name: /Paso 4 de 4/ })).toHaveFocus()
  })

  it('canchas: tolera un BE sin forTeamId (400 en ese campo → reintenta sin él, sin badge)', async () => {
    vi.mocked(listVenues).mockImplementation((params) =>
      params.forTeamId
        ? Promise.reject(new ApiError('Parámetros inválidos', 400, [{ field: 'forTeamId', message: 'x' }]))
        : Promise.resolve(venuesPage([makeVenue('v-1', 'Cancha Ñuñoa')])),
    )
    const { user } = renderNew()
    await toVenueStep(user)
    expect(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })).toBeInTheDocument()
    expect(screen.queryByText('En tus comunas')).not.toBeInTheDocument()
    expect(listVenues).toHaveBeenLastCalledWith({ sport: 'futbol', limit: 10, offset: 0 }, 'at-1', expect.anything())
  })

  it('Enter en los inputs del paso 3 no envía el formulario', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
    await pickSlot(user)
    fireEvent.submit(screen.getByLabelText('Día').closest('form') as HTMLFormElement)
    expect(screen.getByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
    expect(createMatch).not.toHaveBeenCalled()
  })

  it('paso 4: resumen y envío → navega al detalle con "Propuesta enviada"', async () => {
    vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
    const { user, router } = renderNew()
    await toConfirmStep(user)

    expect(screen.getByText('Fútbol')).toBeInTheDocument()
    expect(screen.getByText('sáb 15 mar · 18:00–19:30')).toBeInTheDocument()
    expect(screen.getByText('Cancha Ñuñoa · Ñuñoa, Santiago')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))

    expect(createMatch).toHaveBeenCalledWith('at-1', {
      sport: 'futbol',
      venueId: 'v-1',
      startAt: START_ISO,
      endAt: END_ISO,
      proposerTeamId: 'team-1',
      rivalTeamId: 'team-2',
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/partidos/m-new'))
    // replace: "Atrás" desde el detalle no vuelve al formulario ya enviado.
    expect(router.state.historyAction).toBe('REPLACE')
    expect(await findToast('Propuesta enviada')).toBeInTheDocument()
  })

  it('SCRUM-83: el toast "Propuesta enviada" se ve aunque el detalle siga cargando (dos role="status")', async () => {
    vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
    // El detalle no termina de cargar: su Spinner (role="status") convive con el toast.
    vi.mocked(getMatch).mockReturnValueOnce(new Promise(() => {}))
    const { user, router } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/partidos/m-new'))
    expect(await screen.findByRole('status', { name: /Cargando/ })).toBeInTheDocument()
    expect(await findToast('Propuesta enviada')).toBeInTheDocument()
  })

  it('400 startAt → vuelve al paso 3 con el error en el campo y foco en Inicio', async () => {
    vi.mocked(createMatch).mockRejectedValue(
      new ApiError('Datos de partido inválidos', 400, [
        { field: 'startAt', message: 'startAt debe ser una fecha ISO 8601 en el futuro' },
      ]),
    )
    const { user } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    expect(await screen.findByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
    // Review: el mensaje técnico del BE no llega a la UI; se usa el propio en español.
    expect(screen.getByText('El inicio debe ser en el futuro')).toBeInTheDocument()
    expect(screen.queryByText(/ISO 8601/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
  })

  it('SCRUM-115 / triage 05-11: el día tiene min = hoy y max = hoy + 365 d (en Chile)', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    const input = await screen.findByLabelText('Día')
    expect(input).toHaveAttribute('type', 'date')
    expect(input).toHaveAttribute('min', '2031-03-01')
    expect(input).toHaveAttribute('max', '2032-02-29')
    expect(input).toHaveValue('2031-03-01')
  })

  it('SCRUM-115 AC-2: inicio a más de 1 año → mensaje de horizonte, foco en Inicio y sin createMatch', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
    await pickSlot(user, '2032-03-01', '12:00')
    expect(screen.getByText('El partido debe ser dentro del próximo año')).toBeInTheDocument()
    expect(screen.queryByText('El inicio debe ser en el futuro')).not.toBeInTheDocument()
    await next(user)
    expect(screen.getByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
    expect(createMatch).not.toHaveBeenCalled()
  })

  it('SCRUM-115 AC-4: 400 de horizonte del BE (reloj del cliente desfasado) muestra el mensaje de horizonte', async () => {
    vi.mocked(createMatch).mockRejectedValue(
      new ApiError('Datos de partido inválidos', 400, [
        { field: 'startAt', message: 'startAt no puede superar 1 año desde hoy' },
      ]),
    )
    const { user } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    expect(await screen.findByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
    expect(screen.getByText('El partido debe ser dentro del próximo año')).toBeInTheDocument()
    expect(screen.queryByText('El inicio debe ser en el futuro')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
  })

  it('400 rivalTeamId → vuelve al paso 2 con el error', async () => {
    vi.mocked(createMatch).mockRejectedValue(
      new ApiError('Datos de partido inválidos', 400, [
        { field: 'rivalTeamId', message: 'No puedes proponer un partido a un equipo que capitaneas' },
      ]),
    )
    const { user } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    expect(await screen.findByRole('heading', { name: /Paso 2 de 4/ })).toHaveFocus()
    expect(await screen.findByText('No puedes proponer un partido a un equipo que capitaneas')).toBeInTheDocument()
  })

  it('400 sport → banner general en el paso 4', async () => {
    vi.mocked(createMatch).mockRejectedValue(
      new ApiError('Datos de partido inválidos', 400, [
        { field: 'sport', message: 'El deporte debe coincidir con el de ambos equipos y estar admitido por la cancha' },
      ]),
    )
    const { user } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El deporte debe coincidir')
    expect(screen.getByRole('heading', { name: /Paso 4 de 4/ })).toBeInTheDocument()
  })

  it('403/404 → banner con el mensaje del BE', async () => {
    vi.mocked(createMatch).mockRejectedValue(new ApiError('Solo el capitán puede proponer partidos', 403))
    const { user } = renderNew()
    await toConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo el capitán puede proponer partidos')
    expect(screen.getByRole('button', { name: 'Enviar propuesta' })).toBeEnabled()
  })

  it('"Atrás" vuelve al paso anterior conservando la selección; cambiar de equipo limpia rival', async () => {
    vi.mocked(listTeams).mockResolvedValue([teamSummary, { ...teamSummary, id: 'team-9', name: 'Tigres' }])
    const { user } = renderNew('/partidos/nuevo?teamId=team-1')
    await toVenueStep(user)
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByRole('radio', { name: 'Leones' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    await user.click(screen.getByRole('radio', { name: 'Tigres' }))
    await next(user)
    expect(await screen.findByRole('radio', { name: 'Leones' })).not.toBeChecked()
  })

  it('error al cargar equipos → Reintentar', async () => {
    vi.mocked(listTeams).mockRejectedValueOnce(new ApiError('Error interno', 500))
    const { user } = renderNew()
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('radio', { name: 'Los Pumas' })).toBeChecked()
  })

  describe('review', () => {
    it('el rival elegido sigue visible y marcado aunque la búsqueda ya no lo traiga', async () => {
      const { user } = renderNew()
      await toRivalStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Leones' }))
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-3', 'Cóndores')]))
      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'Có')
      expect(await screen.findByText('Elegido (no aparece en esta búsqueda)')).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Leones' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Cóndores' })).not.toBeChecked()
    })

    it('al volver con "Atrás" desde el paso 3 el rival sigue marcado aunque la 1.ª página no lo traiga', async () => {
      const { user } = renderNew()
      await toVenueStep(user)
      vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-3', 'Cóndores')], 30))
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      expect(await screen.findByRole('radio', { name: 'Cóndores' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Leones' })).toBeChecked()
    })

    it('la cancha elegida sigue visible y marcada tras "Atrás" y "Siguiente"', async () => {
      const { user } = renderNew()
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      vi.mocked(listVenues).mockResolvedValue(venuesPage([makeVenue('v-2', 'Cancha Maipú', false)], 15))
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await next(user)
      expect(await screen.findByRole('radio', { name: 'Cancha Maipú' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).toBeChecked()
      expect(screen.getByText('Elegida')).toBeInTheDocument()
    })

    it('con 1 letra se ocultan los resultados anteriores y solo queda la pista', async () => {
      const { user } = renderNew()
      await toRivalStep(user)
      await screen.findByRole('radio', { name: 'Leones' })
      await user.type(screen.getByLabelText('Buscar equipo por nombre'), 'x')
      expect(screen.getByText('Escribe al menos 2 letras')).toBeInTheDocument()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
      expect(screen.queryByText(/No encontramos/)).not.toBeInTheDocument()
    })

    it('si el inicio pasó mientras estaba en el resumen, no envía y vuelve al paso 3', async () => {
      const { user } = renderNew()
      await toConfirmStep(user)
      vi.useFakeTimers({ toFake: ['Date'] })
      try {
        vi.setSystemTime(new Date('2031-03-16T12:00:00.000Z'))
        await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
        expect(createMatch).not.toHaveBeenCalled()
        expect(await screen.findByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
        expect(screen.getByText('El inicio debe ser en el futuro')).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('group', { name: 'Inicio' })).toHaveFocus())
      } finally {
        vi.useRealTimers()
      }
    })

    it('"Registrar cancha" (sin canchas) se abre en otra pestaña para no perder el avance', async () => {
      vi.mocked(listVenues).mockResolvedValue(venuesPage([]))
      const { user } = renderNew()
      await toVenueStep(user)
      const link = await screen.findByRole('link', { name: /Registrar cancha/ })
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
      expect(link).toHaveTextContent('se abre en otra pestaña')
    })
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

    it('la cancha queda preseleccionada en el paso 3 aunque no esté en la primera página', async () => {
      vi.mocked(getVenue).mockResolvedValue(presetVenue())
      const { user } = renderNew('/partidos/nuevo?teamId=team-1&venueId=v-9')
      await toVenueStep(user)
      expect(getVenue).toHaveBeenCalledWith('v-9', 'at-1', expect.anything())
      expect(await screen.findByRole('radio', { name: 'Cancha Macul' })).toBeChecked()
      await pickSlot(user)
      await next(user)
      expect(await screen.findByRole('heading', { name: /Paso 4 de 4: Confirmar/ })).toBeInTheDocument()
      expect(screen.getByText(/Cancha Macul ·/)).toBeInTheDocument()
    })

    it('si la cancha está en la lista, ese radio queda marcado', async () => {
      vi.mocked(getVenue).mockResolvedValue(presetVenue({ id: 'v-2', name: 'Cancha Maipú' }))
      const { user } = renderNew('/partidos/nuevo?venueId=v-2')
      await toVenueStep(user)
      expect(await screen.findByRole('radio', { name: 'Cancha Maipú' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).not.toBeChecked()
    })

    it('cancha de otro deporte: no se preselecciona', async () => {
      vi.mocked(getVenue).mockResolvedValue(presetVenue({ sports: ['basquetbol'] }))
      const { user } = renderNew('/partidos/nuevo?venueId=v-9')
      await toVenueStep(user)
      await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })
      expect(screen.queryByRole('radio', { name: 'Cancha Macul' })).not.toBeInTheDocument()
      const venueRadios = within(screen.getByRole('region', { name: 'Cancha' })).getAllByRole('radio')
      expect(venueRadios.every((r) => !(r as HTMLInputElement).checked)).toBe(true)
    })

    it('cancha archivada: no se preselecciona', async () => {
      vi.mocked(getVenue).mockResolvedValueOnce(presetVenue({ archived: true }))
      const first = renderNew('/partidos/nuevo?venueId=v-9')
      await toVenueStep(first.user)
      await screen.findByRole('radio', { name: 'Cancha Ñuñoa' })
      expect(screen.queryByRole('radio', { name: 'Cancha Macul' })).not.toBeInTheDocument()
    })

    it('un error al leer la cancha se ignora y el paso 3 funciona normal', async () => {
      vi.mocked(getVenue).mockRejectedValue(new ApiError('No encontrado', 404))
      const { user } = renderNew('/partidos/nuevo?venueId=v-404')
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      expect(screen.getByRole('radio', { name: 'Cancha Ñuñoa' })).toBeChecked()
    })
  })

  describe('SCRUM-63 · horario en bloques con la ocupación de la cancha', () => {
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
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      fireEvent.change(screen.getByLabelText('Día'), { target: { value: day } })
      await slotRadio('12:00')
    }

    function isOff(time: string): boolean {
      return screen.getByRole('radio', { name: time }).getAttribute('aria-disabled') === 'true'
    }

    async function chooseDuration(user: User, label: '1 h' | '1 h 30' | '2 h') {
      await user.click(screen.getByRole('radio', { name: label }))
    }

    it('AC-01: inicios solo en :00 y :30, duración 60/90/120 (90 por defecto) y payload ISO UTC', async () => {
      vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
      const { user } = renderNew()
      await toGrid(user)

      const durations = within(screen.getByRole('group', { name: 'Duración' })).getAllByRole('radio')
      expect(durations.map((radio) => radio.closest('label')?.textContent)).toEqual(['1 h', '1 h 30', '2 h'])
      expect(screen.getByRole('radio', { name: '1 h 30' })).toBeChecked()
      const starts = within(screen.getByRole('group', { name: 'Inicio' }))
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent ?? '')
      expect(starts.length).toBeGreaterThan(0)
      expect(starts.every((label) => /^\d{2}:(00|30)$/.test(label))).toBe(true)

      await chooseDuration(user, '2 h')
      await user.click(await slotRadio('18:00'))
      await next(user)
      expect(await screen.findByText('sáb 15 mar · 18:00–20:00')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
      expect(createMatch).toHaveBeenCalledWith('at-1', expect.objectContaining({
        startAt: '2031-03-15T21:00:00.000Z',
        endAt: '2031-03-15T23:00:00.000Z',
      }))
    })

    it('pide la ocupación con from = día elegido y days=2, una vez por cancha/día', async () => {
      const { user } = renderNew()
      await toGrid(user)
      expect(getVenueOccupancy).toHaveBeenLastCalledWith('at-1', 'v-1', { from: DAY, days: 2 }, expect.any(AbortSignal))
      const calls = vi.mocked(getVenueOccupancy).mock.calls.length
      await chooseDuration(user, '1 h')
      await user.click(await slotRadio('18:00'))
      expect(getVenueOccupancy).toHaveBeenCalledTimes(calls)
      await user.click(screen.getByRole('radio', { name: 'Cancha Maipú' }))
      await waitFor(() =>
        expect(getVenueOccupancy).toHaveBeenLastCalledWith('at-1', 'v-2', { from: DAY, days: 2 }, expect.any(AbortSignal)),
      )
    })

    it('AC-02: con un confirmado 19:00–20:00 los inicios que se cruzan quedan deshabilitados según la duración', async () => {
      occupancyWith([BLOCK])
      const { user } = renderNew()
      await toGrid(user)
      expect(within(screen.getByRole('list', { name: 'Horarios ocupados' })).getByText('Ocupado 19:00–20:00')).toBeInTheDocument()

      await chooseDuration(user, '1 h')
      expect(['18:30', '19:00', '19:30'].every(isOff)).toBe(true)
      expect(isOff('18:00') || isOff('20:00')).toBe(false)
      expect(screen.getByRole('radio', { name: '19:00' })).toHaveAccessibleDescription('Ocupado 19:00–20:00')

      await chooseDuration(user, '1 h 30')
      expect(['18:00', '18:30', '19:00', '19:30'].every(isOff)).toBe(true)
      expect(isOff('17:30') || isOff('20:00')).toBe(false)

      await chooseDuration(user, '2 h')
      expect(['17:30', '18:00', '18:30', '19:00', '19:30'].every(isOff)).toBe(true)
      expect(isOff('17:00') || isOff('20:00')).toBe(false)

      // Un chip deshabilitado no se puede elegir.
      await user.click(screen.getByRole('radio', { name: '19:00' }))
      expect(screen.getByRole('radio', { name: '19:00' })).not.toBeChecked()
    })

    it('AC-02: si al cambiar la duración el inicio elegido choca, se deselecciona con error de campo', async () => {
      occupancyWith([BLOCK])
      const { user } = renderNew()
      await toGrid(user)
      await chooseDuration(user, '1 h')
      await user.click(await slotRadio('17:30'))
      expect(screen.getByRole('radio', { name: '17:30' })).toBeChecked()

      await chooseDuration(user, '2 h')
      expect(screen.getByRole('radio', { name: '17:30' })).not.toBeChecked()
      expect(screen.getByText('Elige otro horario: ese se cruza con un partido confirmado')).toBeInTheDocument()
      await next(user)
      expect(screen.getByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
      expect(createMatch).not.toHaveBeenCalled()

      await user.click(screen.getByRole('radio', { name: '20:00' }))
      expect(screen.queryByText('Elige otro horario: ese se cruza con un partido confirmado')).not.toBeInTheDocument()
    })

    it('AC-03: un confirmado del día siguiente 00:00–01:00 deshabilita 23:30 con 60 min', async () => {
      occupancyWith([{ startAt: '2031-03-16T03:00:00.000Z', endAt: '2031-03-16T04:00:00.000Z' }])
      const { user } = renderNew()
      await toGrid(user)
      await chooseDuration(user, '1 h')
      expect(isOff('23:30')).toBe(true)
      expect(screen.getByRole('radio', { name: '23:30' })).toHaveAccessibleDescription('Ocupado 00:00–01:00')
      expect(isOff('23:00')).toBe(false)
      // El bloque es del día siguiente: este día no tiene partidos confirmados.
      expect(screen.getByText('La cancha no tiene partidos confirmados este día')).toBeInTheDocument()
    })

    it('inicios de hoy que ya pasaron: deshabilitados con "Ya pasó"', async () => {
      const { user } = renderNew()
      await toGrid(user, '2031-03-01')
      expect(isOff('12:00')).toBe(true)
      expect(screen.getByRole('radio', { name: '11:30' })).toHaveAccessibleDescription('Ya pasó')
      expect(isOff('12:30')).toBe(false)
    })

    it('AC-04: 409 al proponer → paso 3 con el mensaje, ocupación recargada y foco en el encabezado', async () => {
      vi.mocked(createMatch).mockRejectedValue(new ApiError('La cancha ya tiene un partido confirmado en ese horario', 409))
      const { user } = renderNew()
      await toConfirmStep(user)
      const before = vi.mocked(getVenueOccupancy).mock.calls.length
      occupancyWith([{ startAt: START_ISO, endAt: END_ISO }])

      await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))

      const heading = await screen.findByRole('heading', { name: /Paso 3 de 4: Cancha y horario/ })
      expect(
        screen.getAllByRole('alert').some((el) => el.textContent?.includes('La cancha ya tiene un partido confirmado en ese horario')),
      ).toBe(true)
      await waitFor(() => expect(heading).toHaveFocus())
      await waitFor(() => expect(vi.mocked(getVenueOccupancy).mock.calls.length).toBeGreaterThan(before))
      // Con la ocupación nueva el inicio elegido queda tomado y deseleccionado.
      await waitFor(() => expect(isOff('18:00')).toBe(true))
      expect(screen.getByRole('radio', { name: '18:00' })).not.toBeChecked()
      expect(screen.getByText('Elige otro horario: ese se cruza con un partido confirmado')).toBeInTheDocument()
    })

    it('AC-08: cargando → spinner y chips inactivos; error → banner con Reintentar y chips habilitados', async () => {
      let rejectFirst: (reason: unknown) => void = () => undefined
      vi.mocked(getVenueOccupancy).mockImplementationOnce(
        () => new Promise((_resolve, reject) => {
          rejectFirst = reject
        }),
      )
      const { user } = renderNew()
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))

      expect(await screen.findByRole('status', { name: 'Cargando horarios…' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: '18:00' })).toBeDisabled()

      rejectFirst(new ApiError('Error interno', 500))
      expect(await screen.findByText(/No pudimos ver la ocupación de la cancha/)).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: '18:00' })).toBeEnabled()

      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByText('La cancha no tiene partidos confirmados este día')).toBeInTheDocument()
      expect(screen.queryByText(/No pudimos ver la ocupación/)).not.toBeInTheDocument()
    })

    it('401 en la ocupación cierra la sesión', async () => {
      vi.mocked(getVenueOccupancy).mockRejectedValue(new ApiError('Sesión inválida', 401))
      const { user, logout } = renderNew()
      await toVenueStep(user)
      await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('AC-08: la madrugada está colapsada y se abre con "Ver madrugada"', async () => {
      const { user } = renderNew()
      await toGrid(user)
      expect(screen.queryByRole('radio', { name: '00:00' })).not.toBeInTheDocument()
      expect(screen.getByText('Mañana')).toBeInTheDocument()
      expect(screen.getByText('Tarde')).toBeInTheDocument()
      expect(screen.getByText('Noche')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver madrugada' }))
      expect(screen.getByRole('radio', { name: '00:00' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: '05:30' })).toBeInTheDocument()
    })

    it('AC-08: las flechas mueven la selección dentro de la grilla y de la duración', async () => {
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

    it('cambiar de día limpia el inicio elegido', async () => {
      const { user } = renderNew()
      await toGrid(user)
      await user.click(await slotRadio('18:00'))
      fireEvent.change(screen.getByLabelText('Día'), { target: { value: '2031-03-16' } })
      expect(await slotRadio('18:00')).not.toBeChecked()
    })

    it('400 legibles del BE en startAt/endAt se muestran tal cual (endAt va a Duración)', async () => {
      vi.mocked(createMatch).mockRejectedValue(
        new ApiError('Datos de partido inválidos', 400, [
          { field: 'endAt', message: 'La duración debe ser de 60, 90 o 120 minutos' },
        ]),
      )
      const { user } = renderNew()
      await toConfirmStep(user)
      await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
      expect(await screen.findByText('La duración debe ser de 60, 90 o 120 minutos')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('group', { name: 'Duración' })).toHaveFocus())
    })

    it('400 técnico en endAt se reemplaza por un mensaje propio', async () => {
      vi.mocked(createMatch).mockRejectedValue(
        new ApiError('Datos de partido inválidos', 400, [{ field: 'endAt', message: 'endAt debe ser posterior a startAt' }]),
      )
      const { user } = renderNew()
      await toConfirmStep(user)
      await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
      expect(await screen.findByText('El fin debe ser posterior al inicio')).toBeInTheDocument()
    })
  })
})
