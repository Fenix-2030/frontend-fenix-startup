import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getAttendance, putAttendance } from '../services/attendance'
import type { Attendance } from '../services/attendance'
import { getMatch } from '../services/matches'
import type { MatchClosure, MatchDetail } from '../services/matches'
import { makeMatchDetail } from '../test/matches-fixtures'

vi.mock('../services/attendance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/attendance')>()),
  getAttendance: vi.fn(),
  putAttendance: vi.fn(),
}))

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  getMatch: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

const PLAYED: MatchClosure = {
  status: 'PLAYED',
  myReport: { home: 3, away: 2, notPlayed: false },
  rivalReport: { home: 3, away: 2, notPlayed: false },
  result: { home: 3, away: 2 },
}

function finishedMatch(over: Partial<MatchDetail> = {}): MatchDetail {
  return makeMatchDetail({
    status: 'confirmado',
    startAt: '2026-11-14T21:00:00.000Z',
    endAt: '2026-11-14T22:30:00.000Z',
    viewer: { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: false },
    closure: PLAYED,
    ...over,
  })
}

function attendance(over: Partial<Attendance> = {}): Attendance {
  return {
    teamId: 'team-1',
    canEdit: true,
    saved: false,
    players: [
      { userId: 'u1', name: 'Maikol', role: 'titular', attended: null },
      { userId: 'u2', name: 'Seba', role: 'titular', attended: null },
      { userId: 'u3', name: 'Diego', role: 'banca', attended: null },
    ],
    counts: { attended: 0, missed: 0 },
    ...over,
  }
}

const apiError = (status: number, code?: string) => new ApiError('mensaje del servidor', status, [], 'http', code)

function renderAttendance(path = '/partidos/m-1/asistencia') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const logout = vi.fn()
  const view = render(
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
  return { router, logout, user: userEvent.setup(), container: view.container }
}

const counts = () => document.querySelector('.pzas-counts')

