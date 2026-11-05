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
import { getVenue, listVenues } from '../services/venues'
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
}))
vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  createMatch: vi.fn(),
  getMatch: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
const START = '2031-03-15T18:00'
const END = '2031-03-15T19:30'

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

async function toConfirmStep(user: User) {
  await toVenueStep(user)
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: START } })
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

// SCRUM-115: reloj congelado (START cae en 2031, fuera del tope de 1 año respecto a la fecha real).
const NOW = new Date(2031, 2, 1, 12, 0)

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
    expect(screen.getByText('Elige la fecha y hora de inicio')).toBeInTheDocument()
    expect(screen.getByText('Elige la fecha y hora de fin')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Cancha Ñuñoa' }))
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2020-01-01T10:00' } })
    expect(screen.getByText('El inicio debe ser en el futuro')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: START } })
    // Con el fin vacío se sugiere +90 minutos.
    expect(screen.getByLabelText('Fin')).toHaveValue(END)
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2031-03-15T17:00' } })
    expect(screen.getByText('El fin debe ser posterior al inicio')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2031-03-15T18:10' } })
    expect(screen.getByText('La duración debe ser entre 15 minutos y 6 horas')).toBeInTheDocument()
    await next(user)
    expect(screen.getByLabelText('Fin')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: END } })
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
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: START } })
    fireEvent.submit(screen.getByLabelText('Inicio').closest('form') as HTMLFormElement)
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
      startAt: new Date(START).toISOString(),
      endAt: new Date(END).toISOString(),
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
    await waitFor(() => expect(screen.getByLabelText('Inicio')).toHaveFocus())
  })

  it('SCRUM-115 AC-1: #match-start tiene max = hoy + 365 d junto a su min', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    const input = await screen.findByLabelText('Inicio')
    expect(input).toHaveAttribute('min', '2031-03-01T12:00')
    expect(input).toHaveAttribute('max', '2032-02-29T12:00')
  })

  it('SCRUM-115 AC-2: inicio a hoy + 366 d → mensaje de horizonte, foco en Inicio y sin createMatch', async () => {
    const { user } = renderNew()
    await toVenueStep(user)
    await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2032-03-01T12:00' } })
    expect(screen.getByText('El partido debe ser dentro del próximo año')).toBeInTheDocument()
    expect(screen.queryByText('El inicio debe ser en el futuro')).not.toBeInTheDocument()
    await next(user)
    expect(screen.getByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Inicio')).toHaveFocus())
    expect(screen.getByLabelText('Inicio')).toHaveAttribute('aria-invalid', 'true')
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
    await waitFor(() => expect(screen.getByLabelText('Inicio')).toHaveFocus())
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

  it('403/404/409 → banner con el mensaje del BE', async () => {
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
        vi.setSystemTime(new Date(2031, 2, 16))
        await user.click(screen.getByRole('button', { name: 'Enviar propuesta' }))
        expect(createMatch).not.toHaveBeenCalled()
        expect(await screen.findByRole('heading', { name: /Paso 3 de 4/ })).toBeInTheDocument()
        expect(screen.getByText('El inicio debe ser en el futuro')).toBeInTheDocument()
        await waitFor(() => expect(screen.getByLabelText('Inicio')).toHaveFocus())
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
      fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: START } })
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
      expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true)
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
})
