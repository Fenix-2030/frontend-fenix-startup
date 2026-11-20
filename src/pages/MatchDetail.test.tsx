import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { renderCartels } from '../features/cartel/renderCartel'
import { acceptMatch, cancelMatch, getMatch, rejectMatch } from '../services/matches'
import type { MatchDetail, MatchViewer } from '../services/matches'
import { makeMatchDetail } from '../test/matches-fixtures'
import { formatLongDay, formatTime } from '../utils/matchSchedule'

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  getMatch: vi.fn(),
  createMatch: vi.fn(),
  acceptMatch: vi.fn(),
  rejectMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))

// SCRUM-81: jsdom no tiene Canvas 2D; el cartel se genera con un doble (renderCartel.test cubre el dibujo).
vi.mock('../features/cartel/renderCartel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/cartel/renderCartel')>()),
  renderCartels: vi.fn(() => Promise.resolve({ post: new Blob(['post']), story: new Blob(['story']) })),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

const RIVAL_CAPTAIN: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: true, canReject: true, canCancel: false }
const OWNER: MatchViewer = { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: true }
const RIVAL_PLAYER: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: false, canReject: false, canCancel: false }

const SEEN_KEY = 'fenix:versus-visto:m-1'
const PAST_START = '2020-01-04T21:00:00.000Z'
const PAST_END = '2020-01-04T22:30:00.000Z'

function renderDetail(id = 'm-1') {
  const router = createMemoryRouter(routes, { initialEntries: [`/partidos/${encodeURIComponent(id)}`] })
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
  return { logout, user: userEvent.setup(), container: view.container }
}

/** Promesa controlable para observar el estado optimista antes de la respuesta. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** `matchMedia` falso con cambio en vivo de "reducir movimiento". */
function stubReducedMotion(initial: boolean) {
  let reduce = initial
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('prefers-reduced-motion') ? reduce : false
    },
    media: query,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
  }))
  return {
    set(value: boolean) {
      reduce = value
      act(() => listeners.forEach((cb) => cb()))
    },
  }
}

const title = () => screen.getByRole('heading', { level: 1 })
/** Región `aria-live` del detalle (anuncia el resultado de las acciones). */
const live = () => document.querySelector('.pzd p[aria-live="polite"]')
const cartel = (container: HTMLElement) => container.querySelector('.pzd-cartel') as HTMLElement

