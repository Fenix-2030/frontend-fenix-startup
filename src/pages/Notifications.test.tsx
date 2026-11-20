import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { LIST_ERROR, MARK_ERROR, MORE_ERROR, mergeUnique, visitUnread } from '../features/notificaciones/useNotifications'
import { UNREAD_POLL_MS } from '../features/notificaciones/useUnreadCount'
import { ApiError, INVALID_RESPONSE_MESSAGE, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getUnreadCount, listNotifications, markNotificationsRead } from '../services/notifications'
import type {
  ListNotificationsParams,
  NotificationPage,
  NotificationView,
  UnreadCount,
} from '../services/notifications'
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
    // SCRUM-199: el cierre va a su pantalla.
    expect(load).toHaveAttribute('href', '/partidos/m-7/resultado')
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

    expect(listNotifications).toHaveBeenLastCalledWith(
      'at-1',
      { category: undefined, limit: 20, cursor: 'cur-1' },
      expect.any(AbortSignal),
    )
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

  it('SCRUM-227 · convocatoria y "no puedo" llevan a la convocatoria, junto a un tipo desconocido', async () => {
    vi.mocked(listNotifications).mockResolvedValue(
      page([
        makeNotification({ id: 'n-c', type: 'MATCH_CALLUP', actor: { name: 'Maikol' } }),
        makeNotification({ id: 'n-d', type: 'MATCH_CALLUP_DECLINED', actor: { name: 'Seba' } }),
        makeNotification({ id: 'n-x', type: 'OTRO_TIPO_FUTURO', read: true }),
      ]),
    )
    renderScreen()

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('Maikol te convocó para')
    expect(within(rows[0]).getByRole('link', { name: /^Responder:/ })).toHaveAttribute('href', '/partidos/m-7/convocatoria')
    expect(rows[1]).toHaveTextContent('Seba no puede ir a')
    expect(within(rows[1]).getByRole('link', { name: /^Ver convocatoria:/ })).toHaveAttribute('href', '/partidos/m-7/convocatoria')
    expect(rows[2]).toHaveTextContent('Tienes una notificación nueva')
  })

  it('un tipo desconocido se pinta con texto genérico y sin negrita', async () => {
    vi.mocked(listNotifications).mockResolvedValue(page([makeNotification({ type: 'ALGO_NUEVO', read: true })]))
    renderScreen()

    const row = await screen.findByRole('listitem')
    expect(row).toHaveTextContent('Tienes una notificación nueva')
    expect(row.querySelector('strong')).toBeNull()
  })

  /**
   * Servidor con estado, fiel al contrato: `POST /read` marca de verdad, así que cualquier
   * recarga (otro filtro, reintentar) ya devuelve `read: true` y `unread-count` baja.
   */
  function statefulServer(initial: NotificationView[]) {
    const server = { items: initial.map((item) => ({ ...item })), failNextList: false }
    vi.mocked(listNotifications).mockImplementation(async (_token: string, params: ListNotificationsParams) => {
      if (server.failNextList) {
        server.failNextList = false
        throw new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network')
      }
      const visible = server.items.filter((item) => !params.category || item.category === params.category)
      return page(visible.map((item) => ({ ...item })))
    })
    vi.mocked(getUnreadCount).mockImplementation(async () => {
      const unread = server.items.filter((item) => !item.read)
      const by = (category: string) => unread.filter((item) => item.category === category).length
      return makeUnread(by('partidos'), by('muro'), by('equipo'))
    })
    vi.mocked(markNotificationsRead).mockImplementation(async (_token: string, ids?: readonly string[]) => {
      server.items = server.items.map((item) => (ids === undefined || ids.includes(item.id) ? { ...item, read: true } : item))
    })
    return server
  }

  function expectCoherent(newCount: number, partidos: number, muro: number) {
    const group = screen.getByRole('group', { name: 'Filtrar notificaciones' })
    expect(screen.getByRole('list', { name: `Nuevas · ${newCount}` })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Sin leer' })).toHaveLength(newCount)
    expect(within(group).getByRole('button', { name: new RegExp(`^Partidos, ${partidos} sin leer$`) })).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: new RegExp(`^Muro, ${muro} sin leer$`) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar leídas' })).toBeInTheDocument()
  }

  it('B1: lo que estaba sin leer al entrar sigue como "Nuevas" al cambiar de filtro, volver y reintentar', async () => {
    const user = userEvent.setup()
    const server = statefulServer(ALL)
    renderScreen()

    await screen.findByRole('list', { name: 'Nuevas · 2' })
    await waitFor(() => expect(server.items.every((item) => item.read)).toBe(true))
    expectCoherent(2, 1, 1)

    // Otro filtro: el servidor ya devuelve la notificación como leída; en pantalla sigue nueva.
    await user.click(screen.getByRole('button', { name: /^Partidos/ }))
    const partidos = await screen.findByRole('list', { name: 'Nuevas · 1' })
    expect(within(partidos).getByRole('listitem')).toHaveTextContent('Deportivo Ñuñoa desafió a Halcones del Barrio')
    expect(within(partidos).getByRole('img', { name: 'Sin leer' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Partidos, 1 sin leer' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Marcar leídas' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Muro/ }))
    expect(within(await screen.findByRole('list', { name: 'Nuevas · 1' })).getByRole('listitem')).toHaveTextContent(
      'Javier Pérez comentó tu publicación',
    )

    // De vuelta en "Todas": las dos siguen nuevas y los contadores no cambiaron.
    await user.click(screen.getByRole('button', { name: 'Todas' }))
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    expectCoherent(2, 1, 1)

    // Reintentar tras un error: igual.
    server.failNextList = true
    await user.click(screen.getByRole('button', { name: 'Equipo' }))
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    await screen.findByText(/Tomás Fuentes/)
    await user.click(screen.getByRole('button', { name: 'Todas' }))
    await screen.findByRole('list', { name: 'Nuevas · 2' })
    expectCoherent(2, 1, 1)

    // Solo se marcó una vez (al abrir): las recargas no traen nada sin leer que marcar.
    expect(markNotificationsRead).toHaveBeenCalledTimes(1)
    expect(vi.mocked(markNotificationsRead).mock.calls.every(([, ids]) => ids === undefined || ids.length > 0)).toBe(true)

    // "Marcar leídas" cierra la visita: sin nuevas, sin puntos, sin contadores y sin botón, a la vez.
    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull())
    expect(markNotificationsRead).toHaveBeenLastCalledWith('at-1')
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
    expect(screen.queryByRole('img', { name: 'Sin leer' })).toBeNull()
    expect(document.querySelector('.pzn-filter__count')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Partidos' }))
    await screen.findByRole('list', { name: 'Anteriores' })
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
  })

  it('"Cargar más" se aborta al salir: una página que llega después no se marca como leída', async () => {
    const user = userEvent.setup()
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-1'))
    const { unmount } = renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })

    const late = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(late.promise)
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    const signal = vi.mocked(listNotifications).mock.calls[1][2] as AbortSignal
    expect(signal.aborted).toBe(false)

    unmount()
    expect(signal.aborted).toBe(true)
    await act(async () => late.resolve(page([received])))
    expect(markNotificationsRead).not.toHaveBeenCalled()

    // Lo mismo si la petición abortada rechaza: sin efectos.
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification], 'cur-1'))
    const second = renderScreen()
    await screen.findByRole('list', { name: 'Anteriores' })
    const failing = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(failing.promise)
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))
    second.unmount()
    await act(async () => failing.reject(new ApiError('Sesión vencida', 401)))
    expect(logout).not.toHaveBeenCalled()
  })

  it('un 200 sin `data` no revienta: la lista muestra su error y los filtros quedan sin contador', async () => {
    vi.mocked(listNotifications).mockRejectedValue(new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse'))
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_RESPONSE_MESSAGE)
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(document.querySelector('.pzn-filter__count')).toBeNull()
  })

  it('deduplica por id: la agrupada de "¡Vamos!" repetida en otra página (o dentro de una) sale una sola vez', async () => {
    const user = userEvent.setup()
    const bumped = { ...cheerNotification, createdAt: '2026-11-12T21:59:00.000Z', actorCount: 9 }
    vi.mocked(listNotifications).mockResolvedValueOnce(page([cheerNotification, cheerNotification, joinedNotification], 'cur-1'))
    renderScreen()
    expect(within(await screen.findByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(2)

    vi.mocked(listNotifications).mockResolvedValueOnce(page([bumped, pending]))
    await user.click(screen.getByRole('button', { name: 'Cargar más' }))

    await screen.findByText(/Falta el resultado/)
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getAllByText(/dijeron ¡Vamos!/)).toHaveLength(1)
    expect(mergeUnique([cheerNotification], [bumped, bumped]).map((item) => item.actorCount)).toEqual([7])
  })

  it('lista abierta: si `unread-count` cambia, vuelve a pedir la primera página y la fusiona arriba por id', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const server = statefulServer([received, cheerNotification, joinedNotification])
    renderScreen()
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })
    expect(screen.getByRole('list', { name: 'Nuevas · 1' })).toBeInTheDocument()
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('at-1', ['n-1']))
    const before = vi.mocked(listNotifications).mock.calls.length

    // Un sondeo sin cambios (todo leído en el servidor) no vuelve a pedir la lista.
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(2))
    expect(listNotifications).toHaveBeenCalledTimes(before)

    // Llega un "¡Vamos!" nuevo: la agrupada sube al principio con otro createdAt, sin leer, y
    // además entra un comentario. Una paginación por cursor se la habría saltado.
    const bumped = { ...cheerNotification, read: false, actorCount: 8, createdAt: '2026-11-12T22:05:30.000Z' }
    server.items = [bumped, commentNotification, ...server.items.filter((item) => item.id !== cheerNotification.id)]
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })

    const fresh = await screen.findByRole('list', { name: 'Nuevas · 3' })
    const rows = within(fresh).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Camila Rojas y 7 más dijeron ¡Vamos!')
    expect(rows[1]).toHaveTextContent('Javier Pérez comentó tu publicación')
    // B1: la que estaba sin leer al entrar sigue nueva aunque el servidor ya la devuelva leída.
    expect(rows[2]).toHaveTextContent('Deportivo Ñuñoa desafió a Halcones del Barrio')
    expect(screen.getAllByText(/¡Vamos!/)).toHaveLength(1)
    expect(within(screen.getByRole('list', { name: 'Anteriores' })).getAllByRole('listitem')).toHaveLength(1)
    expect(listNotifications).toHaveBeenLastCalledWith('at-1', { category: undefined, limit: 20 }, expect.any(AbortSignal))
    // Contadores coherentes con lo que se ve, y lo recién llegado también se marca como leído.
    expect(screen.getByRole('button', { name: 'Partidos, 1 sin leer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Muro, 2 sin leer' })).toBeInTheDocument()
    await waitFor(() => expect(markNotificationsRead).toHaveBeenLastCalledWith('at-1', ['n-v', 'n-c']))
  })

  it('el refresco en segundo plano que falla, o que llega tras cambiar de filtro, no altera la lista', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    vi.mocked(listNotifications).mockResolvedValue(page([cheerNotification]))
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
    renderScreen()
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })
    expect(screen.getByRole('list', { name: 'Anteriores' })).toBeInTheDocument()

    // Falla: queda como estaba, sin mensaje.
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(1))
    vi.mocked(listNotifications).mockRejectedValueOnce(new ApiError('caído', 500))
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)

    // Llega tarde, después de cambiar de filtro: se descarta.
    const late = deferred<NotificationPage>()
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread(2))
    vi.mocked(listNotifications).mockReturnValueOnce(late.promise)
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(3))
    vi.mocked(listNotifications).mockResolvedValue(page([joinedNotification]))
    await user.click(screen.getByRole('button', { name: 'Equipo' }))
    await screen.findByText(/Tomás Fuentes/)
    await act(async () => late.resolve(page([received])))
    expect(screen.queryByText(/Deportivo Ñuñoa/)).toBeNull()
    expect(markNotificationsRead).not.toHaveBeenCalled()
  })

  it('B3: con la lista en error, un sondeo con una nueva NO marca como leído lo que no se ve', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const server = statefulServer([received, commentNotification, cheerNotification])
    server.failNextList = true
    renderScreen()
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })
    expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)

    // Llega un desafío nuevo y el sondeo ve el contador distinto: pide la primera página…
    const newcomer = makeNotification({ id: 'n-new2', createdAt: '2026-11-12T22:04:00.000Z' })
    server.items = [newcomer, ...server.items]
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })

    // …pero la pantalla sigue en error: no se aplica ni se marca nada.
    expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(markNotificationsRead).not.toHaveBeenCalled()
    expect(server.items.filter((item) => !item.read).map((item) => item.id)).toEqual(['n-new2', 'n-1', 'n-c'])
  })

  it('B3: un refresco que llega mientras carga otro filtro se descarta y no marca', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const server = statefulServer([cheerNotification, joinedNotification])
    renderScreen()
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })
    expect(screen.getByRole('list', { name: 'Anteriores' })).toBeInTheDocument()

    // Sondeo con una nueva: el refresco queda en vuelo.
    server.items = [received, ...server.items]
    const refresh = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(refresh.promise)
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))

    // Cambio a "Equipo" y la carga queda pendiente; llega el refresco (de "Todas").
    const equipo = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(equipo.promise)
    await user.click(screen.getByRole('button', { name: 'Equipo' }))
    await act(async () => refresh.resolve(page([received, cheerNotification])))
    expect(markNotificationsRead).not.toHaveBeenCalled()

    await act(async () => equipo.resolve(page([joinedNotification])))
    expect(screen.getByText(/Tomás Fuentes/)).toBeInTheDocument()
    expect(screen.queryByText(/Deportivo Ñuñoa/)).toBeNull()
    expect(markNotificationsRead).not.toHaveBeenCalled()
  })

  it('un refresco pedido antes de "Marcar leídas" que llega después no revive nuevas ni vuelve a marcar', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const server = statefulServer([received, cheerNotification])
    renderScreen()
    await act(async () => {
      for (let turn = 0; turn < 6; turn += 1) await Promise.resolve()
    })
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith(expect.any(String), ['n-1']))
    expect(screen.getByRole('list', { name: 'Nuevas · 1' })).toBeInTheDocument()

    // Llega una nueva; el sondeo pide la primera página y esa respuesta queda en vuelo.
    const late = makeNotification({ id: 'n-late', createdAt: '2026-11-12T22:04:00.000Z' })
    server.items = [late, ...server.items]
    const refresh = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(refresh.promise)
    await act(async () => {
      vi.advanceTimersByTime(UNREAD_POLL_MS)
    })
    await waitFor(() => expect(listNotifications).toHaveBeenCalledTimes(2))
    const refreshSignal = vi.mocked(listNotifications).mock.calls[1][2] as AbortSignal

    // "Marcar leídas" (todas, en el servidor también n-late) y después llega el refresco viejo.
    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull())
    expect(refreshSignal.aborted).toBe(true)
    await act(async () => refresh.resolve(page([{ ...late, read: false }, { ...received, read: false }, cheerNotification])))

    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
    expect(screen.queryByRole('img', { name: 'Sin leer' })).toBeNull()
    expect(document.querySelector('.pzn-filter__count')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull()
    expect(screen.queryByText(/n-late/)).toBeNull()
    // Solo la marca al abrir y la de "todas": ningún POST /read sobrante.
    expect(vi.mocked(markNotificationsRead).mock.calls.map(([, ids]) => ids ?? 'ALL')).toEqual([['n-1'], 'ALL'])
  })

  it('una carga de filtro pedida antes de "Marcar leídas" que llega después se muestra leída y no marca', async () => {
    const user = userEvent.setup()
    statefulServer([received, cheerNotification])
    renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 1' })
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledTimes(1))

    const slow = deferred<NotificationPage>()
    vi.mocked(listNotifications).mockReturnValueOnce(slow.promise)
    await user.click(screen.getByRole('button', { name: /^Partidos/ }))
    await user.click(screen.getByRole('button', { name: 'Marcar leídas' }))
    await waitFor(() => expect(markNotificationsRead).toHaveBeenLastCalledWith(expect.any(String)))

    await act(async () => slow.resolve(page([makeNotification({ id: 'n-x' })])))
    expect(await screen.findByRole('list', { name: 'Anteriores' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
    expect(markNotificationsRead).toHaveBeenCalledTimes(2)
  })

  it('si cambia la sesión sin salir de la pantalla, no quedan nuevas ni contadores de la anterior', async () => {
    statefulServer([received, cheerNotification])
    const { rerender } = renderScreen()
    await screen.findByRole('list', { name: 'Nuevas · 1' })
    await screen.findByRole('button', { name: 'Partidos, 1 sin leer' })

    // Otra cuenta: su servidor no tiene nada sin leer.
    vi.mocked(listNotifications).mockResolvedValue(page([{ ...received, read: true }, cheerNotification]))
    vi.mocked(getUnreadCount).mockResolvedValue(makeUnread())
    rerender(
      <AuthContext.Provider
        value={{
          user: { id: 'usr-2', email: 'b@example.com', nombre: 'Bea', createdAt: '2026-10-20T00:00:00.000Z' },
          accessToken: 'at-2',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout,
          updateUser: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/notificaciones']}>
          <Routes>
            <Route path="/notificaciones" element={<Notifications />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    await waitFor(() => expect(listNotifications).toHaveBeenLastCalledWith('at-2', { category: undefined, limit: 20 }, expect.any(AbortSignal)))
    expect(await screen.findByRole('list', { name: 'Anteriores' })).toBeInTheDocument()
    await waitFor(() => expect(getUnreadCount).toHaveBeenLastCalledWith('at-2', expect.any(AbortSignal)))
    expect(screen.queryByRole('list', { name: /Nuevas/ })).toBeNull()
    expect(screen.queryByRole('img', { name: 'Sin leer' })).toBeNull()
    expect(document.querySelector('.pzn-filter__count')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Marcar leídas' })).toBeNull()
  })

  it('visitUnread: sin foto no hay contadores; con foto nunca dice menos que las nuevas recordadas', () => {
    expect(visitUnread(null, new Map([['n-1', 'partidos']]))).toBeNull()
    expect(visitUnread(makeUnread(30, 0, 0), new Map([['n-1', 'partidos']]))).toEqual(makeUnread(30, 0, 0))
    expect(
      visitUnread(makeUnread(1, 0, 0), new Map([['a', 'partidos'], ['b', 'partidos'], ['c', 'equipo'], ['d', 'otra' as never]])),
    ).toEqual(makeUnread(2, 0, 1))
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
