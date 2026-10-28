import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { acceptMatch, cancelMatch, getMatch, rejectMatch } from '../services/matches'
import type { MatchViewer } from '../services/matches'
import { makeMatchDetail } from '../test/matches-fixtures'

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  getMatch: vi.fn(),
  createMatch: vi.fn(),
  acceptMatch: vi.fn(),
  rejectMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

const RIVAL_CAPTAIN: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: true, canReject: true, canCancel: false }
const OWNER: MatchViewer = { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: true }
const RIVAL_PLAYER: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: false, canReject: false, canCancel: false }

function renderDetail(id = 'm-1') {
  const router = createMemoryRouter(routes, { initialEntries: [`/partidos/${encodeURIComponent(id)}`] })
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
  return { logout, user: userEvent.setup() }
}

describe('/partidos/:matchId (detalle)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('muestra "A vs B" con Propone/Rival, cancha enlazada, fecha local y organizador', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_PLAYER }))
    renderDetail()

    expect(await screen.findByRole('heading', { level: 1, name: 'Halcones vs Leones' })).toBeInTheDocument()
    expect(screen.getByText('Propone')).toBeInTheDocument()
    expect(screen.getByText('Rival')).toBeInTheDocument()
    expect(screen.getByText('Tu equipo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cancha Ñuñoa' })).toHaveAttribute('href', '/venues/v-1')
    expect(screen.getByText('Av. Grecia 2001')).toBeInTheDocument()
    expect(screen.getByText('sábado, 26 de octubre de 2030')).toBeInTheDocument()
    expect(screen.getByText('18:00–19:30 h')).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Propuesto')).toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledWith('at-1', 'm-1', expect.anything())
  })

  it('jugador del rival (no capitán): modo lectura con "Solo el capitán puede aceptar o rechazar"', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_PLAYER }))
    renderDetail()
    expect(await screen.findByText('Solo el capitán puede aceptar o rechazar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar partido' })).not.toBeInTheDocument()
  })

  it('capitán rival: "Aceptar" sin confirmación actualiza con la respuesta', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
    vi.mocked(acceptMatch).mockResolvedValue(makeMatchDetail({ status: 'confirmado', viewer: { ...RIVAL_PLAYER } }))
    const { user } = renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByText('Confirmado')).toBeInTheDocument()
    expect(acceptMatch).toHaveBeenCalledWith('at-1', 'm-1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Partido confirmado')
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    // Review: el botón usado desaparece; el foco va al título y no se pierde en <body>.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('"Rechazar" pide confirmación ("El rechazo es definitivo") y "Volver" no rechaza', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
    vi.mocked(rejectMatch).mockResolvedValue(makeMatchDetail({ status: 'rechazado', viewer: RIVAL_PLAYER }))
    const { user } = renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    const dialog = screen.getByRole('dialog', { name: 'Rechazar propuesta' })
    expect(dialog).toHaveTextContent('El rechazo es definitivo')
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }))
    expect(rejectMatch).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText('Rechazado')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Las acciones desaparecen: el foco vuelve al título, no a <body>.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('organizador: espera la respuesta y "Cancelar partido" (204) relee el detalle', async () => {
    vi.mocked(getMatch)
      .mockResolvedValueOnce(makeMatchDetail({ viewer: OWNER }))
      .mockResolvedValueOnce(makeMatchDetail({ status: 'cancelado', viewer: { ...OWNER, canCancel: false } }))
    vi.mocked(cancelMatch).mockResolvedValue(undefined)
    const { user } = renderDetail()

    expect(await screen.findByText('Esperando la respuesta de Leones.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar partido' }))
    const dialog = screen.getByRole('dialog', { name: 'Cancelar partido' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar partido' }))

    expect(await screen.findByText('Cancelado')).toBeInTheDocument()
    expect(cancelMatch).toHaveBeenCalledWith('at-1', 'm-1')
    expect(getMatch).toHaveBeenCalledTimes(2)
  })

  it('409 al aceptar: banner con el mensaje y refetch del estado real', async () => {
    vi.mocked(getMatch)
      .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      .mockResolvedValueOnce(makeMatchDetail({ status: 'cancelado', viewer: RIVAL_PLAYER }))
    vi.mocked(acceptMatch).mockRejectedValue(new ApiError('El partido ya no está pendiente de respuesta', 409))
    const { user } = renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El partido ya no está pendiente de respuesta')
    expect(await screen.findByText('Cancelado')).toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledTimes(2)
  })

  it('error 500 en una acción: banner sin refetch y el modal se cierra', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
    vi.mocked(rejectMatch).mockRejectedValue(new ApiError('Error interno', 500))
    const { user } = renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledTimes(1)
  })

  it('404 → "No encontramos este partido" (id codificado)', async () => {
    vi.mocked(getMatch).mockRejectedValue(new ApiError('Partido no encontrado', 404))
    renderDetail('a/b')
    expect(await screen.findByText('No encontramos este partido')).toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledWith('at-1', 'a/b', expect.anything())
    expect(screen.getByRole('link', { name: 'Ver mis partidos' })).toHaveAttribute('href', '/partidos')
  })

  it('error de carga → Reintentar', async () => {
    vi.mocked(getMatch)
      .mockRejectedValueOnce(new ApiError('Error interno', 500))
      .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_PLAYER }))
    const { user } = renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Halcones vs Leones' })).toBeInTheDocument()
  })

  it('401 cierra la sesión', async () => {
    vi.mocked(getMatch).mockRejectedValue(new ApiError('Sesión inválida', 401))
    const { logout } = renderDetail()
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('404 en una acción → "No encontramos este partido" sin acciones', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
    vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Partido no encontrado', 404))
    const { user } = renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByText('No encontramos este partido')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
  })

  it('tras cancelar (204) no reaparece "Cancelar partido" mientras se relee el detalle', async () => {
    vi.mocked(getMatch)
      .mockResolvedValueOnce(makeMatchDetail({ viewer: OWNER }))
      .mockReturnValueOnce(new Promise(() => {}))
    vi.mocked(cancelMatch).mockResolvedValue(undefined)
    const { user } = renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Cancelar partido' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar partido' }))
    expect(await screen.findByText('Cancelado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar partido' })).not.toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })
})