describe('/partidos/:matchId (detalle del desafío, SCRUM-126)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    // Por defecto la revelación ya se vio; los tests de AC-1 la limpian.
    window.localStorage.setItem(SEEN_KEY, '1')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('versus: escena aria-hidden con resumen sr-only, cancha enlazada, horario y organizador', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: OWNER }))
    const { container } = renderDetail()

    expect(await screen.findByRole('heading', { level: 1, name: 'Esperando respuesta' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveClass('pzd')
    expect(cartel(container)).toHaveAttribute('aria-hidden', 'true')
    expect(
      screen.getByText('Halcones contra Leones, Cancha Ñuñoa, sábado 26 de octubre, 18:00, 90 minutos'),
    ).toBeInTheDocument()
    expect(screen.getByText('Fútbol · Propuesto')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cancha Ñuñoa' })).toHaveAttribute('href', '/venues/v-1')
    expect(screen.getByText('Av. Grecia 2001')).toBeInTheDocument()
    expect(screen.getByText('18:00–19:30 h')).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Leones lo recibe en su bandeja de Fénix y lo acepta o lo rechaza.')).toBeInTheDocument()
    expect(getMatch).toHaveBeenCalledWith('at-1', 'm-1', expect.anything())
    expect(getMatch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['propuesto', true],
    ['confirmado', true],
    ['rechazado', false],
    ['cancelado', false],
  ] as const)('SCRUM-227 · partido %s: acceso a la convocatoria = %s (sin pedir su endpoint)', async (status, shown) => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status, viewer: RIVAL_PLAYER }))
    renderDetail()

    await screen.findByRole('heading', { level: 1 })
    const link = screen.queryByRole('link', { name: 'Ver convocatoria' })
    if (shown) {
      expect(link).toHaveAttribute('href', '/partidos/m-1/convocatoria')
      expect(link).not.toHaveClass('pzc-cta')
    } else {
      expect(link).toBeNull()
    }
    expect(getMatch).toHaveBeenCalledTimes(1)
  })

  it('comuna: usa venue.comuna.nombre (SCRUM-123) y, sin ella, la ciudad', async () => {
    vi.mocked(getMatch).mockResolvedValueOnce(
      makeMatchDetail({
        viewer: OWNER,
        venue: { id: 'v-1', name: 'Cancha Ñuñoa', address: 'Av. Grecia 2001', city: 'Santiago', comuna: { id: 'nunoa', nombre: 'Ñuñoa' } },
      }),
    )
    const first = renderDetail()
    await screen.findByRole('heading', { level: 1 })
    expect(within(cartel(first.container)).getByText('Ñuñoa')).toBeInTheDocument()
    expect(within(cartel(first.container)).queryByText('Santiago')).not.toBeInTheDocument()
  })

  it('comuna: sin venue.comuna muestra la ciudad', async () => {
    vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: OWNER }))
    const { container } = renderDetail()
    await screen.findByRole('heading', { level: 1 })
    expect(within(cartel(container)).getByText('Santiago')).toBeInTheDocument()
  })

  it('escudo: logo del equipo y, si falla, iniciales', async () => {
    vi.mocked(getMatch).mockResolvedValue(
      makeMatchDetail({
        viewer: OWNER,
        teams: [
          { id: 'team-1', name: 'Halcones del Barrio', sport: 'futbol', logoUrl: 'https://img.test/h.png', side: 'proponente' },
          { id: 'team-2', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'rival' },
        ],
      }),
    )
    const { container } = renderDetail()
    await screen.findByRole('heading', { level: 1 })
    const logo = container.querySelector('.pzd-escudo__logo') as HTMLImageElement
    expect(logo).toHaveAttribute('src', 'https://img.test/h.png')
    expect(within(cartel(container)).getByText('LE')).toBeInTheDocument()
    act(() => {
      logo.dispatchEvent(new Event('error'))
    })
    expect(within(cartel(container)).getByText('HD')).toBeInTheDocument()
    expect(container.querySelector('.pzd-escudo__logo')).toBeNull()
  })

  describe('AC-1 · revelación versus una vez por desafío', () => {
    beforeEach(() => {
      window.localStorage.clear()
    })

    it('primera vez del capitán rival: "Saltar" en el dock; Aceptar y Rechazar aparecen al saltar', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      const { user, container } = renderDetail()

      const skip = await screen.findByRole('button', { name: 'Saltar' })
      expect(cartel(container)).toHaveAttribute('data-reveal')
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('1')

      await user.click(skip)
      expect(screen.getByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Rechazar' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(cartel(container)).not.toHaveAttribute('data-reveal')
      await waitFor(() => expect(title()).toHaveFocus())
    })

    it('al terminar la revelación (1,2 s) aparecen Aceptar y Rechazar', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      renderDetail()
      expect(await screen.findByRole('button', { name: 'Saltar' })).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Aceptar' }, { timeout: 2500 })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
    })

    it('si "Saltar" tenía el foco cuando termina la revelación, el foco pasa al título', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      renderDetail()
      const skip = await screen.findByRole('button', { name: 'Saltar' })
      act(() => skip.focus())
      expect(skip).toHaveFocus()
      expect(await screen.findByRole('button', { name: 'Aceptar' }, { timeout: 2500 })).toBeInTheDocument()
      await waitFor(() => expect(title()).toHaveFocus())
    })

    it('segunda vez en el mismo dispositivo: entra directo al estado final', async () => {
      window.localStorage.setItem(SEEN_KEY, '1')
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      const { container } = renderDetail()
      expect(await screen.findByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(cartel(container)).not.toHaveAttribute('data-reveal')
    })

    it('sin localStorage disponible: la revelación se juega igual y no rompe', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('bloqueado')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('bloqueado')
      })
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      renderDetail()
      expect(await screen.findByRole('button', { name: 'Saltar' })).toBeInTheDocument()
    })

    it('sin localStorage, una relectura no repite la revelación (memoria del montaje)', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('bloqueado')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('bloqueado')
      })
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Ese horario ya lo tomó otro partido en esta cancha', 409))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Saltar' }))
      await user.click(screen.getByRole('button', { name: 'Aceptar' }))
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Aceptar' })).toBeEnabled()
    })

    it('el proponente no ve revelación', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: OWNER }))
      renderDetail()
      expect(await screen.findByRole('button', { name: 'Retirar desafío' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
    })

    it('AC-7: con "reducir movimiento" la versión es estática y completa (sin Saltar)', async () => {
      stubReducedMotion(true)
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      const { container } = renderDetail()
      expect(await screen.findByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(container.querySelector('.pzd')).toHaveAttribute('data-motion', 'static')
    })

    it('AC-7: si "reducir movimiento" cambia durante la revelación, salta al estado final', async () => {
      const motion = stubReducedMotion(false)
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      const { container } = renderDetail()
      expect(await screen.findByRole('button', { name: 'Saltar' })).toBeInTheDocument()
      expect(container.querySelector('.pzd')).toHaveAttribute('data-motion', 'full')

      motion.set(true)
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
      // Volver a movimiento completo no repite la revelación.
      motion.set(false)
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
    })
  })

  describe('AC-2 · aceptar (optimista) y 409', () => {
    it('"Aceptar" pasa a "¡Se juega!" con el sello antes de la respuesta y lo anuncia al llegar el 200', async () => {
      const pending = deferred<MatchDetail>()
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockReturnValue(pending.promise)
      const { user, container } = renderDetail()

      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(title()).toHaveTextContent('¡Se juega!')
      expect(container.querySelector('.pzd-stamp')).toHaveTextContent('Confirmado')
      expect(cartel(container)).toHaveAttribute('data-celebrate')
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
      await waitFor(() => expect(title()).toHaveFocus())

      await act(async () => {
        pending.resolve(makeMatchDetail({ status: 'confirmado', viewer: RIVAL_PLAYER }))
      })
      expect(acceptMatch).toHaveBeenCalledWith('at-1', 'm-1')
      expect(screen.getByText('Fútbol · Confirmado')).toBeInTheDocument()
      expect(screen.getByText('¡Se juega! El desafío quedó confirmado.')).toHaveAttribute('aria-live', 'polite')
      expect(getMatch).toHaveBeenCalledTimes(1)
    })

    const WITHDRAWN = { byTeamSide: 'proponente', at: '2026-10-21T00:00:00.000Z', late: false } as const
    it.each([
      ['confirmado', 'Este desafío ya fue aceptado', null],
      ['rechazado', 'Este desafío ya fue rechazado', null],
      ['cancelado', 'Halcones canceló el desafío', WITHDRAWN],
    ] as const)('409 "ya no está pendiente": revierte, muestra el mensaje y relee (%s)', async (status, heading, cancellation) => {
      const pending = deferred<MatchDetail>()
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
        .mockReturnValueOnce(pending.promise)
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('El partido ya no está pendiente de respuesta', 409))
      const { user, container } = renderDetail()

      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('El partido ya no está pendiente de respuesta')
      expect(within(alert).getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
      // Revertido mientras llega la relectura: vuelve el estado pendiente, sin sello.
      expect(title()).toHaveTextContent('Te desafiaron')
      expect(container.querySelector('.pzd-stamp')).toBeNull()

      await act(async () => {
        pending.resolve(makeMatchDetail({ status, viewer: RIVAL_PLAYER, cancellation }))
      })
      expect(title()).toHaveTextContent(heading)
      expect(getMatch).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    })

    it('409 "horario tomado" (SCRUM-18): mensaje, relectura y el desafío sigue pendiente', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Ese horario ya lo tomó otro partido en esta cancha', 409))
      const { user } = renderDetail()

      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Ese horario ya lo tomó otro partido en esta cancha. El desafío sigue pendiente.',
      )
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
      expect(title()).toHaveTextContent('Te desafiaron')
      expect(screen.getByRole('button', { name: 'Aceptar' })).toBeEnabled()
    })

    it('409 "equipo archivado": copy de §2', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Uno de los equipos está archivado', 409))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Este desafío ya no se puede responder. Uno de los equipos está archivado.',
      )
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
    })

    it('409 "su fecha pasó" (SCRUM-95): revierte y, releído, "La fecha ya pasó" sin botones', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
        .mockResolvedValueOnce(makeMatchDetail({ startAt: PAST_START, endAt: PAST_END, viewer: RIVAL_PLAYER }))
      vi.mocked(acceptMatch).mockRejectedValue(
        new ApiError('El partido ya no se puede responder porque su fecha pasó', 409),
      )
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El partido ya no se puede responder porque su fecha pasó',
      )
      await waitFor(() => expect(title()).toHaveTextContent('La fecha ya pasó'))
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
    })

    it('error 500 al aceptar: revierte y muestra el mensaje, sin relectura', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Error interno', 500))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Error interno')
      expect(within(alert).queryByRole('link')).not.toBeInTheDocument()
      expect(title()).toHaveTextContent('Te desafiaron')
      expect(screen.getByRole('button', { name: 'Aceptar' })).toBeEnabled()
      expect(getMatch).toHaveBeenCalledTimes(1)
    })

    it('403 al aceptar (cambió la capitanía): mensaje y relectura', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_PLAYER }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Solo el capitán puede aceptar', 403))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Solo el capitán puede aceptar')
      await waitFor(() => expect(title()).toHaveTextContent('Tu capitán decide'))
    })

    it('404 al aceptar → "No encontramos este partido" sin acciones', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Partido no encontrado', 404))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(await screen.findByText('No encontramos este partido')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    })

    it('401 al aceptar cierra la sesión', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockRejectedValue(new ApiError('Sesión inválida', 401))
      const { user, logout } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })
  })

  describe('AC-3 · rechazar con confirmación', () => {
    it('diálogo "¿Rechazar este desafío?": Escape y "Volver" no rechazan y devuelven el foco', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      const { user, container } = renderDetail()

      const reject = await screen.findByRole('button', { name: 'Rechazar' })
      await user.click(reject)
      const dialog = screen.getByRole('dialog', { name: '¿Rechazar este desafío?' })
      expect(dialog).toHaveTextContent('No se puede deshacer.')
      expect(container.querySelector('.pzd > div')).toHaveAttribute('inert')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(container.querySelector('.pzd > div')).not.toHaveAttribute('inert')
      await waitFor(() => expect(reject).toHaveFocus())

      await user.click(reject)
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Volver' }))
      expect(rejectMatch).not.toHaveBeenCalled()
    })

    it('al confirmar → "Será en otra" (sin sello) y se anuncia', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(rejectMatch).mockResolvedValue(makeMatchDetail({ status: 'rechazado', viewer: RIVAL_PLAYER }))
      const { user, container } = renderDetail()

      await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rechazar' }))
      expect(title()).toHaveTextContent('Será en otra')
      expect(await screen.findByText('Será en otra. Halcones lo verá en su bandeja de Fénix.')).toBeInTheDocument()
      expect(rejectMatch).toHaveBeenCalledWith('at-1', 'm-1')
      expect(screen.getByText('Halcones lo verá en su bandeja de Fénix.')).toBeInTheDocument()
      expect(container.querySelector('.pzd-stamp')).toBeNull()
      expect(cartel(container)).toHaveAttribute('data-outcome', 'quiet')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(title()).toHaveFocus())
    })

    it('409 al rechazar: revierte y relee', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
        .mockResolvedValueOnce(makeMatchDetail({ status: 'confirmado', viewer: RIVAL_PLAYER }))
      vi.mocked(rejectMatch).mockRejectedValue(new ApiError('El partido ya no está pendiente de respuesta', 409))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rechazar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('El partido ya no está pendiente de respuesta')
      await waitFor(() => expect(title()).toHaveTextContent('Este desafío ya fue aceptado'))
    })
  })

  describe('AC-4 · jugador y proponente', () => {
    it('jugador del rival: versus en modo lectura con "Tu capitán decide"', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_PLAYER }))
      const { container } = renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: 'Tu capitán decide' })).toBeInTheDocument()
      expect(cartel(container)).toHaveAttribute('data-outcome', 'pending')
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
      expect(screen.getAllByRole('link', { name: 'Ver mis desafíos' })).toHaveLength(1)
    })

    it('proponente: "Retirar desafío" con confirmación; 204 → "Cancelaste este desafío" y relee', async () => {
      const reread = deferred<MatchDetail>()
      vi.mocked(getMatch).mockResolvedValueOnce(makeMatchDetail({ viewer: OWNER })).mockReturnValueOnce(reread.promise)
      vi.mocked(cancelMatch).mockResolvedValue(undefined)
      const { user } = renderDetail()

      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      const dialog = screen.getByRole('dialog', { name: '¿Retirar este desafío?' })
      expect(dialog).toHaveTextContent('No se puede deshacer.')
      await user.click(within(dialog).getByRole('button', { name: 'Retirar desafío' }))

      // Vista provisional tras el 204, antes de que llegue la relectura.
      expect(await screen.findByRole('heading', { level: 1, name: 'Cancelaste este desafío' })).toBeInTheDocument()
      expect(live()).toHaveTextContent(/^Cancelaste este desafío$/)
      expect(cancelMatch).toHaveBeenCalledWith('at-1', 'm-1')
      expect(getMatch).toHaveBeenCalledTimes(2)

      await act(async () => {
        reread.resolve(
          makeMatchDetail({
            status: 'cancelado',
            viewer: { ...OWNER, canCancel: false },
            cancellation: { byTeamSide: 'proponente', at: '2026-10-21T00:00:00.000Z', late: false },
          }),
        )
      })
      expect(title()).toHaveTextContent('Cancelaste este desafío')
      expect(screen.queryByRole('button', { name: 'Retirar desafío' })).not.toBeInTheDocument()
      await waitFor(() => expect(title()).toHaveFocus())
    })

    it('"Volver" en la confirmación de retirar no retira y devuelve el foco al botón', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: OWNER }))
      const { user } = renderDetail()
      const withdraw = await screen.findByRole('button', { name: 'Retirar desafío' })
      await user.click(withdraw)
      await user.click(within(screen.getByRole('dialog', { name: '¿Retirar este desafío?' })).getByRole('button', { name: 'Volver' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(cancelMatch).not.toHaveBeenCalled()
      expect(title()).toHaveTextContent('Esperando respuesta')
      await waitFor(() => expect(withdraw).toHaveFocus())
    })

    it('retirar con 409: mensaje y relectura', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(makeMatchDetail({ viewer: OWNER }))
        .mockResolvedValueOnce(makeMatchDetail({ status: 'confirmado', viewer: { ...OWNER, canCancel: false } }))
      vi.mocked(cancelMatch).mockRejectedValue(new ApiError('El partido ya no está pendiente de respuesta', 409))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('El partido ya no está pendiente de respuesta')
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('retirar con 500: mensaje, sin relectura y el modal se cierra', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: OWNER }))
      vi.mocked(cancelMatch).mockRejectedValue(new ApiError('Error interno', 500))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(getMatch).toHaveBeenCalledTimes(1)
    })
  })

  describe('AC-5 y AC-6 · estados sin respuesta', () => {
    it('AC-5: propuesto con fecha pasada → "La fecha ya pasó", sin botones ni revelación', async () => {
      window.localStorage.clear()
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({ startAt: PAST_START, endAt: PAST_END, viewer: RIVAL_CAPTAIN }),
      )
      const { container } = renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: 'La fecha ya pasó' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument()
      expect(cartel(container)).toHaveAttribute('data-outcome', 'quiet')
    })

    it('AC-6: rechazado → "Será en otra" sin acciones', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status: 'rechazado', viewer: OWNER }))
      renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: 'Será en otra' })).toBeInTheDocument()
      expect(screen.queryByText(/lo verá en su bandeja/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Retirar|Cancelar|Aceptar|Rechazar/ })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
    })

    it.each([
      ['proponente', RIVAL_PLAYER, 'Halcones canceló el desafío'],
      ['rival', { ...OWNER, isOwner: false, canCancel: false }, 'Leones canceló el desafío'],
      ['rival', OWNER, 'Leones canceló el desafío'],
      ['proponente', OWNER, 'Cancelaste este desafío'],
      ['rival', { ...RIVAL_PLAYER, canCancel: false }, 'Tu equipo canceló el desafío'],
      ['proponente', { ...OWNER, isOwner: false }, 'Tu equipo canceló el desafío'],
    ] as const)('AC-6: cancelado por %s (texto neutro) → "%s"', async (byTeamSide, viewer, heading) => {
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({
          status: 'cancelado',
          viewer: { ...viewer, canCancel: false },
          cancellation: { byTeamSide, at: '2026-10-21T00:00:00.000Z', late: false },
        }),
      )
      renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Retirar|Cancelar|Aceptar|Rechazar/ })).not.toBeInTheDocument()
    })

    it('AC-6: cancelado legado sin cancellation → "Partido cancelado"', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status: 'cancelado', viewer: RIVAL_PLAYER, cancellation: null }))
      renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: 'Partido cancelado' })).toBeInTheDocument()
      expect(screen.queryByText(/Cancelado por el equipo/)).not.toBeInTheDocument()
    })

    it('AC-6: partido legado sin rival → "A este desafío le falta el rival. No se puede responder."', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({
          viewer: RIVAL_CAPTAIN,
          teams: [{ id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: null }],
        }),
      )
      const { container } = renderDetail()
      expect(
        await screen.findByRole('heading', { level: 1, name: 'A este desafío le falta el rival' }),
      ).toBeInTheDocument()
      expect(screen.getByText('No se puede responder.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
      expect(within(cartel(container)).getByText('Sin rival')).toBeInTheDocument()
      expect(screen.getByText(/^Halcones, desafío sin rival, Cancha Ñuñoa, /)).toBeInTheDocument()
    })

    it('AC-6: 404 → mensaje y enlace a la bandeja (id codificado)', async () => {
      vi.mocked(getMatch).mockRejectedValue(new ApiError('Partido no encontrado', 404))
      renderDetail('a/b')
      expect(await screen.findByText('No encontramos este partido')).toBeInTheDocument()
      expect(getMatch).toHaveBeenCalledWith('at-1', 'a/b', expect.anything())
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
    })

    it('confirmado al abrir: "¡Se juega!" con el sello quieto (sin celebración)', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status: 'confirmado', viewer: RIVAL_PLAYER, sport: 'basquetbol' }))
      const { container } = renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: '¡Se juega!' })).toBeInTheDocument()
      expect(container.querySelector('.pzd-stamp')).toBeInTheDocument()
      expect(container.querySelector('.pzd-ball--basket')).toBeInTheDocument()
      expect(cartel(container)).not.toHaveAttribute('data-celebrate')
    })
  })

  it('carga: esqueleto y estado "Cargando desafío"', async () => {
    vi.mocked(getMatch).mockReturnValue(new Promise(() => {}))
    const { container } = renderDetail()
    expect(await screen.findByRole('status', { name: 'Cargando desafío' })).toBeInTheDocument()
    expect(container.querySelector('.pzd-skeleton')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('error de carga → Reintentar', async () => {
    vi.mocked(getMatch)
      .mockRejectedValueOnce(new ApiError('Error interno', 500))
      .mockResolvedValueOnce(makeMatchDetail({ viewer: RIVAL_PLAYER }))
    const { user } = renderDetail()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tu capitán decide' })).toBeInTheDocument()
  })

  it('401 cierra la sesión', async () => {
    vi.mocked(getMatch).mockRejectedValue(new ApiError('Sesión inválida', 401))
    const { logout } = renderDetail()
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })

  describe('SCRUM-63 · cancelar un confirmado y cancelación tardía', () => {
    // Reloj fijo: el partido de los tests empieza 2030-10-26T21:00Z.
    const NOW = new Date('2030-10-20T12:00:00.000Z')
    const START = '2030-10-26T21:00:00.000Z'
    const END = '2030-10-26T22:30:00.000Z'
    const RIVAL_CAPTAIN_CONFIRMED: MatchViewer = {
      isOwner: false,
      myTeamSide: 'rival',
      canAccept: false,
      canReject: false,
      canCancel: true,
    }
    const LATE_WARNING = 'Faltan menos de 24 horas para el partido: la cancelación quedará registrada como tardía.'

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(NOW)
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    function confirmed(viewer: MatchViewer, startAt = START, endAt = END) {
      return makeMatchDetail({ status: 'confirmado', startAt, endAt, viewer })
    }

    it('AC-05: el capitán rival de un confirmado (canCancel=true) ve "Cancelar partido"', async () => {
      vi.mocked(getMatch).mockResolvedValue(confirmed(RIVAL_CAPTAIN_CONFIRMED))
      renderDetail()
      expect(await screen.findByRole('button', { name: 'Cancelar partido' })).toBeInTheDocument()
    })

    it('AC-05: un jugador del rival o un partido ya empezado (canCancel=false) no lo ven', async () => {
      vi.mocked(getMatch).mockResolvedValue(confirmed({ ...RIVAL_CAPTAIN_CONFIRMED, canCancel: false }))
      renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: '¡Se juega!' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cancelar partido' })).not.toBeInTheDocument()
    })

    it('AC-06: a menos de 24 h el modal avisa la cancelación tardía', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        confirmed(RIVAL_CAPTAIN_CONFIRMED, '2030-10-21T08:00:00.000Z', '2030-10-21T09:30:00.000Z'),
      )
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Cancelar partido' }))
      expect(screen.getByRole('dialog', { name: 'Cancelar partido' })).toHaveTextContent(LATE_WARNING)
    })

    it('AC-06: a más de 24 h el modal no avisa', async () => {
      vi.mocked(getMatch).mockResolvedValue(confirmed(RIVAL_CAPTAIN_CONFIRMED))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Cancelar partido' }))
      expect(screen.getByRole('dialog', { name: 'Cancelar partido' })).not.toHaveTextContent(LATE_WARNING)
    })

    it('AC-06: un propuesto a menos de 24 h no avisa (la tardía es solo de confirmados)', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({ startAt: '2030-10-21T08:00:00.000Z', endAt: '2030-10-21T09:30:00.000Z', viewer: OWNER }),
      )
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      expect(screen.getByRole('dialog', { name: '¿Retirar este desafío?' })).not.toHaveTextContent(LATE_WARNING)
    })

    it('AC-06: DELETE 409 "ya empezó" → mensaje y relectura del detalle', async () => {
      vi.mocked(getMatch)
        .mockResolvedValueOnce(confirmed(RIVAL_CAPTAIN_CONFIRMED))
        .mockResolvedValueOnce(confirmed({ ...RIVAL_CAPTAIN_CONFIRMED, canCancel: false }))
      vi.mocked(cancelMatch).mockRejectedValue(new ApiError('El partido ya empezó y no se puede cancelar', 409))
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Cancelar partido' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar partido' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('El partido ya empezó y no se puede cancelar')
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancelar partido' })).not.toBeInTheDocument())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // El 409 de cancelar un confirmado no es "ya fue aceptado": sigue "¡Se juega!".
      expect(title()).toHaveTextContent('¡Se juega!')
      expect(within(screen.getByRole('alert')).queryByRole('link')).not.toBeInTheDocument()
    })

    it('el capitán rival cancela un confirmado (204): no reaparece el botón y se muestra la cancelación releída', async () => {
      const at = '2030-10-20T12:00:00.000Z'
      const reread = deferred<MatchDetail>()
      vi.mocked(getMatch).mockResolvedValueOnce(confirmed(RIVAL_CAPTAIN_CONFIRMED)).mockReturnValueOnce(reread.promise)
      vi.mocked(cancelMatch).mockResolvedValue(undefined)
      const { user } = renderDetail()
      await user.click(await screen.findByRole('button', { name: 'Cancelar partido' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar partido' }))
      // Vista provisional tras el 204: el capitán rival (no owner) canceló por su equipo.
      expect(await screen.findByRole('heading', { level: 1, name: 'Tu equipo canceló el desafío' })).toBeInTheDocument()
      expect(live()).toHaveTextContent(/^Tu equipo canceló el desafío$/)
      expect(screen.getByText('Cancelado por el equipo rival')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cancelar partido' })).not.toBeInTheDocument()
      expect(cancelMatch).toHaveBeenCalledWith('at-1', 'm-1')

      await act(async () => {
        reread.resolve(
          makeMatchDetail({
            status: 'cancelado',
            viewer: { ...RIVAL_CAPTAIN_CONFIRMED, canCancel: false },
            cancellation: { byTeamSide: 'rival', at, late: false },
          }),
        )
      })
      expect(screen.getByRole('heading', { level: 1, name: 'Tu equipo canceló el desafío' })).toBeInTheDocument()
      expect(screen.getByText('Cancelado por el equipo rival')).toBeInTheDocument()
    })

    it('AC-07: cancellation rival tardía → "Cancelado por el equipo rival · cancelación tardía" con fecha y hora', async () => {
      const at = '2030-10-26T12:40:00.000Z'
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({ status: 'cancelado', viewer: RIVAL_PLAYER, cancellation: { byTeamSide: 'rival', at, late: true } }),
      )
      renderDetail()
      expect(await screen.findByText('Cancelado por el equipo rival · cancelación tardía')).toBeInTheDocument()
      expect(screen.getByText(`${formatLongDay(at)} · ${formatTime(new Date(at))} h`)).toBeInTheDocument()
    })

    it('AC-07: cancellation del proponente a tiempo → "Cancelado por el equipo que propuso"', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({
          status: 'cancelado',
          viewer: RIVAL_PLAYER,
          cancellation: { byTeamSide: 'proponente', at: '2030-10-20T12:00:00.000Z', late: false },
        }),
      )
      renderDetail()
      expect(await screen.findByText('Cancelado por el equipo que propuso')).toBeInTheDocument()
      expect(screen.queryByText(/cancelación tardía/)).not.toBeInTheDocument()
    })
  })

  describe('SCRUM-81 · cartel del partido compartible', () => {
    const cartelHeading = () => screen.queryByRole('heading', { level: 2, name: 'Tu cartel del partido' })

    it.each([
      ['capitán rival', RIVAL_CAPTAIN],
      ['jugador rival', RIVAL_PLAYER],
      ['organizador (proponente)', OWNER],
    ])('confirmado: "Tu cartel del partido" para %s, con vista previa y sin otra llamada a la API', async (_, viewer) => {
      vi.mocked(getMatch).mockResolvedValue(
        makeMatchDetail({
          status: 'confirmado',
          viewer: { ...viewer, canAccept: false, canReject: false },
          venue: { id: 'v-1', name: 'Cancha Ñuñoa', address: 'Av. Grecia 2001', city: 'Santiago', comuna: { id: 'nunoa', nombre: 'Ñuñoa' } },
        }),
      )
      renderDetail()
      expect(await screen.findByRole('heading', { level: 2, name: 'Tu cartel del partido' })).toBeInTheDocument()
      expect(
        await screen.findByRole('img', {
          name: 'Cartel del partido: Halcones contra Leones, en Cancha Ñuñoa, Ñuñoa, sábado 26 de octubre a las 18:00. Fénix.',
        }),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Descargar cartel' })).toBeInTheDocument()
      expect(renderCartels).toHaveBeenCalledTimes(1)
      expect(vi.mocked(renderCartels).mock.calls[0][0]).toEqual({
        proponente: { name: 'Halcones', logoUrl: null },
        rival: { name: 'Leones', logoUrl: null },
        venue: 'Cancha Ñuñoa',
        comuna: 'Ñuñoa',
        day: 'sábado 26 de octubre',
        hour: '18:00',
      })
      expect(getMatch).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['propuesto', RIVAL_CAPTAIN],
      ['rechazado', RIVAL_PLAYER],
      ['cancelado', OWNER],
    ] as const)('sin cartel en un desafío %s', async (status, viewer) => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status, viewer }))
      renderDetail()
      await screen.findByRole('heading', { level: 1 })
      expect(cartelHeading()).not.toBeInTheDocument()
      expect(renderCartels).not.toHaveBeenCalled()
    })

    it('sin cartel para quien no es miembro de ninguno de los dos equipos', async () => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status: 'confirmado', viewer: { ...RIVAL_PLAYER, myTeamSide: null } }))
      renderDetail()
      expect(await screen.findByRole('heading', { level: 1, name: '¡Se juega!' })).toBeInTheDocument()
      expect(cartelHeading()).not.toBeInTheDocument()
    })

    it('tras "¡Se juega!" aparece el cartel y la respuesta del servidor no lo vuelve a generar', async () => {
      const pending = deferred<MatchDetail>()
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ viewer: RIVAL_CAPTAIN }))
      vi.mocked(acceptMatch).mockReturnValue(pending.promise)
      const { user } = renderDetail()

      expect(cartelHeading()).not.toBeInTheDocument()
      await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
      expect(cartelHeading()).toBeInTheDocument()
      await act(async () => {
        pending.resolve(makeMatchDetail({ status: 'confirmado', viewer: RIVAL_PLAYER }))
      })
      expect(await screen.findByRole('button', { name: 'Descargar cartel' })).toBeInTheDocument()
      expect(renderCartels).toHaveBeenCalledTimes(1)
    })
  })

  describe('SCRUM-198 · estado del cierre en el detalle (AC-5)', () => {
    const ended = { status: 'confirmado', startAt: PAST_START, endAt: PAST_END, viewer: { ...OWNER, canCancel: false } } as const
    const base = { myReport: null, rivalReport: null, result: null }
    const cartelHeading = () => screen.queryByRole('heading', { level: 2, name: 'Tu cartel del partido' })

    it.each(
      ([
      [{ ...base, status: 'PENDING' }, 'El partido ya terminó', 'Falta el resultado', 'El partido ya terminó. Carga el marcador para cerrarlo.', 'Cargar el resultado'],
      [
        { ...base, status: 'WAITING_ME', rivalReport: { home: 1, away: 0, notPlayed: false } },
        'El partido ya terminó',
        'Falta el resultado',
        'Leones ya cargó su marcador. Falta el tuyo.',
        'Cargar el resultado',
      ],
      [
        { ...base, status: 'WAITING_RIVAL', myReport: { home: 3, away: 2, notPlayed: false } },
        'El partido ya terminó',
        'Esperando al rival',
        'Tú cargaste: Halcones 3, Leones 2. Falta el otro capitán.',
        'Ver el resultado enviado',
      ],
      [
        { status: 'DISPUTED', myReport: { home: 3, away: 2, notPlayed: false }, rivalReport: { notPlayed: true }, result: null },
        'El partido ya terminó',
        'En disputa',
        'Los marcadores no coinciden. Mientras tanto no cuenta para el historial.',
        'Resolver los marcadores',
      ],
      [{ ...base, status: 'PLAYED', result: { home: 3, away: 2 } }, 'Partido jugado', 'Jugado', 'Halcones 3, Leones 2', 'Ver el resultado'],
      [{ ...base, status: 'NOT_PLAYED' }, 'El partido no se jugó', 'No jugado', 'Los dos capitanes avisaron que el partido no se jugó.', 'Ver el cierre'],
      ] as const).map((row) => [row[0].status, ...row] as const),
    )('%s: título, etiqueta, texto y enlace al cierre', async (_status, closure, heading, label, text, cta) => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ ...ended, closure }))
      renderDetail()

      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: label })).toBeInTheDocument()
      expect(screen.getByText(`Fútbol · ${label}`)).toBeInTheDocument()
      expect(screen.getByText(text)).toBeInTheDocument()
      // Se llega al cierre desde el detalle (AC-1).
      expect(screen.getByRole('link', { name: cta })).toHaveAttribute('href', '/partidos/m-1/resultado')
      // Terminado el partido, el cartel "¡Se juega!" ya no se ofrece.
      expect(cartelHeading()).not.toBeInTheDocument()
      expect(renderCartels).not.toHaveBeenCalled()
    })

    it.each([
      ['ausente', undefined],
      ['null', null],
      ['ilegible', { status: 'PLAYED' }],
    ])('`closure` %s: el detalle queda como antes, sin nada del cierre', async (_name, closure) => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ status: 'confirmado', viewer: OWNER, closure: closure as never }))
      renderDetail()

      expect(await screen.findByRole('heading', { level: 1, name: '¡Se juega!' })).toBeInTheDocument()
      expect(screen.getByText('Fútbol · Confirmado')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /resultado/i })).not.toBeInTheDocument()
      expect(cartelHeading()).toBeInTheDocument()
      // SCRUM-229: sin cierre tampoco hay acceso a la asistencia.
      expect(screen.queryByRole('link', { name: /Quiénes llegaron/ })).not.toBeInTheDocument()
    })

    it.each([
      ['PENDING', { ...base, status: 'PENDING' }, true],
      ['PLAYED', { ...base, status: 'PLAYED', result: { home: 3, away: 2 } }, true],
      ['NOT_PLAYED', { ...base, status: 'NOT_PLAYED' }, false],
    ] as const)('SCRUM-229 · %s: acceso a "¿Quiénes llegaron?" solo si el partido se jugó o puede haberse jugado', async (_status, closure, shown) => {
      vi.mocked(getMatch).mockResolvedValue(makeMatchDetail({ ...ended, closure }))
      renderDetail()

      await screen.findByRole('heading', { level: 2 })
      const link = screen.queryByRole('link', { name: '¿Quiénes llegaron? Ver asistencia' })
      if (shown) {
        expect(link).toHaveAttribute('href', '/partidos/m-1/asistencia')
      } else {
        expect(link).not.toBeInTheDocument()
      }
    })
  })
})
