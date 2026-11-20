import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { LAUNCH_LABEL, NO_TEAM_LABEL } from '../features/desafios/LanzarDesafioLink'
import { AVAILABILITY_ERROR, PANEL_EYEBROW } from '../features/panel/PanelCapitan'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { listMatches } from '../services/matches'
import type { MatchListParams, MatchSummary } from '../services/matches'
import { getUnreadCount } from '../services/notifications'
import { listPosts } from '../services/posts'
import { listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { getMe } from '../services/users'
import { makeTeamAvailability } from '../test/availability-fixtures'
import { makeMatch } from '../test/matches-fixtures'
import { makePost } from '../test/posts-fixtures'
import { secondTeamSummary, teamSummary } from '../test/teams-fixtures'
import {
  DESKTOP_QUERY,
  LAUNCH_SUPPORT,
  LAUNCH_SUPPORT_BEST_DAY,
  LAUNCH_SUPPORT_NO_TEAM,
  Muro,
  NO_MATCH_HINT,
  NO_MATCH_TEXT,
} from './Muro'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(),
  listComments: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn() }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn() }))
vi.mock('../services/matches', () => ({ listMatches: vi.fn() }))
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn() }))
vi.mock('../services/notifications', () => ({
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}))

/** Viernes 20-11-2026, 12:00 en Chile: la semana del panel parte el sábado 21. */
const NOW = new Date('2026-11-20T15:00:00.000Z')
const PANEL_KEY = 'fenix.muro.panel:usr-1'

const f7: TeamSummary = { ...teamSummary, name: 'Equipo 2', format: 'f7' }
const AVAILABILITY = makeTeamAvailability(
  { '6-noche': 9, '7-tarde': 7, '2-noche': 4 },
  { membersTotal: 12, membersAnswered: 10 },
)

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function renderMuro() {
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken: 'at-1',
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    updateUser: vi.fn(),
  }
  return render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/muro']}>
          <Routes>
            <Route path="/muro" element={<Muro />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

/** Sin partido agendado por defecto: el panel dice "Falta el rival". */
function mockMatches(options: { next?: MatchSummary[]; received?: MatchSummary[] } = {}) {
  const next = options.next ?? []
  const received = options.received ?? []
  vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) =>
    params.scope === 'received'
      ? { matches: received, total: received.length, limit: 3, offset: 0 }
      : { matches: next, total: next.length, limit: 50, offset: 0 },
  )
}

function stubDesktop(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: matches && query === DESKTOP_QUERY,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

const panel = () => document.querySelector<HTMLElement>('.pzp')
const dock = () => document.querySelector<HTMLElement>('.pzc-dock') as HTMLElement
const nextCard = () => document.querySelector<HTMLElement>('.pzm-next') as HTMLElement
const launchLinks = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('a.pzd-launch'))

