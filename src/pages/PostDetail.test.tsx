import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { createComment, deletePost, getPost, listComments } from '../services/posts'
import type { CommentPage, CommentView, PostView } from '../services/posts'
import { makePost } from '../test/posts-fixtures'
import { makeAccessToken } from '../test/teams-fixtures'
import { DELETE_ERROR, POST_ERROR, POST_GONE, PostDetail } from './PostDetail'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  getPost: vi.fn(),
  deletePost: vi.fn(),
  cheerPost: vi.fn(),
  uncheerPost: vi.fn(),
  listComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
}))

const NOW = '2026-11-12T23:00:00.000Z'

let logout: ReturnType<typeof vi.fn<() => Promise<void>>>

function comment(id: string, nombre: string, body: string): CommentView {
  return { id, body, createdAt: '2026-11-12T22:30:00.000Z', author: { id: `usr-${id}`, nombre }, canDelete: false }
}

const comments = [
  comment('c-1', 'Seba Araya', 'Yo llego justo, salgo a las 19:30.'),
  comment('c-2', 'Javier Pérez', 'Yo llevo las pecheras.'),
  comment('c-3', 'Tomás Fuentes', 'Cuenten conmigo.'),
]

function commentPage(items: CommentView[], nextCursor: string | null = null): CommentPage {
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

interface RenderOptions {
  entry?: string
  accessToken?: string | null
  withUser?: boolean
}

function renderScreen({ entry = '/muro/p/p-1?comentario=c-2', accessToken = 'at-1', withUser = true }: RenderOptions = {}) {
  logout = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const value: AuthContextValue = {
    user: withUser
      ? { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
      : null,
    accessToken,
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout,
    updateUser: vi.fn(),
  }
  return render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/muro/p/:postId" element={<PostDetail />} />
            <Route path="/notificaciones" element={<p>Pantalla Notificaciones</p>} />
            <Route path="/muro" element={<p>Pantalla Muro</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

const myPost = makePost({
  body: 'Sábado 20:00 contra Ñuñoa. ¿Quién lleva las pecheras?',
  author: { id: 'usr-1', nombre: 'Ana' },
  commentsCount: 3,
  cheersCount: 7,
  canDelete: true,
})

describe('PostDetail (SCRUM-196 AC-6)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
    vi.mocked(getPost).mockResolvedValue(myPost)
    vi.mocked(listComments).mockResolvedValue(commentPage(comments))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sin token no pinta nada', () => {
    const { container } = renderScreen({ accessToken: null })
    expect(container).toBeEmptyDOMElement()
    expect(getPost).not.toHaveBeenCalled()
  })

  it('abre la publicación con "← Notificaciones", comentarios desplegados, el comentario resaltado y campo para responder', async () => {
    renderScreen()

    expect(screen.getByRole('link', { name: '← Notificaciones' })).toHaveAttribute('href', '/notificaciones')
    const article = await screen.findByRole('article', { name: 'Publicación de Ana' })
    expect(getPost).toHaveBeenCalledWith('at-1', 'p-1', expect.any(AbortSignal))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tu publicación')
    expect(article).toHaveTextContent('Sábado 20:00 contra Ñuñoa. ¿Quién lleva las pecheras?')
    expect(within(article).getByRole('button', { name: '¡Vamos! · 7' })).toBeInTheDocument()

    // Comentarios desplegados sin tocar nada.
    expect(within(article).getByRole('button', { name: '3 comentarios' })).toHaveAttribute('aria-expanded', 'true')
    const panel = within(article).getByRole('region', { name: 'Comentarios' })
    const items = await within(panel).findAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(listComments).toHaveBeenCalledWith('at-1', 'p-1', { limit: 20 }, expect.any(AbortSignal))

    // Solo el comentario de la notificación va resaltado (y se anuncia a lectores de pantalla).
    expect(items[1]).toHaveAttribute('data-highlight', 'true')
    expect(items[1]).toHaveTextContent('Yo llevo las pecheras.')
    expect(within(items[1]).getByText('Comentario de la notificación')).toHaveClass('pzc-sr')
    expect(items[0]).not.toHaveAttribute('data-highlight')
    expect(items[2]).not.toHaveAttribute('data-highlight')

    // Campo para responder.
    expect(within(panel).getByLabelText('Escribe un comentario…')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Enviar' })).toBeDisabled()
  })

  it('lleva el comentario resaltado a la vista', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      renderScreen()
      await screen.findByText('Yo llevo las pecheras.')
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' }))
      expect(scrollIntoView.mock.contexts[0]).toHaveAttribute('data-highlight', 'true')
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('"← Notificaciones" vuelve a la lista', async () => {
    const user = userEvent.setup()
    renderScreen()
    await screen.findByRole('article')

    await user.click(screen.getByRole('link', { name: '← Notificaciones' }))
    expect(await screen.findByText('Pantalla Notificaciones')).toBeInTheDocument()
  })

  it('sin ?comentario (notificación de "¡Vamos!") no resalta nada; publicación ajena se titula "Publicación"', async () => {
    vi.mocked(getPost).mockResolvedValue(makePost({ commentsCount: 3 }))
    renderScreen({ entry: '/muro/p/p-1' })

    await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Publicación$/)
    expect(await screen.findAllByRole('listitem')).toHaveLength(3)
    expect(document.querySelector('[data-highlight]')).toBeNull()
    expect(listComments).toHaveBeenCalledTimes(1)
  })

  it('sin usuario en la sesión usa el `sub` del token para saber si la publicación es propia', async () => {
    renderScreen({ accessToken: makeAccessToken('usr-1'), withUser: false })

    await screen.findByRole('article')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tu publicación')
  })

  it('el resaltado está en una página posterior: sigue cargando hasta encontrarlo', async () => {
    vi.mocked(listComments)
      .mockResolvedValueOnce(commentPage([comments[0]], 'cur-1'))
      .mockResolvedValueOnce(commentPage([comments[2]], 'cur-2'))
      .mockResolvedValueOnce(commentPage([comments[1]], 'cur-3'))
    renderScreen()

    const highlighted = await screen.findByText('Yo llevo las pecheras.')
    expect(highlighted.closest('li')).toHaveAttribute('data-highlight', 'true')
    expect(listComments).toHaveBeenCalledTimes(3)
    expect(listComments).toHaveBeenNthCalledWith(2, 'at-1', 'p-1', { limit: 20, cursor: 'cur-1' }, expect.any(AbortSignal))
    expect(listComments).toHaveBeenNthCalledWith(3, 'at-1', 'p-1', { limit: 20, cursor: 'cur-2' }, expect.any(AbortSignal))
    // Encontrado: no sigue cargando, y "Ver más" queda para el resto.
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeInTheDocument()
  })

  it('si la búsqueda del resaltado falla, quedan los comentarios cargados y "Ver más"', async () => {
    vi.mocked(listComments)
      .mockResolvedValueOnce(commentPage([comments[0]], 'cur-1'))
      .mockRejectedValueOnce(new Error('boom'))
    renderScreen()

    expect(await screen.findByText('Yo llego justo, salgo a las 19:30.')).toBeInTheDocument()
    await waitFor(() => expect(listComments).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeInTheDocument()
    expect(document.querySelector('[data-highlight]')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('la búsqueda del resaltado tiene tope: no pagina sin fin si el comentario ya no existe', async () => {
    let next = 0
    vi.mocked(listComments).mockImplementation(async () => {
      const start = next
      next += 20
      return commentPage(
        Array.from({ length: 20 }, (_, index) => comment(`x-${start + index}`, 'Ana', `Comentario ${start + index}`)),
        `cur-${next}`,
      )
    })
    renderScreen({ entry: '/muro/p/p-1?comentario=borrado' })

    expect(await screen.findByText('Comentario 99')).toBeInTheDocument()
    // 5 páginas de 20 = tope de 100.
    await act(async () => {
      await Promise.resolve()
    })
    expect(listComments).toHaveBeenCalledTimes(5)
  })

  it('responder agrega el comentario y sube el contador de la publicación', async () => {
    const user = userEvent.setup()
    vi.mocked(createComment).mockResolvedValue(comment('c-9', 'Ana', 'Gracias, Javier'))
    renderScreen()
    await screen.findByText('Yo llevo las pecheras.')

    await user.type(screen.getByLabelText('Escribe un comentario…'), 'Gracias, Javier')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(createComment).toHaveBeenCalledWith('at-1', 'p-1', 'Gracias, Javier')
    expect(await screen.findByText('Gracias, Javier')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '4 comentarios' })).toBeInTheDocument()
  })

  it('carga: esqueleto y estado anunciado', async () => {
    const request = deferred<PostView>()
    vi.mocked(getPost).mockReturnValue(request.promise)
    renderScreen()

    expect(screen.getByText('Cargando publicación…')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('post-skeleton')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Publicación$/)

    await act(async () => request.resolve(myPost))
    expect(screen.queryByTestId('post-skeleton')).toBeNull()
  })

  it('404: la publicación ya no está disponible, con salida al muro', async () => {
    vi.mocked(getPost).mockRejectedValue(new ApiError('Not found', 404))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(POST_GONE)
    expect(screen.getByRole('link', { name: 'Ir al muro' })).toHaveAttribute('href', '/muro')
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
    expect(listComments).not.toHaveBeenCalled()
  })

  it('error de red con "Reintentar"; un error que no es de la API usa el texto propio', async () => {
    const user = userEvent.setup()
    vi.mocked(getPost)
      .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      .mockRejectedValueOnce(new TypeError('x'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(POST_ERROR)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('article')).toBeInTheDocument()
  })

  it('401 al cargar cierra la sesión', async () => {
    vi.mocked(getPost).mockRejectedValue(new ApiError('Sesión vencida', 401))
    renderScreen()

    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  async function openDelete(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('article')
    await user.click(screen.getByRole('button', { name: 'Más opciones' }))
    await user.click(screen.getByRole('button', { name: 'Borrar publicación' }))
    return screen.findByRole('dialog')
  }

  it('borrar la publicación vuelve a las notificaciones (también si ya no existía: 404)', async () => {
    const user = userEvent.setup()
    vi.mocked(deletePost).mockResolvedValue(undefined)
    const { unmount } = renderScreen()
    await user.click(within(await openDelete(user)).getByRole('button', { name: 'Borrar' }))
    expect(deletePost).toHaveBeenCalledWith('at-1', 'p-1')
    expect(await screen.findByText('Pantalla Notificaciones')).toBeInTheDocument()
    unmount()

    vi.mocked(deletePost).mockRejectedValue(new ApiError('Not found', 404))
    renderScreen()
    await user.click(within(await openDelete(user)).getByRole('button', { name: 'Borrar' }))
    expect(await screen.findByText('Pantalla Notificaciones')).toBeInTheDocument()
  })

  it('si borrar falla, avisa en el modal y se queda; con 401 cierra la sesión', async () => {
    const user = userEvent.setup()
    vi.mocked(deletePost).mockRejectedValueOnce(new Error('boom'))
    renderScreen()
    const dialog = await openDelete(user)
    await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(DELETE_ERROR)
    expect(screen.queryByText('Pantalla Notificaciones')).toBeNull()

    vi.mocked(deletePost).mockRejectedValueOnce(new ApiError('Sesión vencida', 401))
    await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(screen.queryByText('Pantalla Notificaciones')).toBeNull()
  })

  it('la hora relativa se refresca cada minuto', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date('2026-11-12T22:05:00.000Z') })
    renderScreen()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('hace 5 min')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByText('hace 6 min')).toBeInTheDocument()
  })
})
