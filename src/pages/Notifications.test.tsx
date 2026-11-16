import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { LIST_ERROR, MARK_ERROR, MORE_ERROR } from '../features/notificaciones/useNotifications'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getUnreadCount, listNotifications, markNotificationsRead } from '../services/notifications'
import type { NotificationPage, NotificationView, UnreadCount } from '../services/notifications'
import {
  cheerNotification,
  commentNotification,
  joinedNotification,
  makeNotification,
  makeUnread,
} from '../test/notifications-fixtures'
import { EMPTY_TEXT, MARKED_TEXT, Notifications } from './Notifications'

vi.mock('../services/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/notifications')>()),
  listNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markNotificationsRead: vi.fn(),
}))

const NOW = '2026-11-12T22:05:00.000Z'

let logout: ReturnType<typeof vi.fn<() => Promise<void>>>

function page(items: NotificationView[], nextCursor: string | null = null): NotificationPage {
  return { items, nextCursor }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function renderScreen(accessToken: string | null = 'at-1') {
  logout = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken,
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout,
    updateUser: vi.fn(),
  }
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/notificaciones']}>
        <Routes>
          <Route path="/notificaciones" element={<Notifications />} />
          <Route path="/muro" element={<p>Pantalla Muro</p>} />
          <Route path="/muro/p/:postId" element={<p>Pantalla Publicación</p>} />
          <Route path="/partidos/:matchId" element={<p>Pantalla Partido</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const received = makeNotification()
const pending = makeNotification({ id: 'n-r', type: 'RESULT_PENDING', read: true })
const ALL = [received, commentNotification, pending, cheerNotification, joinedNotification]

describe('Notifications (SCRUM-196)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
    vi.mocked(listNotifications).mockResolvedValue(page(ALL))
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(1, 1, 0))
    vi.mocked(markNotificationsRead).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sin token no pinta nada', () => {
    const { container } = renderScreen(null)
    expect(container).toBeEmptyDOMElement()
    expect(listNotifications).not.toHaveBeenCalled()
  })

  it('AC-3: "← Muro", título, secciones "Nuevas · N" y "Anteriores" con sus filas', async () => {
    renderScreen()

    expect(screen.getByRole('link', { name: '← Muro' })).toHaveAttribute('href', '/muro')
    expect(screen.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeInTheDocument()

    const fresh = await screen.findByRole('list', { name: 'Nuevas · 2' })
    const freshRows = within(fresh).getAllByRole('listitem')
    expect(freshRows).toHaveLength(2)
    expect(freshRows[0]).toHaveTextContent('Deportivo Ñuñoa desafió a Halcones del Barrio')
    expect(within(freshRows[0]).getByText('Deportivo Ñuñoa').tagName).toBe('STRONG')
    expect(freshRows[0]).toHaveTextContent('sáb 26 oct · 20:00 · Sintética Pedro de Valdivia')
    expect(within(freshRows[0]).getByText('hace 5 min').tagName).toBe('TIME')
    expect(within(freshRows[0]).getByRole('img', { name: 'Sin leer' })).toBeInTheDocument()
    expect(freshRows[0].querySelector('[data-icon="versus"]')).not.toBeNull()
    expect(freshRows[1]).toHaveTextContent('Javier Pérez comentó tu publicación')
    expect(freshRows[1]).toHaveTextContent('«Yo llevo las pecheras»')
    expect(freshRows[1].querySelector('.pzn-icon')).toHaveAttribute('data-tone', 'azul')

    const earlier = screen.getByRole('list', { name: 'Anteriores' })
    const earlierRows = within(earlier).getAllByRole('listitem')
    expect(earlierRows).toHaveLength(3)
    expect(earlierRows[1]).toHaveTextContent('Camila Rojas y 6 más dijeron ¡Vamos!')
    expect(earlierRows[2]).toHaveTextContent('Tomás Fuentes se unió a Halcones del Barrio')
    expect(within(earlier).queryByRole('img', { name: 'Sin leer' })).toBeNull()

    expect(listNotifications).toHaveBeenCalledWith('at-1', { category: undefined, limit: 20 }, expect.any(AbortSignal))
  })

  it('AC-3: los tipos con acción llevan botón ("Responder", "Cargar resultado") hacia su destino', async () => {
    renderScreen()

    const respond = await screen.findByRole('link', {
      name: 'Responder: Deportivo Ñuñoa desafió a Halcones del Barrio',
    })
    expect(respond).toHaveTextContent(/^Responder$/)
    expect(respond).toHaveAttribute('href', '/partidos/m-7')
    const load = screen.getByRole('link', { name: /^Cargar resultado: Falta el resultado/ })
    expect(load).toHaveAttribute('href', '/partidos/m-7')
    // El resto de las filas no lleva botón.
    expect(document.querySelectorAll('.pzn-row__action')).toHaveLength(2)
  })

  it('AC-6: cada fila enlaza a su destino; el comentario abre la publicación con el comentario resaltado', async () => {
    const user = userEvent.setup()
    renderScreen()

    const comment = await screen.findByRole('link', { name: /Javier Pérez comentó tu publicación/ })
    expect(comment).toHaveAttribute('href', '/muro/p/p-1?comentario=c-2')
    expect(screen.getByRole('link', { name: /Camila Rojas y 6 más/ })).toHaveAttribute('href', '/muro/p/p-1')
    expect(screen.getByRole('link', { name: /Tomás Fuentes se unió/ })).toHaveAttribute('href', '/teams/t-1')

    await user.click(comment)
    expect(await screen.findByText('Pantalla Publicación')).toBeInTheDocument()
  })

  it('AC-4: filtros Todas / Partidos / Muro / Equipo con el contador en su propio círculo', async () => {
    renderScreen()

    const group = screen.getByRole('group', { name: 'Filtrar notificaciones' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((button) => button.firstElementChild?.textContent)).toEqual(['Todas', 'Partidos', 'Muro', 'Equipo'])
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true')

    const partidos = await within(group).findByRole('button', { name: 'Partidos, 1 sin leer' })
    const circle = partidos.querySelector('.pzn-filter__count') as HTMLElement
    // El número vive en un elemento propio, hermano del texto (no "Partidos2" en un mismo nodo).
    expect(partidos.firstElementChild).toHaveTextContent(/^Partidos$/)
    expect(circle.previousElementSibling).toBe(partidos.firstElementChild)
    expect(circle.firstElementChild).toHaveTextContent(/^1$/)
    expect(within(group).getByRole('button', { name: 'Equipo' }).querySelector('.pzn-filter__count')).toBeNull()
    expect(within(group).getByRole('button', { name: 'Todas' }).querySelector('.pzn-filter__count')).toBeNull()
  })

  it('AC-4: elegir un filtro recarga con su categoría', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    vi.mocked(listNotifications).mockResolvedValue(page([joinedNotification]))

    await user.click(screen.getByRole('button', { name: 'Equipo' }))

    expect(screen.getByRole('button', { name: 'Equipo' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() =>
      expect(listNotifications).toHaveBeenLastCalledWith('at-1', { category: 'equipo', limit: 20 }, expect.any(AbortSignal)),
    )
    expect(await screen.findByRole('list', { name: 'Anteriores' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
  })

  it('AC-7: al abrir marca como leídas las visibles, después de tomar la foto del contador', async () => {
    const count = deferred<UnreadCount>()
    vi.mocked(getUnreadCount).mockReturnValue(count.promise)
    renderScreen()

    await screen.findByRole('list', { name: 'Nuevas · 2' })
    expect(markNotificationsRead).not.toHaveBeenCalled()

    await act(async () => count.resolve(makeUnread(1, 1, 0)))
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1', ['n-1', 'n-c']))
    expect(markNotificationsRead).toHaveBeenCalledTimes(1)
    // En esta visita siguen bajo "Nuevas", con su punto.
    expect(screen.getByRole('list', { name: 'Nuevas · 2' })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Sin leer' })).toHaveLength(2)
  })

  it('AC-7: sin nuevas no llama a /read; si marcar falla, la lista sigue igual', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page([cheerNotification]))
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
    const { unmount } = renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })
    expect(markNotificationsRead).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull()
    unmount()

    vi.mocked(listNotifications).mockResolvedValue(page([received]))
    vi.mocked(markNotificationsRead).mockRejectedValue(new ApiError('caído', 500))
    renderScreen()
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1', ['n-1']))
    expect(screen.getByRole('list', { name: 'Nuevas · 1' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('"Marcar leídas": marca todas, pasa las filas a "Anteriores", limpia contadores y mueve el foco al título', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    await screen.findByRole('button', { name: 'Partidos, 1 sin leer' })
    vi.mocked(markNotificationsRead).mockClear()

    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))

    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1'))
    expect(await screen.findByText(MARKED_TEXT)).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(5)
    expect(screen.queryByRole('img', { name: 'Sin leer' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Partidos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('"Marcar leídas" deshabilitado mientras envía; si falla avisa y no cambia la lista', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledTimes(1))
    const request = deferred<void>()
    vi.mocked(markNotificationsRead).mockReturnValue(request.promise)

    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))
    expect(screen.getByRole('button', { name: 'Marcar leídas' })).toBeDisabled()

    await act(async () => request.reject(new Error('boom')))
    expect(await screen.findByRole('alert')).toHaveTextContent(MARK_ERROR)
    expect(screen.getByRole('button', { name: 'Marcar leídas' })).toBeEnabled()
    expect(screen.getByRole('list', { name: 'Nuevas · 2' })).toBeInTheDocument()
  })

  it('"Marcar leídas" con 401 cierra la sesión sin mensaje', async () => {
    const user = userEvent.setup()
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('x', 404))
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledTimes(1))
    vi.mocked(markNotificationsRead).mockRejectedValue(new ApiError('Sesión vencida', 401))

    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))

    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('con el contador caído (404) no hay círculos en los filtros y la lista funciona', async () => {
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('Not found', 404))
    renderScreen()

    await screen.findByRole('list', { name: 'Nuevas · 2' })
    expect(document.querySelector('.pzn-filter__count')).toBeNull()
    expect(screen.getByRole('button', { name: 'Marcar leídas' })).toBeInTheDocument()
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1', ['n-1', 'n-c']))
  })

  it('AC-5: estado vacío "Estás al día" con "Volver al muro", sin filtros ni "Marcar leídas"', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page([]))
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
    renderScreen()

    expect(await screen.findByRole('heading', { level: 2, name: 'Estás al día' })).toBeInTheDocument()
    expect(screen.getByText(EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al muro' })).toHaveAttribute('href', '/muro')
    expect(screen.queryByRole('group', { name: 'Filtrar notificaciones' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull()
    expect(markNotificationsRead).not.toHaveBeenCalled()
  })

  it('AC-5: un filtro sin resultados conserva los filtros para poder volver a "Todas"', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    vi.mocked(listNotifications).mockResolvedValue(page([]))

    await user.click(screen.getByRole('button', { name: 'Equipo' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Estás al día' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filtrar notificaciones' })).toBeInTheDocument()
  })

  it('AC-8: carga con esqueleto y estado anunciado', async () => {
    const request = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValue(request.promise)
    renderScreen()

    expect(screen.getByText('Cargando notificaciones…')).toHaveAttribute('role', 'status')
    expect(screen.getAllByTestId('notif-skeleton')).toHaveLength(3)
    expect(screen.getByRole('region', { name: 'Lista de notificaciones' })).toHaveAttribute('aria-busy', 'true')

    await act(async () => request.resolve(page([cheerNotification])))
    expect(screen.queryByTestId('notif-skeleton')).toBeNull()
    expect(screen.getByRole('region', { name: 'Lista de notificaciones' })).toHaveAttribute('aria-busy', 'false')
  })

  it('AC-8: error de red con "Reintentar"', async () => {
    const user = userEvent.setup()
    vi.mocked(listNotifications).mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('list', { name: 'Nuevas · 2' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un 404 de la lista (backend sin desplegar) muestra el error propio, no el texto del servidor', async () => {
    vi.mocked(listNotifications).mockRejectedValue(new ApiError('Cannot GET /api/notifications', 404))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(LIST_ERROR)
    expect(screen.queryByText(/Cannot GET/)).toBeNull()
  })

  it('un error que no es de la API usa el texto propio; un 401 cierra la sesión', async () => {
    vi.mocked(listNotifications).mockRejectedValueOnce(new TypeError('x is undefined'))
    const { unmount } = renderScreen()
    expect(await screen.findByRole('alert')).toHaveTextContent(LIST_ERROR)
    unmount()

    vi.mocked(listNotifications).mockRejectedValue(new ApiError('Sesión vencida', 401))
    renderScreen()
    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('AC-8: "Cargar más" pagina por cursor, no repite ids y marca leídas las nuevas de la página', async () => {
    const user = userEvent.setup()
    const extra = makeNotification({ id: 'n-2', type: 'CHALLENGE_ACCEPTED' })
    vi.mocked(listNotifications).mockResolvedValueOnce(page([received, cheerNotification], 'cur-1'))
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 1' })
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1', ['n-1']))

    const request = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(request.promise)
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))

    expect(listNotifications).toHaveBeenLastCalledWith('at-1', { category: undefined, limit: 20, cursor: 'cur-1' })
    const loading = screen.getByRole('button', { name: 'Cargando…' })
    expect(loading).toBeDisabled()
    await user.click(loading)
    expect(listNotifications).toHaveBeenCalledTimes(2)

    await act(async () => request.resolve(page([cheerNotification, extra, joinedNotification])))
    expect(within(screen.getByRole('list', { name: 'Nuevas · 2' })).getAllByRole('listitem')).toHaveLength(2)
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull()
    await waitFor(() => expect(markNotificationsRead).toHaveBeenLastCalledWith('at-1', ['n-2']))
  })

  it('AC-8: si "Cargar más" falla avisa y deja reintentar; con 401 cierra la sesión', async () => {
    const user = userEvent.setup()
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-1'))
    renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })

    vi.mocked(listNotifications).mockRejectedValueOnce(new Error('boom'))
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(MORE_ERROR)

    vi.mocked(listNotifications).mockResolvedValueOnce(page([joinedNotification]))
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('"Cargar más" con 401 cierra la sesión sin mensaje', async () => {
    const user = userEvent.setup()
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-1'))
    renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })

    vi.mocked(listNotifications).mockRejectedValueOnce(new ApiError('Sesión vencida', 401))
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))

    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('una página de "Cargar más" que llega tras cambiar de filtro se descarta', async () => {
    const user = userEvent.setup()
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-1'))
    renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })

    const late = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(late.promise)
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    vi.mocked(listNotifications).mockResolvedValue(page([joinedNotification]))
    await user.click(screen.getByRole('button', { name: 'Equipo' }))
    await screen.findByText(/Tomás Fuentes/)

    await act(async () => late.resolve(page([received])))
    expect(screen.queryByText(/Deportivo Ñuñoa/)).toBeNull()

    // Y un fallo tardío de esa página tampoco deja mensaje.
    const lateError = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-2'))
    await user.click(screen.getByRole('button', { name: /^Muro/ }))
    await screen.findByText(/Camila Rojas/)
    vi.mocked(listNotifications).mockReturnValueOnce(lateError.promise)
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    vi.mocked(listNotifications).mockResolvedValue(page([joinedNotification]))
    await user.click(screen.getByRole('button', { name: 'Equipo' }))
    await screen.findByText(/Tomás Fuentes/)
    await act(async () => lateError.reject(new Error('tarde')))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un tipo desconocido se pinta con texto genérico y sin negrita', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ type: 'ALGO_NUEVO', read: true })]))
    renderScreen()

    const row = await screen.findByRole('listitem')
    expect(row).toHaveTextContent('Tienes una notificación nueva')
    expect(row.querySelector('strong')).toBeNull()
  })

  it('la hora relativa se refresca cada minuto', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    renderScreen()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getAllByText('hace 5 min').length).toBeGreaterThan(0)

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getAllByText('hace 6 min').length).toBeGreaterThan(0)
  })
})