describe('Muro · panel del capitán y botón "Lanzar desafío" (SCRUM-211, SCRUM-234)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.resetAllMocks()
    window.localStorage.clear()
    vi.mocked(getMe).mockResolvedValue({
      id: 'usr-1',
      email: 'ana@example.com',
      nombre: 'Ana',
      createdAt: '2026-10-20T00:00:00.000Z',
      comunas: [{ id: 'c-1', nombre: 'Ñuñoa' }],
    })
    vi.mocked(listTeams).mockResolvedValue([f7])
    vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
    mockMatches()
    vi.mocked(listPosts).mockResolvedValue({ items: [makePost()], nextCursor: null })
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('Not found', 404))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('capitán con disponibilidad del equipo', () => {
    it('el panel va antes de "Tu próximo partido", con los datos del equipo que capitaneo', async () => {
      renderMuro()
      const region = await screen.findByRole('region', { name: 'Tienes gente para jugar. Falta el rival.' })
      expect(within(region).getByText(`${PANEL_EYEBROW} · Equipo 2`)).toBeInTheDocument()
      expect(within(region).getByText('disponibles el sábado').closest('li')).toHaveTextContent('9/12')
      expect(
        within(region).getByText('Para fútbol 7 necesitas 7. El sábado te sobran 2 para la banca.'),
      ).toBeInTheDocument()
      expect(getTeamAvailability).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))

      const upnext = document.querySelector('.pzm-upnext') as HTMLElement
      expect(upnext.firstElementChild).toBe(region)
      expect(upnext.lastElementChild).toBe(nextCard())
    })

    it('el botón parte del día con más gente: etiqueta, equipo, día y franja en el enlace', async () => {
      renderMuro()
      const link = await screen.findByRole('link', { name: 'Lanzar desafío para el sábado' })
      expect(link).toHaveAttribute('href', '/partidos/nuevo?teamId=team-1&dia=2026-11-21&franja=noche')
      expect(dock()).toContainElement(link)
      expect(link).toHaveClass('pzd-launch', 'pzc-dock__primary')
      // Un solo azul por vista.
      expect(launchLinks()).toHaveLength(1)
    })

    it('con partido agendado el panel lo dice y el botón sigue disponible', async () => {
      mockMatches({ next: [makeMatch({ id: 'm-next', status: 'confirmado' })] })
      renderMuro()
      expect(
        await screen.findByRole('region', { name: 'Partido agendado. Que no falte nadie.' }),
      ).toBeInTheDocument()
      expect(launchLinks()).toHaveLength(1)
    })

    it('desafíos por responder: cifra y fila con los rivales, hacia la bandeja de recibidos', async () => {
      const from = (id: string, name: string) =>
        makeMatch({
          id,
          teams: [
            { id: `t-${id}`, name, sport: 'futbol', logoUrl: null, side: 'proponente' },
            { id: 'team-1', name: 'Equipo 2', sport: 'futbol', logoUrl: null, side: 'rival' },
          ],
        })
      mockMatches({ received: [from('a', 'Atlético Dávila'), from('b', 'Villa Sur FC')] })
      renderMuro()
      const row = await screen.findByRole('link', { name: /Desafíos recibidos/ })
      expect(row).toHaveAttribute('href', '/partidos?tab=recibidos')
      expect(row).toHaveTextContent('Atlético Dávila y Villa Sur FC esperan tu respuesta')
      expect(screen.getByText('desafíos por responder').closest('li')).toHaveTextContent('2')
    })

    it('si falla la disponibilidad, el panel avisa y el botón queda sin día', async () => {
      vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError('caído', 500))
      renderMuro()
      expect(await screen.findByText(AVAILABILITY_ERROR)).toBeInTheDocument()
      const link = screen.getByRole('link', { name: LAUNCH_LABEL })
      expect(link).toHaveAttribute('href', '/partidos/nuevo')
    })

    it('el panel es del primer equipo que capitaneo, aunque juegue en otros', async () => {
      vi.mocked(listTeams).mockResolvedValue([secondTeamSummary, f7])
      renderMuro()
      expect(await screen.findByText(`${PANEL_EYEBROW} · Equipo 2`)).toBeInTheDocument()
      expect(getTeamAvailability).toHaveBeenCalledTimes(1)
      expect(getTeamAvailability).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))
    })
  })

  describe('alto reservado mientras cargan los equipos', () => {
    it('primera visita: reserva el panel con un esqueleto y luego pinta los datos en su lugar', async () => {
      const teams = deferred<TeamSummary[]>()
      vi.mocked(listTeams).mockReturnValue(teams.promise)
      renderMuro()
      expect(await screen.findByTestId('panel-esqueleto')).toBeInTheDocument()
      expect(getTeamAvailability).not.toHaveBeenCalled()
      teams.resolve([f7])
      expect(await screen.findByText(`${PANEL_EYEBROW} · Equipo 2`)).toBeInTheDocument()
      expect(screen.queryByTestId('panel-esqueleto')).not.toBeInTheDocument()
      await waitFor(() => expect(window.localStorage.getItem(PANEL_KEY)).toBe('panel'))
    })

    it('quien no capitanea ningún equipo no ve panel, y la próxima visita ya no lo reserva', async () => {
      vi.mocked(listTeams).mockResolvedValue([secondTeamSummary])
      const first = renderMuro()
      await waitFor(() => expect(window.localStorage.getItem(PANEL_KEY)).toBe('sin'))
      expect(panel()).toBeNull()
      expect(getTeamAvailability).not.toHaveBeenCalled()
      first.unmount()

      const teams = deferred<TeamSummary[]>()
      vi.mocked(listTeams).mockReturnValue(teams.promise)
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      expect(panel()).toBeNull()
      teams.resolve([secondTeamSummary])
    })
  })

  describe('botón según el equipo (SCRUM-211)', () => {
    it('jugador sin capitanía: "Lanzar desafío" abre el flujo sin día', async () => {
      vi.mocked(listTeams).mockResolvedValue([secondTeamSummary])
      renderMuro()
      await screen.findByText(NO_MATCH_TEXT)
      const link = screen.getByRole('link', { name: LAUNCH_LABEL })
      expect(link).toHaveAttribute('href', '/partidos/nuevo')
      expect(link).not.toHaveAttribute('data-variant')
    })

    it('sin equipo: "Primero arma tu equipo" lleva a crear equipo y no hay botón azul', async () => {
      vi.mocked(listTeams).mockResolvedValue([])
      renderMuro()
      const link = await screen.findByRole('link', { name: NO_TEAM_LABEL })
      expect(link).toHaveAttribute('href', '/teams/new')
      expect(link).toHaveAttribute('data-variant', 'sin-equipo')
      expect(screen.queryByRole('link', { name: /Lanzar desafío/ })).not.toBeInTheDocument()
      expect(launchLinks()).toHaveLength(1)
      expect(panel()).toBeNull()
    })

    it('sin partido, la tarjeta invita con texto y no con otro enlace', async () => {
      renderMuro()
      expect(await screen.findByText(NO_MATCH_TEXT)).toBeInTheDocument()
      expect(within(nextCard()).getByText(NO_MATCH_HINT)).toBeInTheDocument()
      expect(within(nextCard()).queryByRole('link')).not.toBeInTheDocument()
    })
  })

  describe('escritorio (≥ 900 px)', () => {
    beforeEach(() => stubDesktop(true))

    it('el botón vive en "Tu próximo partido" con su frase de apoyo; la barra fija queda oculta y vacía', async () => {
      renderMuro()
      const link = await screen.findByRole('link', { name: 'Lanzar desafío para el sábado' })
      expect(nextCard()).toContainElement(link)
      expect(link).not.toHaveClass('pzc-dock__primary')
      expect(within(nextCard()).getByText(LAUNCH_SUPPORT_BEST_DAY)).toBeInTheDocument()
      expect(dock()).toHaveAttribute('hidden')
      expect(dock().querySelector('a')).toBeNull()
      expect(launchLinks()).toHaveLength(1)
    })

    it('sin disponibilidad cargada la frase es la de los 3 pasos', async () => {
      vi.mocked(listTeams).mockResolvedValue([secondTeamSummary])
      renderMuro()
      await screen.findByText(NO_MATCH_TEXT)
      expect(within(nextCard()).getByRole('link', { name: LAUNCH_LABEL })).toHaveAttribute('href', '/partidos/nuevo')
      expect(within(nextCard()).getByText(LAUNCH_SUPPORT)).toBeInTheDocument()
    })

    it('sin equipo la frase explica qué falta', async () => {
      vi.mocked(listTeams).mockResolvedValue([])
      renderMuro()
      const link = await screen.findByRole('link', { name: NO_TEAM_LABEL })
      expect(nextCard()).toContainElement(link)
      expect(within(nextCard()).getByText(LAUNCH_SUPPORT_NO_TEAM)).toBeInTheDocument()
    })
  })

  it('en móvil la barra fija está visible y la tarjeta no repite el botón', async () => {
    stubDesktop(false)
    renderMuro()
    const link = await screen.findByRole('link', { name: 'Lanzar desafío para el sábado' })
    expect(dock()).not.toHaveAttribute('hidden')
    expect(dock()).toContainElement(link)
    expect(nextCard().querySelector('a.pzd-launch')).toBeNull()
    expect(screen.queryByText(LAUNCH_SUPPORT_BEST_DAY)).not.toBeInTheDocument()
  })
})
