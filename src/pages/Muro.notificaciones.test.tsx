import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { UNREAD_POLL_MS } from '../features/notificaciones/useUnreadCount'
import { ApiError } from '../services/api'
import { listMatches } from '../services/matches'
import { getUnreadCount, listNotifications, markNotificationsRead } from '../services/notifications'
import type { NotificationPage, UnreadCount } from '../services/notifications'
import { listPosts } from '../services/posts'
import { listTeams } from '../services/teams'
import { getMe } from '../services/users'
import { makeNotification, makeUnread } from '../test/notifications-fixtures'
import { makePost } from '../test/posts-fixtures'
import { makeAccessToken } from '../test/teams-fixtures'
import { Muro } from './Muro'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn() }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn() }))
vi.mock('../services/matches', () => ({ listMatches: vi.fn() }))
vi.mock('../services/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/notifications')>()),
  listNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markNotificationsRead: vi.fn(),
}))

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function page(items: NotificationPage['items']): NotificationPage {
  return { items, nextCursor: null }
}

/** JWT de prueba con `sub` usr-1: la clave de los avisos descartados sale de ahí. */
const TOKEN = makeAccessToken('usr-1')

function renderMuro(accessToken: string = TOKEN) {
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken,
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
            <Route path="/notificaciones" element={<p>Pantalla Notificaciones</p>} />
            <Route path="/partidos/:matchId" element={<p>Pantalla Partido</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

const toast = () => document.querySelector('.pzn-toast')

describe('Muro · campana y aviso emergente (SCRUM-196)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    window.localStorage.clear()
    vi.mocked(getMe).mockResolvedValue({
      id: 'usr-1',
      email: 'ana@example.com',
      nombre: 'Ana',
      createdAt: '2026-10-20T00:00:00.000Z',
      comunas: [{ id: 'c-1', nombre: 'Ñuñoa' }],
    })
    vi.mocked(listTeams).mockResolvedValue([])
    vi.mocked(listMatches).mockResolvedValue({ matches: [], total: 0, limit: 50, offset: 0 })
    vi.mocked(listPosts).mockResolvedValue({ items: [makePost()], nextCursor: null })
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(2, 1, 0))
    vi.mocked(listNotifications).mockResolvedValue(page([]))
    vi.mocked(markNotificationsRead).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    setVisibility('visible')
  })

  describe('AC-1 · campana', () => {
    it('en el encabezado, con contador y aria-label "Notificaciones, N sin leer"; lleva a /notificaciones', async () => {
      const user = userEvent.setup()
      renderMuro()

      const bell = await screen.findByRole('link', { name: 'Notificaciones, 3 sin leer' })
      expect(bell.closest('header')).toHaveClass('pzm-top')
      expect(bell).toHaveAttribute('href', '/notificaciones')
      expect(bell.querySelector('.pzn-bell__count')).toHaveTextContent(/^3$/)
      expect(getUnreadCount).toHaveBeenCalledWith(TOKEN, expect.any(AbortSignal))

      await user.click(bell)
      expect(await screen.findByText('Pantalla Notificaciones')).toBeInTheDocument()
    })

    it('sin contador cuando es 0', async () => {
      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
      renderMuro()

      await waitFor(() => expect(getUnreadCount).toHaveBeenCalled())
      await screen.findByRole('article')
      const bell = screen.getByRole('link', { name: 'Notificaciones' })
      expect(bell.querySelector('.pzn-bell__count')).toBeNull()
      expect(listNotifications).not.toHaveBeenCalled()
    })

    it('no hay pestaña propia: la navegación principal sigue con sus cuatro ítems', async () => {
      renderMuro()

      const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
      expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
        'Muro',
        'Mis equipos',
        'Canchas',
        'Partidos',
      ])
      expect(within(nav).queryByRole('link', { name: /Notificaciones/ })).toBeNull()
      await screen.findByRole('link', { name: 'Notificaciones, 3 sin leer' })
    })

    it('degrada con 404 (backend sin desplegar): campana sin contador, sin aviso y el muro funciona', async () => {
      vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('Not found', 404))
      renderMuro()

      expect(await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })).toBeInTheDocument()
      const bell = screen.getByRole('link', { name: 'Notificaciones' })
      expect(bell.querySelector('.pzn-bell__count')).toBeNull()
      expect(toast()).toBeNull()
      expect(listNotifications).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('AC-7: el contador se refresca al volver a la pestaña y cada 60 s (no con la pestaña oculta)', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const { unmount } = renderMuro()
      await screen.findByRole('link', { name: 'Notificaciones, 3 sin leer' })
      expect(getUnreadCount).toHaveBeenCalledTimes(1)

      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(0, 5, 0))
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      expect(await screen.findByRole('link', { name: 'Notificaciones, 5 sin leer' })).toBeInTheDocument()
      expect(getUnreadCount).toHaveBeenCalledTimes(2)

      act(() => setVisibility('hidden'))
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      expect(getUnreadCount).toHaveBeenCalledTimes(2)

      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(0, 0, 1))
      act(() => setVisibility('visible'))
      expect(await screen.findByRole('link', { name: 'Notificaciones, 1 sin leer' })).toBeInTheDocument()
      expect(getUnreadCount).toHaveBeenCalledTimes(3)

      unmount()
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      expect(getUnreadCount).toHaveBeenCalledTimes(3)
    })

    it('un fallo transitorio del sondeo conserva el último número de la campana', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      renderMuro()
      await screen.findByRole('link', { name: 'Notificaciones, 3 sin leer' })

      vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('sin red', 0, [], 'network'))
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(2))
      await act(async () => {
        await Promise.resolve()
      })
      const bell = screen.getByRole('link', { name: 'Notificaciones, 3 sin leer' })
      expect(bell.querySelector('.pzn-bell__count')).toHaveTextContent(/^3$/)

      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(0, 1, 0))
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      expect(await screen.findByRole('link', { name: 'Notificaciones, 1 sin leer' })).toBeInTheDocument()
    })

    it('una respuesta del contador que llega tras desmontar se ignora', async () => {
      const late = deferred<UnreadCount>()
      const failing = deferred<UnreadCount>()
      vi.mocked(getUnreadCount).mockReturnValueOnce(late.promise)
      const first = renderMuro()
      first.unmount()
      await act(async () => late.resolve(makeUnread(1)))

      vi.mocked(getUnreadCount).mockReturnValueOnce(failing.promise)
      const second = renderMuro()
      second.unmount()
      await act(async () => failing.reject(new Error('tarde')))
      expect(screen.queryByRole('link', { name: /Notificaciones/ })).toBeNull()
      expect(toast()).toBeNull()
    })
  })

  describe('AC-2 · aviso emergente', () => {
    it('sale para un desafío recibido, con role="status", sobre el saludo y con "Ver" al desafío', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(
        page([makeNotification({ id: 'n-old', read: true }), makeNotification({ id: 'n-new' })]),
      )
      renderMuro()

      expect(await screen.findByText('¡Te desafiaron!')).toBeInTheDocument()
      const region = (toast() as HTMLElement).parentElement as HTMLElement
      expect(region).toHaveAttribute('role', 'status')
      expect(region).toHaveTextContent('Deportivo Ñuñoa · sáb 26 oct, 20:00')
      expect(listNotifications).toHaveBeenCalledWith(TOKEN, { category: 'partidos', limit: 10 }, expect.any(AbortSignal))
      // En el flujo: después del encabezado y antes del saludo y del composer.
      const greet = screen.getByRole('heading', { level: 1 })
      expect(region.compareDocumentPosition(greet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(region.previousElementSibling).toHaveClass('pzm-top')

      const see = within(region).getByRole('link', { name: 'Ver' })
      expect(see).toHaveAttribute('href', '/partidos/m-7')
      await user.click(see)

      expect(await screen.findByText('Pantalla Partido')).toBeInTheDocument()
      expect(markNotificationsRead).toHaveBeenCalledWith(TOKEN, ['n-new'])
    })

    it.each([
      ['CHALLENGE_ACCEPTED', '¡Aceptaron tu desafío!'],
      ['CHALLENGE_DECLINED', 'Rechazaron tu desafío'],
    ])('sale para la respuesta a un desafío (%s)', async (type, title) => {
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ type })]))
      renderMuro()

      expect(await screen.findByText(title)).toBeInTheDocument()
      expect(toast()).toHaveTextContent('Halcones del Barrio')
    })

    it('NO sale para otros tipos (resultado, comentario, ¡Vamos!, jugador se unió)', async () => {
      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(3, 2, 1))
      vi.mocked(listNotifications).mockResolvedValue(
        page([
          makeNotification({ id: 'n-a', type: 'RESULT_PENDING' }),
          makeNotification({ id: 'n-b', type: 'RESULT_CONFIRMED' }),
          makeNotification({ id: 'n-c', type: 'RESULT_DISPUTED' }),
        ]),
      )
      renderMuro()

      await waitFor(() => expect(listNotifications).toHaveBeenCalled())
      await screen.findByRole('article')
      expect(toast()).toBeNull()
    })

    it('sin pendientes de partidos ni siquiera consulta la lista', async () => {
      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(0, 4, 1))
      renderMuro()

      await screen.findByRole('link', { name: 'Notificaciones, 5 sin leer' })
      expect(listNotifications).not.toHaveBeenCalled()
      expect(toast()).toBeNull()
    })

    it('se puede descartar: desaparece, no marca leído y no vuelve en la próxima visita', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ id: 'n-new' })]))
      const { unmount } = renderMuro()
      await screen.findByText('¡Te desafiaron!')

      await user.click(screen.getByRole('button', { name: 'Descartar aviso' }))

      expect(toast()).toBeNull()
      expect(markNotificationsRead).not.toHaveBeenCalled()
      // La campana sigue con su contador: descartar no es leer.
      expect(screen.getByRole('link', { name: 'Notificaciones, 3 sin leer' })).toBeInTheDocument()
      unmount()

      renderMuro()
      await screen.findByRole('link', { name: 'Notificaciones, 3 sin leer' })
      await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))
      await screen.findByRole('article')
      expect(toast()).toBeNull()
    })

    it('B2: descartar con teclado mueve el foco a la campana (no queda en <body>)', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ id: 'n-new' })]))
      renderMuro()
      await screen.findByText('¡Te desafiaron!')

      const close = screen.getByRole('button', { name: 'Descartar aviso' })
      close.focus()
      await user.keyboard('{Enter}')

      expect(toast()).toBeNull()
      expect(document.activeElement).not.toBe(document.body)
      expect(screen.getByRole('link', { name: 'Notificaciones, 3 sin leer' })).toHaveFocus()
    })

    it('los avisos descartados son por usuario: otra cuenta en el mismo navegador sí ve el aviso', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ id: 'n-new' })]))
      const first = renderMuro()
      await user.click(await screen.findByRole('button', { name: 'Descartar aviso' }))
      expect(window.localStorage.getItem('fenix:avisos-descartados:usr-1')).toBe('["n-new"]')
      first.unmount()

      const other = makeAccessToken('usr-2')
      render(
        <ToastProvider>
          <AuthContext.Provider
            value={{
              user: null,
              accessToken: other,
              status: 'ready',
              login: vi.fn(),
              register: vi.fn(),
              loginWithGoogle: vi.fn(),
              logout: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
              updateUser: vi.fn(),
            }}
          >
            <MemoryRouter initialEntries={['/muro']}>
              <Routes>
                <Route path="/muro" element={<Muro />} />
              </Routes>
            </MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>,
      )
      expect(await screen.findByText('¡Te desafiaron!')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Descartar aviso' }))
      expect(window.localStorage.getItem('fenix:avisos-descartados:usr-2')).toBe('["n-new"]')
    })

    it('con un token que no se puede decodificar no persiste: el descarte vive solo en memoria', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ id: 'n-new' })]))
      const first = renderMuro('token-opaco')
      await user.click(await screen.findByRole('button', { name: 'Descartar aviso' }))

      expect(toast()).toBeNull()
      expect(Object.keys(window.localStorage).filter((key) => key.startsWith('fenix:avisos-descartados'))).toEqual([])
      first.unmount()

      // En otra visita (sin lista compartida en una clave genérica) el aviso puede volver a salir.
      renderMuro('token-opaco')
      expect(await screen.findByText('¡Te desafiaron!')).toBeInTheDocument()
    })

    it('el aviso descartado en memoria no reaparece con el siguiente sondeo', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      vi.mocked(listNotifications).mockResolvedValue(
        page([makeNotification({ id: 'n-new' }), makeNotification({ id: 'n-old', type: 'CHALLENGE_ACCEPTED' })]),
      )
      renderMuro('token-opaco')
      await user.click(await screen.findByRole('button', { name: 'Descartar aviso' }))

      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(2, 1, 0))
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      // Sale el siguiente aviso pendiente, no el descartado.
      expect(await screen.findByText('¡Aceptaron tu desafío!')).toBeInTheDocument()
      expect(screen.queryByText('¡Te desafiaron!')).toBeNull()
    })

    it('si la lista falla no hay aviso ni error; si "Ver" no logra marcar leído, navega igual', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockRejectedValueOnce(new ApiError('caído', 500))
      const { unmount } = renderMuro()
      await waitFor(() => expect(listNotifications).toHaveBeenCalled())
      await screen.findByRole('article')
      expect(toast()).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      unmount()

      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification()]))
      vi.mocked(markNotificationsRead).mockRejectedValue(new ApiError('caído', 500))
      renderMuro()
      await user.click(await screen.findByRole('link', { name: 'Ver' }))
      expect(await screen.findByText('Pantalla Partido')).toBeInTheDocument()
    })

    it('cuando el contador de partidos baja a 0 el aviso se retira; una lista tardía tras desmontar se ignora', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification()]))
      const { unmount } = renderMuro()
      await screen.findByText('¡Te desafiaron!')

      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
      await act(async () => {
        vi.advanceTimersByTime(UNREAD_POLL_MS)
      })
      await waitFor(() => expect(toast()).toBeNull())
      unmount()

      const late = deferred<NotificationPage>()
      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(1))
      vi.mocked(listNotifications).mockReturnValue(late.promise)
      const second = renderMuro()
      await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))
      second.unmount()
      await act(async () => late.resolve(page([makeNotification()])))
      expect(screen.queryByRole('link', { name: /Notificaciones/ })).toBeNull()
      expect(toast()).toBeNull()
    })

    it('tras "Ver" refresca el contador de la campana', async () => {
      const user = userEvent.setup()
      vi.mocked(listNotifications).mockResolvedValue(page([makeNotification()]))
      render(
        <ToastProvider>
          <AuthContext.Provider
            value={{
              user: null,
              accessToken: 'at-1',
              status: 'ready',
              login: vi.fn(),
              register: vi.fn(),
              loginWithGoogle: vi.fn(),
              logout: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
              updateUser: vi.fn(),
            }}
          >
            <MemoryRouter initialEntries={['/muro']}>
              <Routes>
                {/* El destino también pinta el muro: la campana sigue montada tras navegar. */}
                <Route path="*" element={<Muro />} />
              </Routes>
            </MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>,
      )
      const see = await screen.findByRole('link', { name: 'Ver' })
      vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(0, 1, 0))

      await user.click(see)

      expect(await screen.findByRole('link', { name: 'Notificaciones, 1 sin leer' })).toBeInTheDocument()
      expect(toast()).toBeNull()
    })
  })
})