describe('/partidos/:matchId/asistencia ("¿Quiénes llegaron?", SCRUM-229)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Sin colas `…Once` que pasen de un test a otro.
    vi.mocked(getAttendance).mockReset()
    vi.mocked(putAttendance).mockReset()
    vi.mocked(getMatch).mockReset()
    vi.mocked(getMatch).mockResolvedValue(finishedMatch())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('AC1/AC2/AC4 · capitán: encabezado con el resultado, lista con rol, casillas reales y privacidad', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    renderAttendance()

    expect(await screen.findByText('Cargando asistencia')).toBeInTheDocument()
    const list = await screen.findByRole('list')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('¿Quiénes llegaron?')
    expect(screen.getByRole('main')).toHaveClass('pz-app', 'pzas')
    expect(await screen.findByText('Halcones 3 – 2 Leones · sábado 14 de noviembre')).toBeInTheDocument()
    expect(screen.getByText('Después del partido')).toBeInTheDocument()
    expect(screen.getByText(/Solo lo ve tu equipo\. Sirve para armar la próxima convocatoria; no se publica ni se califica a nadie\./)).toBeInTheDocument()

    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Maikol')
    expect(rows[0]).toHaveTextContent('Titular')
    expect(rows[2]).toHaveTextContent('Banca')
    const box = screen.getByRole('checkbox', { name: 'Maikol: Llegó' })
    expect(box).not.toBeChecked()
    expect(box.closest('label')).toHaveTextContent('Llegó')
    expect(screen.getByRole('link', { name: 'Volver al partido' })).toHaveAttribute('href', '/partidos/m-1')
    expect(getAttendance).toHaveBeenCalledWith('at-1', 'm-1', null, expect.anything())
    // Sin puntajes ni rankings.
    expect(document.body.textContent).not.toMatch(/puntaje|ranking|nota/i)
  })

  it('AC2 · los conteos cambian en vivo al marcar', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    const { user } = renderAttendance()
    await screen.findByRole('list')

    expect(counts()).toHaveTextContent('0 llegaron')
    expect(counts()).toHaveTextContent('3 faltaron')
    await user.click(screen.getByRole('checkbox', { name: 'Maikol: Llegó' }))
    expect(counts()).toHaveTextContent('1 llegó')
    expect(counts()).toHaveTextContent('2 faltaron')
    // La etiqueta completa es área táctil: tocar el texto "Llegó" marca la casilla.
    await user.click(screen.getByRole('checkbox', { name: 'Seba: Llegó' }).closest('label') as HTMLLabelElement)
    expect(counts()).toHaveTextContent('2 llegaron')
    expect(counts()).toHaveTextContent('1 faltó')
  })

  it('AC3 · el capitán guarda con el único botón azul y la respuesta queda en pantalla', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    vi.mocked(putAttendance).mockResolvedValue(
      attendance({
        saved: true,
        players: [
          { userId: 'u1', name: 'Maikol', role: 'titular', attended: true },
          { userId: 'u2', name: 'Seba', role: 'titular', attended: false },
          { userId: 'u3', name: 'Diego', role: 'banca', attended: true },
        ],
        counts: { attended: 2, missed: 1 },
      }),
    )
    const { user, container } = renderAttendance()
    await screen.findByRole('list')

    const primaries = container.querySelectorAll('.pzas-btn--primary')
    expect(primaries).toHaveLength(1)
    expect(primaries[0]).toHaveTextContent('Guardar asistencia')
    expect(screen.getByText('Aún no se guarda. Quien quede sin marcar cuenta como que faltó.')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Maikol: Llegó' }))
    await user.click(screen.getByRole('checkbox', { name: 'Diego: Llegó' }))
    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))

    expect(putAttendance).toHaveBeenCalledWith('at-1', 'm-1', [
      { userId: 'u1', attended: true },
      { userId: 'u2', attended: false },
      { userId: 'u3', attended: true },
    ], null)
    expect(await screen.findByText('Asistencia guardada.')).toBeInTheDocument()
    expect(screen.getByText('Guardada. Puedes corregirla cuando quieras.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Diego: Llegó' })).toBeChecked()

    // Se puede corregir después de guardar.
    await user.click(screen.getByRole('checkbox', { name: 'Diego: Llegó' }))
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()
  })

  it('AC3 · mientras guarda, el botón queda aria-disabled y no envía dos veces', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    vi.mocked(putAttendance).mockReturnValue(new Promise(() => {}))
    const { user } = renderAttendance()
    await screen.findByRole('list')

    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))
    const busy = screen.getByRole('button', { name: 'Guardando…' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    await user.click(busy)
    expect(putAttendance).toHaveBeenCalledTimes(1)
  })

  it('AC3 · un jugador la ve en solo lectura: sin casillas ni botón de guardar', async () => {
    vi.mocked(getAttendance).mockResolvedValue(
      attendance({
        canEdit: false,
        saved: true,
        players: [
          { userId: 'u1', name: 'Maikol', role: 'titular', attended: true },
          { userId: 'u2', name: 'Seba', role: null, attended: false },
          { userId: 'u3', name: 'Diego', role: 'banca', attended: null },
        ],
        counts: { attended: 1, missed: 1 },
      }),
    )
    const { container } = renderAttendance()
    const list = await screen.findByRole('list', { name: 'Asistencia del partido' })

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar asistencia' })).not.toBeInTheDocument()
    expect(container.querySelectorAll('.pzas-btn--primary')).toHaveLength(0)
    const rows = within(list).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Llegó')
    expect(rows[1]).toHaveTextContent('Faltó')
    expect(rows[1]).not.toHaveTextContent('Titular')
    expect(rows[1]).not.toHaveTextContent('Banca')
    expect(rows[2]).toHaveTextContent('Sin marcar')
    expect(counts()).toHaveTextContent('1 llegó')
    expect(counts()).toHaveTextContent('1 faltó')
    expect(screen.getByText('La marca tu capitán.')).toBeInTheDocument()
  })

  it('AC5 · 409 ATTENDANCE_NOT_AVAILABLE: mensaje claro y vuelta al partido', async () => {
    vi.mocked(getAttendance).mockRejectedValue(apiError(409, 'ATTENDANCE_NOT_AVAILABLE'))
    renderAttendance()

    expect(await screen.findByRole('alert')).toHaveTextContent('Todavía no se puede marcar la asistencia')
    expect(screen.getByRole('alert')).toHaveTextContent('confirmado y ya terminó')
    const links = screen.getAllByRole('link', { name: 'Volver al partido' })
    expect(links.every((link) => link.getAttribute('href') === '/partidos/m-1')).toBe(true)
    expect(document.querySelector('.pzas-btn--primary')).toHaveTextContent('Volver al partido')
  })

  it('AC5 · un 409 al guardar también lleva al aviso con vuelta al partido', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    vi.mocked(putAttendance).mockRejectedValue(apiError(409, 'ATTENDANCE_NOT_AVAILABLE'))
    const { user } = renderAttendance()
    await screen.findByRole('list')

    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))
    expect(await screen.findByText('Todavía no se puede marcar la asistencia')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('TEAM_REQUIRED · en los dos equipos: elige equipo y se pide con teamId (query)', async () => {
    vi.mocked(getAttendance).mockImplementation((_token, _id, teamId) =>
      teamId ? Promise.resolve(attendance({ teamId })) : Promise.reject(apiError(400, 'TEAM_REQUIRED')),
    )
    vi.mocked(putAttendance).mockResolvedValue(attendance({ teamId: 'team-2', saved: true }))
    const { user, router } = renderAttendance()

    expect(await screen.findByText(/Estás en los dos equipos/)).toBeInTheDocument()
    const group = await screen.findByRole('group', { name: 'Elige tu equipo' })
    await user.click(within(group).getByRole('button', { name: 'Leones' }))

    await screen.findByRole('list')
    expect(router.state.location.search).toBe('?teamId=team-2')
    expect(getAttendance).toHaveBeenLastCalledWith('at-1', 'm-1', 'team-2', expect.anything())
    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))
    expect(putAttendance).toHaveBeenCalledWith('at-1', 'm-1', expect.any(Array), 'team-2')
  })

  it('TEAM_REQUIRED · si el partido no carga, error con reintento', async () => {
    vi.mocked(getAttendance).mockRejectedValue(apiError(400, 'TEAM_REQUIRED'))
    vi.mocked(getMatch).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
    const { user } = renderAttendance()

    expect(await screen.findByText('No pudimos cargar los equipos del partido.')).toBeInTheDocument()
    vi.mocked(getMatch).mockResolvedValue(finishedMatch())
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('group', { name: 'Elige tu equipo' })).toBeInTheDocument()
  })

  it('AC7 · 404 (backend aún sin la ruta o sin acceso): error con Reintentar, sin romper', async () => {
    vi.mocked(getAttendance).mockRejectedValueOnce(apiError(404)).mockResolvedValueOnce(attendance())
    const { user } = renderAttendance()

    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos la asistencia')
    expect(screen.getAllByRole('link', { name: 'Volver al partido' })).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('list')).toBeInTheDocument()
    expect(getAttendance).toHaveBeenCalledTimes(2)
  })

  it('AC7 · error de red: mensaje fijo en español y Reintentar', async () => {
    vi.mocked(getAttendance).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
    renderAttendance()

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la asistencia')
    expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveClass('pzas-btn--primary')
  })

  it('AC7 · respuesta con forma inesperada: error con reintento', async () => {
    vi.mocked(getAttendance).mockResolvedValue({ hola: 'mundo' })
    renderAttendance()
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la asistencia')
  })

  it('AC7 · lista vacía: estado vacío', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance({ players: [] }))
    renderAttendance()
    expect(await screen.findByText('Todavía no hay jugadores en la lista')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar asistencia' })).not.toBeInTheDocument()
  })

  it('si el partido no carga, la lista igual se muestra (sin línea de resultado)', async () => {
    vi.mocked(getMatch).mockRejectedValue(apiError(500))
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    renderAttendance()
    await screen.findByRole('list')
    expect(screen.queryByText(/Halcones/)).not.toBeInTheDocument()
  })

  it('al guardar: 422 NOT_IN_LIST avisa y relee la lista; un error de red conserva las marcas', async () => {
    vi.mocked(getAttendance).mockResolvedValue(attendance())
    vi.mocked(putAttendance)
      .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      .mockRejectedValueOnce(apiError(422, 'NOT_IN_LIST'))
    const { user } = renderAttendance()
    await screen.findByRole('list')

    await user.click(screen.getByRole('checkbox', { name: 'Seba: Llegó' }))
    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.getByRole('checkbox', { name: 'Seba: Llegó' })).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Guardar asistencia' }))
    expect(await screen.findByText(/La lista del equipo cambió/)).toBeInTheDocument()
    await waitFor(() => expect(getAttendance).toHaveBeenCalledTimes(2))
  })

  it('401 al cargar: cierra la sesión', async () => {
    vi.mocked(getAttendance).mockRejectedValue(apiError(401))
    const { logout } = renderAttendance()
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })
})
