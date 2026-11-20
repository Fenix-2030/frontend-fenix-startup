import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { ToastProvider } from '../context/ToastProvider'
import { readPendingInvite, rememberPendingInvite } from '../features/invitacion/pendingInvite'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { login, logout, refresh } from '../services/auth'
import { acceptInvite, getInvite } from '../services/invites'
import type { AcceptInviteResult } from '../services/invites'
import { INVITE_TOKEN, makeInviteView } from '../test/invites-fixtures'
import { makeAccessToken } from '../test/teams-fixtures'
import { INVITE_ACCEPT_ERROR, INVITE_LOAD_ERROR, INVITE_PRIVACY_NOTE, Invite } from './Invite'
import { Login } from './Login'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/users', () => ({ getMe: vi.fn().mockRejectedValue(new Error('sin perfil')) }))

vi.mock('../services/invites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/invites')>()),
  getInvite: vi.fn(),
  acceptInvite: vi.fn(),
  getTeamInvite: vi.fn(),
  createInviteLink: vi.fn(),
  rotateInviteLink: vi.fn(),
}))

const PATH = `/i/${INVITE_TOKEN}`

function codeError(status: number, code: string): ApiError {
  return new ApiError('x', status, [{ field: 'token', message: 'x', code }])
}

/** Rutas mínimas: la invitación y el login reales; el resto, marcadores de destino. */
function renderInvite(session: 'anon' | 'session' | 'booting' = 'anon', path = PATH) {
  if (session === 'session') vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
  if (session === 'anon') vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
  if (session === 'booting') vi.mocked(refresh).mockReturnValue(new Promise(() => undefined))
  const router = createMemoryRouter(
    [
      { path: '/i/:token', element: <Invite /> },
      { path: '/login', element: <Login /> },
      { path: '/registro', element: <p>Pantalla de registro</p> },
      { path: '/muro', element: <p>Pantalla del muro</p> },
      { path: '/teams/new', element: <p>Crear equipo</p> },
      { path: '/', element: <p>Portada</p> },
    ],
    { initialEntries: [path] },
  )
  const view = render(
    <ToastProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ToastProvider>,
  )
  return { router, ...view }
}

