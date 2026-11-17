import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { ToastProvider } from '../context/ToastProvider'
import { whatsappUrl } from '../features/invitacion/invitacionText'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { logout, refresh } from '../services/auth'
import { createInviteLink, getTeamInvite, rotateInviteLink } from '../services/invites'
import type { InviteLink } from '../services/invites'
import { getTeam } from '../services/teams'
import { joinedPeople, makeInviteLink } from '../test/invites-fixtures'
import { makeAccessToken, makeTeamDetail } from '../test/teams-fixtures'
import {
  COPIED_TEXT,
  COPY_FAILED_TEXT,
  ROTATED_TEXT,
  ROTATE_ERROR,
  TEAM_INVITE_FORBIDDEN,
  TEAM_INVITE_LOAD_ERROR,
  TEAM_INVITE_NO_ACCESS,
} from './TeamInvite'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/users', () => ({ getMe: vi.fn().mockRejectedValue(new Error('sin perfil')) }))

vi.mock('../services/teams', () => ({
  listTeams: vi.fn(),
  getTeam: vi.fn(),
  createTeam: vi.fn(),
  updateTeam: vi.fn(),
  archiveTeam: vi.fn(),
  addMember: vi.fn(),
  changeRole: vi.fn(),
  removeMember: vi.fn(),
}))

vi.mock('../services/invites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/invites')>()),
  getInvite: vi.fn(),
  acceptInvite: vi.fn(),
  getTeamInvite: vi.fn(),
  createInviteLink: vi.fn(),
  rotateInviteLink: vi.fn(),
}))

const PATH = '/teams/team-1/invitar'
const TOKEN = makeAccessToken()

function renderScreen() {
  vi.mocked(refresh).mockResolvedValue({ accessToken: TOKEN })
  const router = createMemoryRouter(routes, { initialEntries: [PATH] })
  const view = render(
    <ToastProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ToastProvider>,
  )
  return { router, ...view }
}

function setShare(value: unknown): void {
  Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value })
}