describe('Invite · /i/:token (SCRUM-194)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    vi.mocked(getInvite).mockResolvedValue(makeInviteView())
    vi.mocked(logout).mockResolvedValue(undefined)
  })

  afterEach(() => {
    window.sessionStorage.clear()
  })

  it('AC-5: muestra la carga, marca la página noindex y lo limpia al salir', async () => {
    vi.mocked(getInvite).mockReturnValue(new Promise(() => undefined))
    const { unmount } = renderInvite()

    expect(await screen.findByRole('status', { name: 'Cargando invitación' })).toBeInTheDocument()
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
    expect(document.title).toBe('Invitación · Fénix')

    unmount()
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
    expect(document.title).not.toBe('Invitación · Fénix')
  })

  it('AC-2: sin sesión muestra quién invita, equipo, deporte, comuna, plantel y próximo partido', async () => {
    renderInvite()

    expect(await screen.findByRole('heading', { level: 1, name: 'Halcones del Barrio' })).toBeInTheDocument()
    expect(getInvite).toHaveBeenCalledWith(INVITE_TOKEN, expect.any(AbortSignal))
    expect(screen.getByText('Marcela Vidal')).toBeInTheDocument()
    expect(screen.getByText(/te invita a jugar en/)).toBeInTheDocument()
    expect(screen.getByText('Deporte').nextElementSibling).toHaveTextContent('Fútbol')
    expect(screen.getByText('Comuna').nextElementSibling).toHaveTextContent('Providencia')
    expect(screen.getByText('Plantel').nextElementSibling).toHaveTextContent('5 de 8')
    expect(screen.getByText('Próximo partido')).toBeInTheDocument()
    expect(screen.getByText('vs Deportivo Ñuñoa · sábado 21, 20:00')).toBeInTheDocument()
    expect(screen.getByText('Sintética Pedro de Valdivia')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unirme al equipo' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Ya tengo cuenta' })).toBeInTheDocument()
    expect(screen.getByText(INVITE_PRIVACY_NOTE)).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAccessibleName('Halcones del Barrio')
    // La vista pública no llama a aceptar por su cuenta.
    expect(acceptInvite).not.toHaveBeenCalled()
  })

  it('sin tope de plantel, sin comuna y sin próximo partido muestra solo lo que hay', async () => {
    vi.mocked(getInvite).mockResolvedValue(
      makeInviteView({
        team: { id: 'team-1', name: 'Halcones del Barrio', sport: 'Fútbol 7', comuna: null, memberCount: 5, maxMembers: null },
        nextMatch: null,
        slotsLeft: null,
      }),
    )
    renderInvite()

    expect(await screen.findByText('Fútbol 7')).toBeInTheDocument()
    expect(screen.getByText('Plantel').nextElementSibling).toHaveTextContent('5 jugadores')
    expect(screen.getByText('Comuna').nextElementSibling).toHaveTextContent('—')
    expect(screen.queryByText('Próximo partido')).not.toBeInTheDocument()
  })

  it('AC-5: un error de red se anuncia y "Reintentar" vuelve a cargar', async () => {
    const user = userEvent.setup()
    vi.mocked(getInvite).mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
    renderInvite()

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Halcones del Barrio' })).toBeInTheDocument()
    expect(getInvite).toHaveBeenCalledTimes(2)
  })

  it('un error que no viene de la API muestra el mensaje genérico en español', async () => {
    vi.mocked(getInvite).mockRejectedValue(new TypeError('boom'))
    renderInvite()

    expect(await screen.findByRole('alert')).toHaveTextContent(INVITE_LOAD_ERROR)
  })

  it.each([
    [410, 'INVITE_EXPIRED', 'Enlace vencido'],
    [410, 'INVITE_REVOKED', 'Enlace anulado'],
    [409, 'TEAM_FULL', 'Equipo completo'],
    [404, 'INVITE_NOT_FOUND', 'Enlace no válido'],
  ])('AC-3: %i %s muestra "%s" con salidas a registro y portada (sin sesión)', async (status, code, stamp) => {
    rememberPendingInvite(INVITE_TOKEN)
    vi.mocked(getInvite).mockRejectedValue(codeError(status, code))
    renderInvite()

    expect(await screen.findByText(stamp)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Esta invitación ya no sirve' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear mi propio equipo' })).toHaveAttribute('href', '/registro')
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('button', { name: 'Unirme al equipo' })).not.toBeInTheDocument()
    // Un enlace muerto no queda pendiente de aceptar.
    expect(readPendingInvite()).toBeNull()
  })

  it('AC-3: con sesión las salidas van a crear equipo y al muro', async () => {
    vi.mocked(getInvite).mockRejectedValue(new ApiError('x', 410))
    renderInvite('session')

    expect(await screen.findByText('Enlace vencido')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Crear mi propio equipo' })).toHaveAttribute('href', '/teams/new'),
    )
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/muro')
  })

  it('AC-2: sin sesión, "Unirme al equipo" deja la invitación pendiente y lleva al registro', async () => {
    const user = userEvent.setup()
    renderInvite()

    await user.click(await screen.findByRole('button', { name: 'Unirme al equipo' }))

    expect(await screen.findByText('Pantalla de registro')).toBeInTheDocument()
    expect(readPendingInvite()).toBe(INVITE_TOKEN)
    expect(acceptInvite).not.toHaveBeenCalled()
  })

  it('AC-2 y AC-4: "Ya tengo cuenta" → login → vuelve a la invitación, acepta sola y entra al muro', async () => {
    const user = userEvent.setup()
    vi.mocked(login).mockResolvedValue({
      accessToken: makeAccessToken(),
      user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    })
    vi.mocked(acceptInvite).mockResolvedValue({ teamId: 'team-1', alreadyMember: false })
    renderInvite()

    await user.click(await screen.findByRole('button', { name: 'Ya tengo cuenta' }))
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('Pantalla del muro')).toBeInTheDocument()
    expect(acceptInvite).toHaveBeenCalledTimes(1)
    expect(acceptInvite).toHaveBeenCalledWith(makeAccessToken(), INVITE_TOKEN)
    expect(screen.getByRole('status')).toHaveTextContent('¡Listo! Ya eres de Halcones del Barrio')
    expect(readPendingInvite()).toBeNull()
  })

  it('con sesión solo ofrece "Unirme al equipo"; al aceptar avisa y va al muro (AC-4)', async () => {
    const user = userEvent.setup()
    let resolveAccept: (value: AcceptInviteResult) => void = () => undefined
    vi.mocked(acceptInvite).mockImplementation(
      () =>
        new Promise<AcceptInviteResult>((resolve) => {
          resolveAccept = resolve
        }),
    )
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Ya tengo cuenta' })).not.toBeInTheDocument()
    // Sin invitación pendiente no se acepta sola: hace falta el toque.
    expect(acceptInvite).not.toHaveBeenCalled()

    await user.click(join)

    expect(await screen.findByRole('button', { name: 'Uniéndote…' })).toBeDisabled()
    expect(acceptInvite).toHaveBeenCalledWith(makeAccessToken(), INVITE_TOKEN)

    await act(async () => {
      resolveAccept({ teamId: 'team-1', alreadyMember: false })
    })

    expect(await screen.findByText('Pantalla del muro')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('¡Listo! Ya eres de Halcones del Barrio')
  })

  it('si ya era del equipo también va al muro, con otro aviso', async () => {
    const user = userEvent.setup()
    vi.mocked(acceptInvite).mockResolvedValue({ teamId: 'team-1', alreadyMember: true })
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    await user.click(join)

    expect(await screen.findByText('Pantalla del muro')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Ya eres de Halcones del Barrio')
    expect(screen.getByRole('status')).not.toHaveTextContent('¡Listo!')
  })

  it('una invitación pendiente de OTRO enlace no se acepta sola', async () => {
    rememberPendingInvite('OTRO-TOKEN')
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    expect(acceptInvite).not.toHaveBeenCalled()
  })

  it('AC-3: si al aceptar el equipo ya se llenó, muestra "Equipo completo" con el equipo y enfoca el título', async () => {
    const user = userEvent.setup()
    vi.mocked(acceptInvite).mockRejectedValue(codeError(409, 'TEAM_FULL'))
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    await user.click(join)

    expect(await screen.findByText('Equipo completo')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Esta invitación ya no sirve' })).toHaveFocus()
    expect(screen.getByText('Halcones del Barrio')).toBeInTheDocument()
    expect(screen.getByText('Te invitó Marcela Vidal')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear mi propio equipo' })).toHaveAttribute('href', '/teams/new')
  })

  it('AC-5: un error de red al aceptar se anuncia y se puede reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(acceptInvite)
      .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ teamId: 'team-1', alreadyMember: false })
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    await user.click(join)
    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)

    await user.click(screen.getByRole('button', { name: 'Unirme al equipo' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(INVITE_ACCEPT_ERROR))

    await user.click(screen.getByRole('button', { name: 'Unirme al equipo' }))
    expect(await screen.findByText('Pantalla del muro')).toBeInTheDocument()
  })

  it('sesión vencida al aceptar (401): cierra la sesión, deja la invitación pendiente y lleva al login', async () => {
    const user = userEvent.setup()
    vi.mocked(acceptInvite).mockRejectedValue(new ApiError('Sesión expirada', 401))
    renderInvite('session')

    const join = await screen.findByRole('button', { name: 'Unirme al equipo' })
    await waitFor(() => expect(join).toBeEnabled())
    await user.click(join)

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalled()
    expect(readPendingInvite()).toBe(INVITE_TOKEN)
  })

  it('mientras se resuelve la sesión, "Unirme" espera y no se ofrece "Ya tengo cuenta"', async () => {
    renderInvite('booting')

    expect(await screen.findByRole('button', { name: 'Unirme al equipo' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Ya tengo cuenta' })).not.toBeInTheDocument()
  })

  it('la ruta real /i/:token es pública: sin sesión no redirige al login', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    const router = createMemoryRouter(routes, { initialEntries: [PATH] })
    render(
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>,
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Halcones del Barrio' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(PATH)
    expect(document.querySelector('main')).toHaveClass('pz-app')
  })
})