describe('TeamInvite · "Suma a tu gente" (SCRUM-194, AC-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeamInvite).mockResolvedValue({ link: makeInviteLink(), joined: joinedPeople })
    vi.mocked(logout).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(navigator, 'share')
  })

  it('muestra la carga con el título ya en pantalla', async () => {
    vi.mocked(getTeamInvite).mockReturnValue(new Promise(() => undefined))
    renderScreen()

    expect(await screen.findByRole('status', { name: 'Cargando enlace de invitación' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Suma a tu gente' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver al equipo/ })).toHaveAttribute('href', '/teams/team-1')
    expect(document.querySelector('main')).toHaveClass('pz-app')
  })

  it('plantel con cupos, enlace visible, vencimiento y quiénes entraron', async () => {
    const { container } = renderScreen()

    expect(await screen.findByTestId('invite-url')).toHaveTextContent('fenix.app/i/HB-7K2M')
    expect(getTeam).toHaveBeenCalledWith(TOKEN, 'team-1', expect.any(AbortSignal))
    expect(getTeamInvite).toHaveBeenCalledWith(TOKEN, 'team-1', expect.any(AbortSignal))
    expect(createInviteLink).not.toHaveBeenCalled()
    expect(screen.getByRole('main')).toHaveAccessibleName('Suma a tu gente')
    expect(screen.getByRole('link', { name: /Los Pumas/ })).toHaveAttribute('href', '/teams/team-1')

    const plantel = screen.getByRole('region', { name: 'Plantel' })
    expect(within(plantel).getByText('2 de 5 · quedan 3 cupos')).toBeInTheDocument()
    expect(container.querySelectorAll('.pzv-ficha[data-captain="true"]')).toHaveLength(1)
    expect(container.querySelectorAll('.pzv-plantel .pzv-ficha')).toHaveLength(2)
    expect(container.querySelectorAll('.pzv-cupo')).toHaveLength(3)

    const card = screen.getByRole('region', { name: 'Enlace de invitación' })
    expect(within(card).getByRole('button', { name: 'Compartir por WhatsApp' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
    expect(within(card).getByText('Vence en 7 días o cuando se llenen los 3 cupos.')).toBeInTheDocument()
    expect(within(card).getByRole('status')).toBeEmptyDOMElement()

    const joined = screen.getByRole('region', { name: 'Entraron por el enlace' })
    const rows = within(joined).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Tomás Fuentes')
    expect(rows[0]).toHaveTextContent('mar 10 nov')
    expect(screen.getByRole('button', { name: 'Anular este enlace y crear uno nuevo' })).toBeInTheDocument()
  })

  it('sin enlace activo crea uno; sin tope de plantel muestra solo el vencimiento; lista vacía', async () => {
    vi.mocked(getTeamInvite).mockResolvedValue({ link: null, joined: [] })
    vi.mocked(createInviteLink).mockResolvedValue(makeInviteLink({ slotsLeft: null }))
    const { container } = renderScreen()

    expect(await screen.findByTestId('invite-url')).toHaveTextContent('fenix.app/i/HB-7K2M')
    expect(createInviteLink).toHaveBeenCalledWith(TOKEN, 'team-1')
    expect(screen.getByText('2 jugadores')).toBeInTheDocument()
    expect(container.querySelectorAll('.pzv-cupo')).toHaveLength(0)
    expect(screen.getByText('Vence en 7 días.')).toBeInTheDocument()
    expect(screen.getByText(/Todavía nadie/)).toBeInTheDocument()
  })

  it('dibuja como máximo 12 cupos aunque queden más', async () => {
    vi.mocked(getTeamInvite).mockResolvedValue({ link: makeInviteLink({ slotsLeft: 40 }), joined: [] })
    const { container } = renderScreen()

    expect(await screen.findByText('2 de 42 · quedan 40 cupos')).toBeInTheDocument()
    expect(container.querySelectorAll('.pzv-cupo')).toHaveLength(12)
  })

  it('compartir: usa Web Share con el texto prearmado y la URL', async () => {
    const user = userEvent.setup()
    const share = vi.fn().mockResolvedValue(undefined)
    setShare(share)
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Compartir por WhatsApp' }))

    expect(share).toHaveBeenCalledWith({
      title: 'Invitación a Los Pumas',
      text: expect.stringContaining('Los Pumas'),
      url: 'https://fenix.app/i/HB-7K2M',
    })
    expect(open).not.toHaveBeenCalled()
  })

  it('compartir: si la persona cierra la hoja de compartir no se abre nada más', async () => {
    const user = userEvent.setup()
    setShare(vi.fn().mockRejectedValue(new DOMException('cancelado', 'AbortError')))
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Compartir por WhatsApp' }))

    await waitFor(() => expect(navigator.share).toHaveBeenCalled())
    expect(open).not.toHaveBeenCalled()
  })

  it.each([
    ['Web Share falla', () => setShare(vi.fn().mockRejectedValue(new Error('no se pudo')))],
    ['no hay Web Share', () => undefined],
  ])('compartir: si %s abre wa.me con el texto prearmado', async (_case, arrange) => {
    const user = userEvent.setup()
    arrange()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Compartir por WhatsApp' }))

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        whatsappUrl('Los Pumas', 'https://fenix.app/i/HB-7K2M'),
        '_blank',
        'noopener,noreferrer',
      ),
    )
  })

  it('copiar: copia la URL completa y lo confirma en una región de estado', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Copiar enlace' }))

    const card = screen.getByRole('region', { name: 'Enlace de invitación' })
    await waitFor(() => expect(within(card).getByRole('status')).toHaveTextContent(COPIED_TEXT))
    expect(writeText).toHaveBeenCalledWith('https://fenix.app/i/HB-7K2M')
  })

  it('copiar: si el navegador no deja, explica cómo copiarlo a mano', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Copiar enlace' }))

    const card = screen.getByRole('region', { name: 'Enlace de invitación' })
    await waitFor(() => expect(within(card).getByRole('status')).toHaveTextContent(COPY_FAILED_TEXT))
  })

  it('anular: pide confirmación; "Cancelar" no toca el enlace', async () => {
    const user = userEvent.setup()
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Anular este enlace y crear uno nuevo' }))
    const dialog = screen.getByRole('dialog', { name: 'Anular el enlace' })
    expect(dialog).toHaveTextContent('Quienes ya entraron siguen en el equipo.')

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rotateInviteLink).not.toHaveBeenCalled()
    expect(screen.getByTestId('invite-url')).toHaveTextContent('fenix.app/i/HB-7K2M')
  })

  it('anular: al confirmar rota el enlace, muestra el nuevo y lo anuncia', async () => {
    const user = userEvent.setup()
    let resolveRotate: (link: InviteLink) => void = () => undefined
    vi.mocked(rotateInviteLink).mockImplementation(
      () =>
        new Promise<InviteLink>((resolve) => {
          resolveRotate = resolve
        }),
    )
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Anular este enlace y crear uno nuevo' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Anular y crear uno nuevo' }))

    expect(rotateInviteLink).toHaveBeenCalledWith(TOKEN, 'team-1')
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Procesando…' })).toBeDisabled()

    await act(async () => {
      resolveRotate(makeInviteLink({ token: 'HB-NUEVO', url: 'https://fenix.app/i/HB-NUEVO' }))
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('invite-url')).toHaveTextContent('fenix.app/i/HB-NUEVO')
    const card = screen.getByRole('region', { name: 'Enlace de invitación' })
    expect(within(card).getByRole('status')).toHaveTextContent(ROTATED_TEXT)
  })

  it.each([
    ['de red', new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'), NETWORK_ERROR_MESSAGE],
    ['inesperado', new Error('boom'), ROTATE_ERROR],
  ])('anular: un error %s cierra el diálogo, avisa y deja el enlace anterior', async (_case, error, message) => {
    const user = userEvent.setup()
    vi.mocked(rotateInviteLink).mockRejectedValue(error)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Anular este enlace y crear uno nuevo' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Anular y crear uno nuevo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('invite-url')).toHaveTextContent('fenix.app/i/HB-7K2M')
  })

  it('anular: un 401 cierra la sesión y manda al login', async () => {
    const user = userEvent.setup()
    vi.mocked(rotateInviteLink).mockRejectedValue(new ApiError('Sesión expirada', 401))
    const { router } = renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Anular este enlace y crear uno nuevo' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Anular y crear uno nuevo' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(logout).toHaveBeenCalled()
  })

  it.each([
    [new ApiError('Forbidden', 403), TEAM_INVITE_FORBIDDEN],
    [new ApiError('Not found', 404), TEAM_INVITE_NO_ACCESS],
    [new Error('boom'), TEAM_INVITE_LOAD_ERROR],
  ])('error al cargar (%s): se anuncia en español', async (error, message) => {
    vi.mocked(getTeamInvite).mockRejectedValue(error)
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByTestId('invite-url')).not.toBeInTheDocument()
  })

  it('AC-5: error de red al cargar y "Reintentar" vuelve a pedir todo', async () => {
    const user = userEvent.setup()
    vi.mocked(getTeam).mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByTestId('invite-url')).toBeInTheDocument()
    expect(getTeam).toHaveBeenCalledTimes(2)
  })

  it('si crear el enlace falla, se muestra el error de carga', async () => {
    vi.mocked(getTeamInvite).mockResolvedValue({ link: null, joined: [] })
    vi.mocked(createInviteLink).mockRejectedValue(new ApiError('Forbidden', 403))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(TEAM_INVITE_FORBIDDEN)
  })

  it('un 401 al cargar cierra la sesión y manda al login', async () => {
    vi.mocked(getTeamInvite).mockRejectedValue(new ApiError('Sesión expirada', 401))
    const { router } = renderScreen()

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(logout).toHaveBeenCalled()
  })

  it('sin sesión la ruta redirige al login (RequireAuth)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    const router = createMemoryRouter(routes, { initialEntries: [PATH] })
    render(
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>,
    )

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(getTeamInvite).not.toHaveBeenCalled()
  })

  it('al salir de la pantalla durante la carga no pinta nada después', async () => {
    let rejectTeam: (error: unknown) => void = () => undefined
    vi.mocked(getTeam).mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectTeam = reject
        }),
    )
    const { unmount } = renderScreen()
    await screen.findByRole('status', { name: 'Cargando enlace de invitación' })

    unmount()
    await act(async () => {
      rejectTeam(new DOMException('abortado', 'AbortError'))
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
