import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { listMatches } from '../services/matches'
import { getUnreadCount } from '../services/notifications'
import type { MatchListParams } from '../services/matches'
import {
  cheerPost,
  createComment,
  createPost,
  deleteComment,
  deletePost,
  listComments,
  listPosts,
  uncheerPost,
} from '../services/posts'
import type { CommentPage, CommentView, PostPage, PostView } from '../services/posts'
import { listTeams } from '../services/teams'
import { getMe } from '../services/users'
import { NO_ANSWERS } from '../test/availability-fixtures'
import { makeMatch } from '../test/matches-fixtures'
import { makePost, makePostMatch } from '../test/posts-fixtures'
import { teamSummary } from '../test/teams-fixtures'
import { Muro } from './Muro'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(),
  createPost: vi.fn(),
  deletePost: vi.fn(),
  cheerPost: vi.fn(),
  uncheerPost: vi.fn(),
  listComments: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn() }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn() }))
vi.mock('../services/matches', () => ({ listMatches: vi.fn() }))
// SCRUM-234: el panel del capitán se prueba en Muro.panel.test.tsx; aquí nadie marcó sus días.
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn() }))
// SCRUM-196: la campana y el aviso se prueban en Muro.notificaciones.test.tsx; aquí el contador
// responde 404 (backend sin notificaciones) y el muro funciona igual.
vi.mock('../services/notifications', () => ({
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}))

const ISO_WITH_SECONDS_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

const OFFENSIVE = 'Eso no se publica. Se comenta como en la cancha: con respeto y sin funar a nadie.'

const me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
  comunas: [
    { id: 'c-1', nombre: 'Ñuñoa' },
    { id: 'c-2', nombre: 'Macul' },
  ],
}

let logout: ReturnType<typeof vi.fn<() => Promise<void>>>

function page(items: PostView[], nextCursor: string | null = null): PostPage {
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

function renderMuro() {
  logout = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken: 'at-1',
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
        <MemoryRouter initialEntries={['/muro']}>
          <Routes>
            <Route path="/muro" element={<Muro />} />
            <Route path="/partidos/nuevo" element={<p>Pantalla El Desafío</p>} />
            <Route path="/profile" element={<p>Perfil</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

/** Partidos del usuario según el scope pedido (el badge pide `received`). */
function mockMatches(matches = [makeMatch({ id: 'm-next', status: 'confirmado' })], received = 0) {
  vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) =>
    params.scope === 'received'
      ? { matches: [], total: received, limit: 1, offset: 0 }
      : { matches, total: matches.length, limit: 50, offset: 0 },
  )
}

async function composer() {
  const form = await screen.findByRole('form', { name: 'Publicar en el muro' })
  await waitFor(() => expect(within(form).getByLabelText('Para')).toBeEnabled())
  return form
}

describe('Muro (SCRUM-172)', () => {
  beforeEach(() => {
    // reset (no solo clear): ninguna respuesta "Once" pendiente pasa de un test a otro.
    vi.resetAllMocks()
    vi.mocked(listComments).mockResolvedValue({ items: [], nextCursor: null })
    vi.mocked(getMe).mockResolvedValue(me)
    vi.mocked(listTeams).mockResolvedValue([teamSummary])
    mockMatches()
    vi.mocked(getTeamAvailability).mockResolvedValue(NO_ANSWERS)
    vi.mocked(listPosts).mockResolvedValue(page([makePost()]))
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('Not found', 404))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('saludo, navegación y aside', () => {
    it('AC2/AC3: "Muro" es el primer ítem y está activo; saludo con nombre y comunas', async () => {
      renderMuro()

      const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
      const links = within(nav).getAllByRole('link')
      expect(links[0]).toHaveTextContent('Muro')
      expect(links[0]).toHaveAttribute('aria-current', 'page')
      expect(links[0]).toHaveAttribute('href', '/muro')
      expect(await screen.findByText('Muro · Ñuñoa y Macul')).toBeInTheDocument()
      const h1 = screen.getByRole('heading', { level: 1 })
      expect(h1).toHaveTextContent('Hola, Ana. Esto pasa en tu cancha.')
      expect(within(h1).getByText('Esto pasa en tu cancha.')).toHaveClass('pzm-accent')
    })

    it('sin comunas el eyebrow dice solo "Muro"; si /me falla usa el nombre de la sesión', async () => {
      vi.mocked(getMe).mockRejectedValue(new Error('caído'))
      renderMuro()

      await waitFor(() => expect(getMe).toHaveBeenCalled())
      const greet = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement
      expect(await within(greet).findByText('Muro')).toHaveClass('pzc-eyebrow')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hola, Ana.')
    })

    it('badge de recibidos pendientes en "Partidos" de la navegación', async () => {
      mockMatches(undefined, 2)
      renderMuro()

      const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
      const link = await within(nav).findByRole('link', { name: /^Partidos.*2 pendientes de respuesta$/ })
      expect(link).toHaveAttribute('href', '/partidos?tab=recibidos')
    })

    it('AC12: "Tu próximo partido" muestra el primer confirmado futuro con enlace al detalle', async () => {
      renderMuro()

      const next = screen.getByRole('region', { name: 'Tu próximo partido' })
      expect(await within(next).findByText('Halcones')).toBeInTheDocument()
      expect(within(next).getByText('Leones')).toBeInTheDocument()
      expect(within(next).getByText('sáb 26 oct · 18:00 · Cancha Ñuñoa')).toBeInTheDocument()
      expect(within(next).getByText('CONFIRMADO ✓')).toBeInTheDocument()
      expect(within(next).getByRole('link', { name: 'Ver partido' })).toHaveAttribute('href', '/partidos/m-next')
      expect(listMatches).toHaveBeenCalledWith(
        'at-1',
        { scope: 'all', from: expect.stringMatching(ISO_WITH_SECONDS_Z), limit: 50 },
        expect.any(AbortSignal),
      )
    })

    it('SCRUM-180 AC1/AC2: pide from=ahora; con 60 partidos pasados el próximo confirmado igual aparece', async () => {
      const NOW = '2026-11-13T20:00:00.000Z'
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
      const past = Array.from({ length: 60 }, (_, i) =>
        makeMatch({ id: `m-past-${i}`, status: 'confirmado', startAt: '2026-01-01T12:00:00.000Z' }),
      )
      const future = makeMatch({ id: 'm-next', status: 'confirmado' })
      // El backend respeta `from` (startAt >= from) y limit: sin `from`, el tope de 50 dejaría afuera al futuro.
      vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => {
        if (params.scope === 'received') return { matches: [], total: 0, limit: 1, offset: 0 }
        const all = [...past, future].filter((m) => !params.from || m.startAt >= params.from)
        return { matches: all.slice(0, params.limit), total: all.length, limit: params.limit ?? 20, offset: 0 }
      })
      renderMuro()

      const next = screen.getByRole('region', { name: 'Tu próximo partido' })
      expect(await within(next).findByText('Halcones')).toBeInTheDocument()
      expect(within(next).getByRole('link', { name: 'Ver partido' })).toHaveAttribute('href', '/partidos/m-next')
      const call = vi.mocked(listMatches).mock.calls.find(([, params]) => params.scope === 'all')
      expect(call?.[1]).toEqual({ scope: 'all', from: NOW, limit: 50 })
    })

    it('sin partidos agendados: texto y línea de apoyo, sin enlace duplicado (SCRUM-211); si falla, lo dice', async () => {
      mockMatches([makeMatch({ status: 'propuesto' })])
      const view = renderMuro()
      const next = screen.getByRole('region', { name: 'Tu próximo partido' })
      expect(await within(next).findByText('Sin partidos agendados')).toBeInTheDocument()
      expect(within(next).getByText('Desafía a un equipo de tus comunas y juega esta semana.')).toHaveClass(
        'pzm-next__hint',
      )
      // Un solo "Lanzar desafío" por vista: el de la barra fija (móvil).
      expect(within(next).queryByRole('link')).toBeNull()
      expect(screen.getAllByRole('link', { name: /^Lanzar desafío/ })).toHaveLength(1)
      view.unmount()

      vi.mocked(listMatches).mockRejectedValue(new Error('caído'))
      renderMuro()
      expect(await screen.findByText('No pudimos cargar tus partidos.')).toBeInTheDocument()
    })

    describe('SCRUM-206 AC-3: cargando sin cambiar de alto', () => {
      const KEY = 'fenix.muro.proximo:usr-1'

      /** `GET /matches?scope=all` queda pendiente hasta que el test lo resuelva o rechace. */
      function pendingMatches() {
        const all = deferred<{ matches: ReturnType<typeof makeMatch>[]; total: number; limit: number; offset: number }>()
        vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) =>
          params.scope === 'received' ? { matches: [], total: 0, limit: 1, offset: 0 } : all.promise,
        )
        return all
      }

      beforeEach(() => window.localStorage.clear())
      afterEach(() => window.localStorage.clear())

      it('primera visita: esqueleto con la geometría de la tarjeta versus y "Cargando…" anunciado', async () => {
        const all = pendingMatches()
        renderMuro()

        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        const skeleton = within(next).getByTestId('proximo-esqueleto')
        // Mismas clases que MatchVersus: el alto sale de la misma hoja, no de un número fijo.
        expect(skeleton).toHaveClass('pzm-versus', 'pzm-versus--placeholder')
        expect(skeleton.querySelectorAll('.pzm-versus__teams .pzm-shield')).toHaveLength(2)
        expect(skeleton.querySelector('.pzm-versus__vs')).not.toBeNull()
        expect(skeleton.querySelectorAll('.pzm-versus__name')).toHaveLength(2)
        expect(skeleton.querySelector('.pzm-versus__line')).not.toBeNull()
        // El lugar del enlace "Ver partido" (44 px) también se reserva, sin ser un enlace.
        expect(within(next).getByTestId('proximo-esqueleto-enlace')).toHaveClass('pzm-link')
        expect(within(next).queryByRole('link')).toBeNull()
        // Las formas son decorativas; lo que se anuncia es "Cargando…".
        expect(skeleton.querySelector('.pzm-versus__teams')).toHaveAttribute('aria-hidden', 'true')
        expect(within(next).getByRole('status')).toHaveTextContent('Cargando…')

        all.resolve({ matches: [makeMatch({ id: 'm-next', status: 'confirmado' })], total: 1, limit: 50, offset: 0 })
        expect(await within(next).findByText('Halcones')).toBeInTheDocument()
        expect(within(next).queryByTestId('proximo-esqueleto')).toBeNull()
        expect(within(next).queryByTestId('proximo-esqueleto-enlace')).toBeNull()
        expect(window.localStorage.getItem(KEY)).toBe('versus')
      })

      it('sin próximo partido: lo recuerda y la visita siguiente reserva solo el alto del estado vacío', async () => {
        mockMatches([])
        const first = renderMuro()
        expect(await screen.findByText('Sin partidos agendados')).toBeInTheDocument()
        expect(window.localStorage.getItem(KEY)).toBe('vacio')
        first.unmount()

        const all = pendingMatches()
        renderMuro()
        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        // Misma forma que "Sin partidos agendados" + enlace: texto de una línea y lugar del enlace.
        expect(within(next).queryByTestId('proximo-esqueleto')).toBeNull()
        expect(within(next).getByRole('status')).toHaveTextContent('Cargando…')
        expect(within(next).getByRole('status')).toHaveClass('pzm-muted')
        expect(within(next).getByTestId('proximo-esqueleto-enlace')).toHaveClass('pzm-link')

        all.resolve({ matches: [], total: 0, limit: 50, offset: 0 })
        expect(await within(next).findByText('Desafía a un equipo de tus comunas y juega esta semana.')).toBeInTheDocument()
        expect(within(next).queryByTestId('proximo-esqueleto-enlace')).toBeNull()
      })

      it('review S2: los textos de muestra no son texto del documento (no se buscan ni copian)', () => {
        pendingMatches()
        renderMuro()
        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        const samples = next.querySelectorAll('[data-muestra]')
        expect(samples).toHaveLength(3)
        for (const sample of samples) expect(sample.textContent).toBe('')
        expect(next.textContent).not.toMatch(/Deportivo|Rival FC|Cancha sintética/)
      })

      it('review S1: si falla, el error conserva el alto del esqueleto (no sube el muro)', async () => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
          return { height: this.classList.contains('pzm-next') ? 323 : 0 } as DOMRect
        })
        const all = pendingMatches()
        renderMuro()
        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        expect(next.style.minHeight).toBe('')

        all.reject(new Error('caído'))
        expect(await within(next).findByText('No pudimos cargar tus partidos.')).toBeInTheDocument()
        expect(next.style.minHeight).toBe('323px')
        vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore()
      })

      it('review S1: con datos no queda ningún alto fijado', async () => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
          () => ({ height: 323 }) as DOMRect,
        )
        const all = pendingMatches()
        renderMuro()
        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        all.resolve({ matches: [], total: 0, limit: 50, offset: 0 })
        expect(await within(next).findByText('Sin partidos agendados')).toBeInTheDocument()
        expect(next.style.minHeight).toBe('')
        vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore()
      })

      it('si falla, muestra el error y no cambia lo recordado', async () => {
        window.localStorage.setItem(KEY, 'vacio')
        const all = pendingMatches()
        renderMuro()
        const next = screen.getByRole('region', { name: 'Tu próximo partido' })
        expect(within(next).getByTestId('proximo-esqueleto-enlace')).toBeInTheDocument()

        all.reject(new Error('caído'))
        expect(await within(next).findByText('No pudimos cargar tus partidos.')).toBeInTheDocument()
        expect(within(next).queryByTestId('proximo-esqueleto-enlace')).toBeNull()
        expect(window.localStorage.getItem(KEY)).toBe('vacio')
      })
    })

    it('AC12: el CTA fijo "Lanzar desafío" lleva al flujo de El Desafío', async () => {
      const user = userEvent.setup()
      renderMuro()

      const cta = screen.getByRole('link', { name: 'Lanzar desafío' })
      expect(cta).toHaveAttribute('href', '/partidos/nuevo')
      // SCRUM-211: el botón del lienzo, dentro de la barra fija.
      expect(cta).toHaveClass('pzd-launch', 'pzc-dock__primary')
      expect(cta.closest('.pzc-dock')).not.toBeNull()
      await user.click(cta)
      expect(await screen.findByText('Pantalla El Desafío')).toBeInTheDocument()
    })

    it('accesos rápidos (3), caja de reglas y Cerrar sesión', async () => {
      const user = userEvent.setup()
      renderMuro()

      const quick = screen.getByRole('navigation', { name: 'Accesos rápidos' })
      expect(within(quick).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
        '/teams',
        '/venues',
        '/partidos',
      ])
      expect(screen.getByText('Se comenta como en la cancha.')).toBeInTheDocument()
      expect(
        screen.getByText('Con respeto y sin funar a nadie. Lo que publicas lo ven solo tus comunas o tu equipo.'),
      ).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
      expect(logout).toHaveBeenCalledTimes(1)
    })
  })

  describe('composer', () => {
    it('AC4: "Para" lista sus comunas y sus equipos no archivados', async () => {
      renderMuro()
      const form = await composer()

      const select = within(form).getByLabelText('Para')
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Comuna: Ñuñoa',
        'Comuna: Macul',
        'Equipo: Los Pumas',
      ])
      expect(within(form).getByLabelText('Escribe una publicación')).toHaveAttribute(
        'placeholder',
        '¿Qué pasó en la cancha?',
      )
    })

    it('AC4: sin comunas ni equipos explica cómo habilitarlo', async () => {
      vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [] })
      vi.mocked(listTeams).mockResolvedValue([])
      renderMuro()

      expect(await screen.findByText('Para publicar, elige tus comunas o únete a un equipo')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Elegir mis comunas' })).toHaveAttribute('href', '/profile')
      expect(screen.getByRole('link', { name: 'Ver mis equipos' })).toHaveAttribute('href', '/teams')
      expect(screen.queryByRole('form', { name: 'Publicar en el muro' })).not.toBeInTheDocument()
    })

    it('AC5: "Publicar" deshabilitado si vacío, solo espacios o más de 500; contador al acercarse', async () => {
      const user = userEvent.setup()
      renderMuro()
      const form = await composer()
      const textarea = within(form).getByLabelText('Escribe una publicación')
      const publish = within(form).getByRole('button', { name: 'Publicar' })

      expect(publish).toBeDisabled()
      await user.type(textarea, '   ')
      expect(publish).toBeDisabled()
      await user.clear(textarea)
      await user.click(textarea)
      await user.paste('a'.repeat(399))
      expect(within(form).queryByText(/\/500$/)).not.toBeInTheDocument()
      expect(publish).toBeEnabled()
      await user.paste('a'.repeat(102))
      expect(within(form).getByText('501/500')).toBeInTheDocument()
      expect(publish).toBeDisabled()
      expect(textarea).toHaveAttribute('aria-invalid', 'true')
      await user.type(textarea, '{Backspace}')
      expect(within(form).getByText('500/500')).toBeInTheDocument()
      expect(publish).toBeEnabled()
    })

    it('AC5: publicar lo muestra arriba del feed y limpia el borrador', async () => {
      const user = userEvent.setup()
      const created = makePost({
        id: 'p-new',
        body: 'Partidazo hoy',
        author: { id: 'usr-1', nombre: 'Ana' },
        audience: { type: 'team', team: { id: 'team-1', name: 'Los Pumas' } },
        createdAt: new Date().toISOString(),
        canDelete: true,
      })
      vi.mocked(createPost).mockResolvedValue(created)
      renderMuro()
      const form = await composer()
      await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })

      await user.type(within(form).getByLabelText('Escribe una publicación'), '  Partidazo hoy  ')
      await user.selectOptions(within(form).getByLabelText('Para'), 'Equipo: Los Pumas')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      expect(createPost).toHaveBeenCalledWith('at-1', {
        body: 'Partidazo hoy',
        audience: { type: 'team', id: 'team-1' },
      })
      const articles = await screen.findAllByRole('article')
      expect(articles[0]).toHaveAccessibleName('Publicación de Ana')
      expect(articles[0]).toHaveAttribute('data-fresh', 'true')
      expect(within(articles[0]).getByText('ahora')).toBeInTheDocument()
      expect(within(articles[0]).getByText(/Los Pumas/)).toBeInTheDocument()
      expect(articles).toHaveLength(2)
      expect(within(form).getByLabelText('Escribe una publicación')).toHaveValue('')
      expect(screen.getByText('Publicación publicada.')).toBeInTheDocument()
    })

    it('adjuntar partido: lista confirmados y propuestos futuros y envía matchId', async () => {
      const user = userEvent.setup()
      mockMatches([
        makeMatch({ id: 'm-old', status: 'confirmado', startAt: '2020-01-01T12:00:00.000Z' }),
        makeMatch({ id: 'm-prop', status: 'propuesto' }),
        makeMatch({ id: 'm-canc', status: 'cancelado' }),
      ])
      vi.mocked(createPost).mockResolvedValue(makePost({ id: 'p-new' }))
      renderMuro()
      const form = await composer()

      const attach = await within(form).findByLabelText('Adjuntar partido')
      expect(within(attach).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Sin partido',
        'Halcones vs Leones · sáb 26 oct · 18:00',
      ])
      await user.selectOptions(attach, 'm-prop')
      await user.type(within(form).getByLabelText('Escribe una publicación'), 'Vengan')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      expect(createPost).toHaveBeenCalledWith('at-1', {
        body: 'Vengan',
        audience: { type: 'comuna', id: 'c-1' },
        matchId: 'm-prop',
      })
    })

    it('AC6: 422 OFFENSIVE_CONTENT → alerta inline, borrador conservado y foco al textarea', async () => {
      const user = userEvent.setup()
      vi.mocked(createPost).mockRejectedValue(
        new ApiError(OFFENSIVE, 422, [{ field: 'body', code: 'OFFENSIVE_CONTENT', message: OFFENSIVE }]),
      )
      renderMuro()
      const form = await composer()
      const textarea = within(form).getByLabelText('Escribe una publicación')

      await user.type(textarea, 'texto feo')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      const alert = await within(form).findByRole('alert')
      expect(alert).toHaveTextContent(OFFENSIVE)
      expect(textarea).toHaveValue('texto feo')
      expect(textarea).toHaveFocus()
      expect(textarea).toHaveAccessibleDescription(OFFENSIVE)
      expect(screen.getAllByRole('article')).toHaveLength(1)
    })

    it('otros errores (403 NOT_IN_AUDIENCE) muestran el mensaje del backend', async () => {
      const user = userEvent.setup()
      vi.mocked(createPost).mockRejectedValue(new ApiError('No perteneces a ese equipo.', 403))
      renderMuro()
      const form = await composer()

      await user.type(within(form).getByLabelText('Escribe una publicación'), 'hola')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      expect(await within(form).findByRole('alert')).toHaveTextContent('No perteneces a ese equipo.')
    })

    it('mientras publica muestra "Publicando…" y no permite doble envío', async () => {
      const user = userEvent.setup()
      const pending = deferred<PostView>()
      vi.mocked(createPost).mockReturnValue(pending.promise)
      renderMuro()
      const form = await composer()

      await user.type(within(form).getByLabelText('Escribe una publicación'), 'hola')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))
      expect(within(form).getByRole('button', { name: 'Publicando…' })).toBeDisabled()
      await act(async () => pending.resolve(makePost({ id: 'p-x' })))
      expect(createPost).toHaveBeenCalledTimes(1)
    })

    it('401 al publicar cierra la sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(createPost).mockRejectedValue(new ApiError('Sesión expirada', 401))
      renderMuro()
      const form = await composer()

      await user.type(within(form).getByLabelText('Escribe una publicación'), 'hola')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      await waitFor(() => expect(logout).toHaveBeenCalled())
      expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
    })

    it('si fallan los equipos: aviso con Reintentar que vuelve a pedirlos', async () => {
      const user = userEvent.setup()
      vi.mocked(listTeams).mockRejectedValueOnce(new Error('caído')).mockResolvedValue([teamSummary])
      renderMuro()

      const retry = await screen.findByRole('button', { name: 'Reintentar' })
      expect(screen.getByText(/No pudimos cargar todos tus destinos/)).toBeInTheDocument()
      await user.click(retry)
      const form = await composer()
      expect(await within(form).findByRole('option', { name: 'Equipo: Los Pumas' })).toBeInTheDocument()
      expect(listTeams).toHaveBeenCalledTimes(2)
    })

    it('mientras cargan los destinos el select está deshabilitado', async () => {
      vi.mocked(getMe).mockReturnValue(new Promise(() => undefined))
      renderMuro()

      const form = await screen.findByRole('form', { name: 'Publicar en el muro' })
      expect(within(form).getByLabelText('Para')).toBeDisabled()
      expect(within(form).getByRole('option', { name: 'Cargando…' })).toBeInTheDocument()
    })
  })

  describe('feed', () => {
    it('AC8: estado de carga con 3 esqueletos', () => {
      vi.mocked(listPosts).mockReturnValue(new Promise(() => undefined))
      renderMuro()

      expect(screen.getAllByTestId('muro-skeleton')).toHaveLength(3)
      expect(screen.getByText('Cargando publicaciones…')).toHaveAttribute('role', 'status')
    })

    it('AC8: vacío con el texto del spec', async () => {
      vi.mocked(listPosts).mockResolvedValue(page([]))
      renderMuro()

      expect(await screen.findByText('Muro tranquilo por ahora.')).toBeInTheDocument()
      expect(screen.getByText('Publica algo y que tu equipo se entere primero.')).toBeInTheDocument()
    })

    it('AC8: error con Reintentar que recarga', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts)
        .mockRejectedValueOnce(new ApiError('El servidor no respondió correctamente (código 500).', 500))
        .mockResolvedValue(page([makePost()]))
      renderMuro()

      const feed = screen.getByRole('region', { name: 'Publicaciones' })
      expect(await within(feed).findByRole('alert')).toHaveTextContent('El servidor no respondió correctamente (código 500).')
      await user.click(within(feed).getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })).toBeInTheDocument()
      expect(listPosts).toHaveBeenCalledTimes(2)
    })

    it('401 en el feed cierra la sesión', async () => {
      vi.mocked(listPosts).mockRejectedValue(new ApiError('Sesión expirada', 401))
      renderMuro()
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('AC7: filtros piden filter=all|team|comunas y reflejan aria-pressed', async () => {
      const user = userEvent.setup()
      renderMuro()
      await screen.findByRole('article')

      const group = screen.getByRole('group', { name: 'Filtrar el muro' })
      const [all, team, comunas] = within(group).getAllByRole('button')
      expect(all).toHaveTextContent('Todo')
      expect(all).toHaveAttribute('aria-pressed', 'true')
      expect(team).toHaveAttribute('aria-pressed', 'false')
      expect(listPosts).toHaveBeenLastCalledWith('at-1', { filter: 'all', limit: 20 }, expect.any(AbortSignal))

      await user.click(team)
      expect(team).toHaveTextContent('Mi equipo')
      expect(team).toHaveAttribute('aria-pressed', 'true')
      expect(all).toHaveAttribute('aria-pressed', 'false')
      expect(listPosts).toHaveBeenLastCalledWith('at-1', { filter: 'team', limit: 20 }, expect.any(AbortSignal))

      await user.click(comunas)
      expect(comunas).toHaveTextContent('Mis comunas')
      expect(listPosts).toHaveBeenLastCalledWith('at-1', { filter: 'comunas', limit: 20 }, expect.any(AbortSignal))
    })

    it('AC8: "Cargar más" pide la página siguiente con nextCursor y la agrega sin duplicar', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts)
        .mockResolvedValueOnce(page([makePost({ id: 'p-1' }), makePost({ id: 'p-2', author: { id: 'u3', nombre: 'Carla' } })], 'cur-2'))
        .mockResolvedValueOnce(page([makePost({ id: 'p-2', author: { id: 'u3', nombre: 'Carla' } }), makePost({ id: 'p-3', author: { id: 'u4', nombre: 'Diego' } })], null))
      renderMuro()

      await user.click(await screen.findByRole('button', { name: 'Cargar más' }))

      expect(listPosts).toHaveBeenLastCalledWith('at-1', { filter: 'all', limit: 20, cursor: 'cur-2' })
      expect(await screen.findByRole('article', { name: 'Publicación de Diego' })).toBeInTheDocument()
      expect(screen.getAllByRole('article')).toHaveLength(3)
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
    })

    it('"Cargar más": en vuelo se deshabilita; si falla avisa y deja reintentar', async () => {
      const user = userEvent.setup()
      const more = deferred<PostPage>()
      vi.mocked(listPosts)
        .mockResolvedValueOnce(page([makePost()], 'cur-2'))
        .mockReturnValueOnce(more.promise)
        .mockResolvedValueOnce(page([makePost({ id: 'p-9', author: { id: 'u9', nombre: 'Eva' } })]))
      renderMuro()

      await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
      expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled()
      await act(async () => more.reject(new ApiError('Sin conexión', 0, [], 'network')))

      expect(await screen.findByText('Sin conexión')).toHaveAttribute('role', 'alert')
      await user.click(screen.getByRole('button', { name: 'Cargar más' }))
      expect(await screen.findByRole('article', { name: 'Publicación de Eva' })).toBeInTheDocument()
      expect(screen.queryByText('Sin conexión')).not.toBeInTheDocument()
    })

    it('una página de "Cargar más" que llega después de cambiar de filtro se descarta', async () => {
      const user = userEvent.setup()
      const more = deferred<PostPage>()
      vi.mocked(listPosts)
        .mockResolvedValueOnce(page([makePost()], 'cur-2'))
        .mockReturnValueOnce(more.promise)
        .mockResolvedValueOnce(page([makePost({ id: 'p-t', author: { id: 'u5', nombre: 'Equipo Uno' } })]))
      renderMuro()

      await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
      await user.click(screen.getByRole('button', { name: 'Mi equipo' }))
      expect(await screen.findByRole('article', { name: 'Publicación de Equipo Uno' })).toBeInTheDocument()
      await act(async () => more.resolve(page([makePost({ id: 'p-old', author: { id: 'u6', nombre: 'Viejo' } })])))

      expect(screen.queryByRole('article', { name: 'Publicación de Viejo' })).not.toBeInTheDocument()
      expect(screen.getAllByRole('article')).toHaveLength(1)
    })
  })

  describe('publicación', () => {
    it('AC11: el cuerpo es texto plano (nada de HTML) con saltos de línea conservados', async () => {
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ body: '<b>hola</b>\n<img src=x onerror=alert(1)>' })]))
      renderMuro()

      const article = await screen.findByRole('article')
      const body = article.querySelector('.pzm-post__body')
      expect(body?.textContent).toBe('<b>hola</b>\n<img src=x onerror=alert(1)>')
      expect(article.querySelector('b')).toBeNull()
      expect(article.querySelector('img')).toBeNull()
    })

    it('autor · audiencia · tiempo; avatar amarillo solo si es mía; contadores visibles', async () => {
      vi.mocked(listPosts).mockResolvedValue(
        page([
          makePost({ id: 'p-mine', author: { id: 'usr-1', nombre: 'Ana' }, cheersCount: 4, cheeredByMe: true, commentsCount: 1 }),
          makePost({ id: 'p-other', audience: { type: 'team', team: { id: 't', name: 'Los Pumas' } }, commentsCount: 3 }),
        ]),
      )
      renderMuro()

      const mine = await screen.findByRole('article', { name: 'Publicación de Ana' })
      const other = screen.getByRole('article', { name: 'Publicación de Bruno Díaz' })
      expect(mine.querySelector('.pzm-avatar')).toHaveAttribute('data-mine', 'true')
      expect(other.querySelector('.pzm-avatar')).toHaveAttribute('data-mine', 'false')
      expect(other.querySelector('.pzm-avatar')).toHaveTextContent('BD')
      expect(within(other).getByText(/· Los Pumas/)).toBeInTheDocument()
      expect(within(mine).getByText(/· Ñuñoa/)).toBeInTheDocument()
      expect(within(mine).getByRole('button', { name: '¡Vamos! · 4' })).toHaveAttribute('aria-pressed', 'true')
      expect(within(mine).getByRole('button', { name: '1 comentario' })).toHaveAttribute('aria-expanded', 'false')
      expect(within(other).getByRole('button', { name: '3 comentarios' })).toBeInTheDocument()
      expect(within(other).getByRole('button', { name: '¡Vamos! · 0' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('AC9: tarjeta versus con sello según el estado', async () => {
      vi.mocked(listPosts).mockResolvedValue(
        page([
          makePost({ id: 'a', author: { id: 'u1', nombre: 'Uno' }, match: makePostMatch('confirmado') }),
          makePost({ id: 'b', author: { id: 'u2', nombre: 'Dos' }, match: makePostMatch('propuesto') }),
          makePost({ id: 'c', author: { id: 'u3', nombre: 'Tres' }, match: makePostMatch('cancelado') }),
          makePost({
            id: 'd',
            author: { id: 'u4', nombre: 'Cuatro' },
            match: { ...makePostMatch('rechazado'), teams: { proponente: { id: 't', name: 'Halcones' }, rival: null } },
          }),
        ]),
      )
      renderMuro()

      const confirmed = await screen.findByRole('article', { name: 'Publicación de Uno' })
      expect(within(confirmed).getByText('CONFIRMADO ✓')).toHaveAttribute('data-kind', 'confirmado')
      expect(within(confirmed).getByText('Leones Azules')).toBeInTheDocument()
      expect(within(confirmed).getByText('LA')).toBeInTheDocument()
      expect(within(confirmed).getByText('sáb 26 oct · 18:00 · Cancha Ñuñoa')).toBeInTheDocument()

      const proposed = screen.getByRole('article', { name: 'Publicación de Dos' })
      expect(within(proposed).getByText('POR CONFIRMAR')).toHaveAttribute('data-kind', 'propuesto')
      expect(within(proposed).queryByText('CONFIRMADO ✓')).not.toBeInTheDocument()

      const cancelled = screen.getByRole('article', { name: 'Publicación de Tres' })
      expect(cancelled.querySelector('.pzm-stamp')).toBeNull()
      expect(cancelled.querySelector('.pzm-versus')).toHaveAttribute('data-status', 'cancelado')
      expect(within(cancelled).getByText('Partido cancelado')).toBeInTheDocument()

      const rejected = screen.getByRole('article', { name: 'Publicación de Cuatro' })
      expect(within(rejected).getByText('Por definir')).toBeInTheDocument()
      expect(within(rejected).getByText('Partido rechazado')).toBeInTheDocument()
    })

    it('AC10: sin canDelete no hay menú "···"', async () => {
      renderMuro()
      const article = await screen.findByRole('article')
      expect(within(article).queryByRole('button', { name: 'Más opciones' })).not.toBeInTheDocument()
    })

    it('AC10: con canDelete el menú borra tras confirmar y el foco va al feed', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ canDelete: true }), makePost({ id: 'p-2', author: { id: 'u', nombre: 'Otro' } })]))
      vi.mocked(deletePost).mockResolvedValue(undefined)
      renderMuro()

      const article = await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })
      const more = within(article).getByRole('button', { name: 'Más opciones' })
      expect(more).toHaveAttribute('aria-expanded', 'false')
      await user.click(more)
      expect(more).toHaveAttribute('aria-expanded', 'true')
      await user.click(within(article).getByRole('button', { name: 'Borrar publicación' }))

      const dialog = screen.getByRole('dialog', { name: '¿Borrar esta publicación?' })
      expect(deletePost).not.toHaveBeenCalled()
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))

      expect(deletePost).toHaveBeenCalledWith('at-1', 'p-1')
      await waitFor(() => expect(screen.queryByRole('article', { name: 'Publicación de Bruno Díaz' })).not.toBeInTheDocument())
      expect(screen.getAllByRole('article')).toHaveLength(1)
      expect(screen.getByText('Publicación borrada.')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Publicaciones' })).toHaveFocus())
    })

    it('borrar: "Volver" cancela; Escape y clic fuera cierran el menú', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ canDelete: true })]))
      renderMuro()

      const article = await screen.findByRole('article')
      const more = within(article).getByRole('button', { name: 'Más opciones' })
      await user.click(more)
      await user.keyboard('{Escape}')
      expect(within(article).queryByRole('button', { name: 'Borrar publicación' })).not.toBeInTheDocument()
      expect(more).toHaveFocus()

      await user.click(more)
      await user.click(screen.getByRole('heading', { level: 1 }))
      expect(within(article).queryByRole('button', { name: 'Borrar publicación' })).not.toBeInTheDocument()

      await user.click(more)
      await user.click(within(article).getByRole('button', { name: 'Borrar publicación' }))
      await user.click(screen.getByRole('button', { name: 'Volver' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(deletePost).not.toHaveBeenCalled()
      expect(screen.getByRole('article')).toBeInTheDocument()
    })

    it('borrar: si falla muestra el error en el modal y conserva la publicación; 404 la quita', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ canDelete: true })]))
      vi.mocked(deletePost)
        .mockRejectedValueOnce(new ApiError('El servidor no respondió correctamente (código 500).', 500))
        .mockRejectedValueOnce(new ApiError('No encontrado', 404))
      renderMuro()

      const article = await screen.findByRole('article')
      await user.click(within(article).getByRole('button', { name: 'Más opciones' }))
      await user.click(within(article).getByRole('button', { name: 'Borrar publicación' }))
      const dialog = screen.getByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))

      expect(await within(dialog).findByRole('alert')).toHaveTextContent('El servidor no respondió correctamente (código 500).')
      expect(screen.getByRole('article')).toBeInTheDocument()

      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
      await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument())
      expect(await screen.findByText('Muro tranquilo por ahora.')).toBeInTheDocument()
    })

    it('borrar: 401 cierra la sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ canDelete: true })]))
      vi.mocked(deletePost).mockRejectedValue(new ApiError('Sesión expirada', 401))
      renderMuro()

      const article = await screen.findByRole('article')
      await user.click(within(article).getByRole('button', { name: 'Más opciones' }))
      await user.click(within(article).getByRole('button', { name: 'Borrar publicación' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('el reloj relativo se refresca cada minuto', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.setSystemTime(new Date('2026-11-12T23:00:00.000Z'))
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ createdAt: '2026-11-12T22:59:30.000Z' })]))
      renderMuro()

      const article = await screen.findByRole('article')
      expect(within(article).getByText('ahora')).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(60_000)
      })
      expect(within(article).getByText('hace 1 min')).toBeInTheDocument()
    })
  })

  describe('correcciones de review (SCRUM-172)', () => {
    it('sin access token (sesión cerrándose) no pinta nada', () => {
      const value: AuthContextValue = {
        user: null,
        accessToken: null,
        status: 'ready',
        login: vi.fn(),
        register: vi.fn(),
        loginWithGoogle: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
      }
      const { container } = render(
        <AuthContext.Provider value={value}>
          <MemoryRouter>
            <Muro />
          </MemoryRouter>
        </AuthContext.Provider>,
      )
      expect(container).toBeEmptyDOMElement()
      expect(listPosts).not.toHaveBeenCalled()
    })

    it('badge en singular con 1 pendiente', async () => {
      mockMatches(undefined, 1)
      renderMuro()
      const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
      expect(await within(nav).findByRole('link', { name: /^Partidos.*1 pendiente de respuesta$/ })).toBeInTheDocument()
    })

    it('S1: si fallan /me y /teams no dice "elige tus comunas": ofrece reintentar', async () => {
      vi.mocked(getMe).mockRejectedValue(new Error('caído'))
      vi.mocked(listTeams).mockRejectedValue(new Error('caído'))
      renderMuro()

      expect(await screen.findByText(/No pudimos cargar todos tus destinos/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
      expect(screen.queryByText('Para publicar, elige tus comunas o únete a un equipo')).not.toBeInTheDocument()
      const form = screen.getByRole('form', { name: 'Publicar en el muro' })
      expect(within(form).getByRole('button', { name: 'Publicar' })).toBeDisabled()
    })

    it('S2: con "Mi equipo" activo, publicar en una comuna no la mete en el feed y lo avisa', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ id: 'p-t', audience: { type: 'team', team: { id: 'team-1', name: 'Los Pumas' } } })]))
      vi.mocked(createPost).mockResolvedValue(makePost({ id: 'p-new', author: { id: 'usr-1', nombre: 'Ana' } }))
      renderMuro()
      const form = await composer()
      await user.click(screen.getByRole('button', { name: 'Mi equipo' }))
      await screen.findByRole('article')

      await user.type(within(form).getByLabelText('Escribe una publicación'), 'Hola comuna')
      await user.click(within(form).getByRole('button', { name: 'Publicar' }))

      expect(await screen.findByText('Publicación publicada. Elige "Todo" para verla en el muro.')).toBeInTheDocument()
      expect(screen.getAllByRole('article')).toHaveLength(1)
      expect(screen.queryByRole('article', { name: 'Publicación de Ana' })).not.toBeInTheDocument()
    })

    it('fecha inválida: sin tiempo relativo; partido sin proponente muestra "?" y "Por definir"', async () => {
      vi.mocked(listPosts).mockResolvedValue(
        page([
          makePost({
            createdAt: 'no-es-fecha',
            match: { ...makePostMatch('propuesto'), teams: { proponente: null, rival: { id: 't', name: 'Leones' } } },
          }),
        ]),
      )
      renderMuro()

      const article = await screen.findByRole('article')
      expect(article.querySelector('time')).toBeNull()
      expect(within(article).getByText('?')).toBeInTheDocument()
      expect(within(article).getByText('Por definir')).toBeInTheDocument()
    })

    it('clic dentro del menú abierto no lo cierra', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ canDelete: true })]))
      renderMuro()

      const article = await screen.findByRole('article')
      await user.click(within(article).getByRole('button', { name: 'Más opciones' }))
      const menu = article.querySelector('.pzm-menu__list') as HTMLElement
      await user.pointer({ keys: '[MouseLeft]', target: menu })
      expect(within(article).getByRole('button', { name: 'Borrar publicación' })).toBeInTheDocument()
      // Otra tecla que no es Escape tampoco lo cierra.
      await user.keyboard('a')
      expect(within(article).getByRole('button', { name: 'Borrar publicación' })).toBeInTheDocument()
    })
  })

  describe('¡Vamos! y comentarios (SCRUM-173)', () => {
    function makeComment(overrides: Partial<CommentView> = {}): CommentView {
      return {
        id: 'k-1',
        body: overrides.id && overrides.id !== 'k-1' ? `Comentario ${overrides.id}` : 'Vamos con todo',
        createdAt: '2026-11-12T22:00:00.000Z',
        author: { id: 'usr-3', nombre: 'Carla' },
        canDelete: false,
        ...overrides,
      }
    }

    function commentsPage(items: CommentView[], nextCursor: string | null = null): CommentPage {
      return { items, nextCursor }
    }

    async function openComments(user: ReturnType<typeof userEvent.setup>, name: RegExp | string = /comentario|Comentar/) {
      const article = await screen.findByRole('article')
      const toggle = within(article).getByRole('button', { name })
      await user.click(toggle)
      return { article, toggle, panel: within(article).getByRole('region', { name: 'Comentarios' }) }
    }

    it('AC1/AC2: "¡Vamos!" optimista con PUT y lo quita con DELETE', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ cheersCount: 2 })]))
      const put = deferred<{ cheersCount: number; cheeredByMe: boolean }>()
      vi.mocked(cheerPost).mockReturnValue(put.promise)
      vi.mocked(uncheerPost).mockResolvedValue({ cheersCount: 4, cheeredByMe: false })
      renderMuro()

      const article = await screen.findByRole('article')
      await user.click(within(article).getByRole('button', { name: '¡Vamos! · 2' }))
      // Optimista: antes de que responda el backend.
      const pressed = within(article).getByRole('button', { name: '¡Vamos! · 3' })
      expect(pressed).toHaveAttribute('aria-pressed', 'true')
      expect(cheerPost).toHaveBeenCalledWith('at-1', 'p-1')
      // Un segundo toque en vuelo se ignora.
      await user.click(pressed)
      expect(uncheerPost).not.toHaveBeenCalled()
      await act(async () => put.resolve({ cheersCount: 5, cheeredByMe: true }))
      expect(within(article).getByRole('button', { name: '¡Vamos! · 5' })).toHaveAttribute('aria-pressed', 'true')

      await user.click(within(article).getByRole('button', { name: '¡Vamos! · 5' }))
      expect(uncheerPost).toHaveBeenCalledWith('at-1', 'p-1')
      expect(await within(article).findByRole('button', { name: '¡Vamos! · 4' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('AC1: si el backend falla vuelve al estado anterior y avisa; 401 cierra sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ cheersCount: 1, cheeredByMe: true })]))
      vi.mocked(uncheerPost)
        .mockRejectedValueOnce(new ApiError('Sin conexión', 0, [], 'network'))
        .mockRejectedValueOnce(new ApiError('Sesión expirada', 401))
      renderMuro()

      const article = await screen.findByRole('article')
      await user.click(within(article).getByRole('button', { name: '¡Vamos! · 1' }))
      expect(await within(article).findByRole('alert')).toHaveTextContent('No pudimos registrar tu ¡Vamos!. Intenta de nuevo.')
      const button = within(article).getByRole('button', { name: '¡Vamos! · 1' })
      expect(button).toHaveAttribute('aria-pressed', 'true')

      await user.click(button)
      await waitFor(() => expect(logout).toHaveBeenCalled())
      expect(within(article).getByRole('button', { name: '¡Vamos! · 1' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('AC3: "N comentarios" despliega (aria-expanded) y pagina con "Ver más"', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ commentsCount: 3 })]))
      vi.mocked(listComments)
        .mockResolvedValueOnce(commentsPage([makeComment(), makeComment({ id: 'k-2', author: { id: 'u', nombre: 'Diego' } })], 'kc-2'))
        .mockResolvedValueOnce(commentsPage([makeComment({ id: 'k-2', author: { id: 'u', nombre: 'Diego' } }), makeComment({ id: 'k-3', body: '<b>ojo</b>', author: { id: 'u2', nombre: 'Eva' } })]))
      renderMuro()

      const article = await screen.findByRole('article')
      const toggle = within(article).getByRole('button', { name: '3 comentarios' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await user.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      const panel = within(article).getByRole('region', { name: 'Comentarios' })
      expect(toggle).toHaveAttribute('aria-controls', panel.id)
      expect(await within(panel).findByText('Vamos con todo')).toBeInTheDocument()
      expect(listComments).toHaveBeenCalledWith('at-1', 'p-1', { limit: 20 }, expect.any(AbortSignal))

      await user.click(within(panel).getByRole('button', { name: 'Ver más' }))
      expect(listComments).toHaveBeenLastCalledWith('at-1', 'p-1', { limit: 20, cursor: 'kc-2' })
      expect(await within(panel).findByText('<b>ojo</b>')).toBeInTheDocument()
      expect(panel.querySelector('b')).toBeNull()
      expect(within(panel).getAllByRole('listitem')).toHaveLength(3)
      expect(within(panel).queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument()

      await user.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(within(article).queryByRole('region', { name: 'Comentarios' })).not.toBeInTheDocument()
    })

    it('comentarios: error al cargar con Reintentar y error en "Ver más"', async () => {
      const user = userEvent.setup()
      vi.mocked(listComments)
        .mockRejectedValueOnce(new ApiError('Caído', 500))
        .mockResolvedValueOnce(commentsPage([], 'kc-2'))
        .mockRejectedValueOnce(new ApiError('Sin conexión', 0, [], 'network'))
      renderMuro()

      const { panel } = await openComments(user, 'Comentar')
      expect(await within(panel).findByRole('alert')).toHaveTextContent('Caído')
      await user.click(within(panel).getByRole('button', { name: 'Reintentar' }))
      expect(await within(panel).findByText('Todavía no hay comentarios.')).toBeInTheDocument()
      await user.click(within(panel).getByRole('button', { name: 'Ver más' }))
      expect(await within(panel).findByRole('alert')).toHaveTextContent('Sin conexión')
    })

    it('AC4: enviar un comentario lo agrega al final, limpia y sube el contador', async () => {
      const user = userEvent.setup()
      vi.mocked(listComments).mockResolvedValue(commentsPage([makeComment()]))
      vi.mocked(createComment).mockResolvedValue(
        makeComment({ id: 'k-new', body: 'Ahí estaremos', author: { id: 'usr-1', nombre: 'Ana' }, canDelete: true, createdAt: new Date().toISOString() }),
      )
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ commentsCount: 1 })]))
      renderMuro()

      const { article, panel } = await openComments(user, '1 comentario')
      await within(panel).findByText('Vamos con todo')
      const input = within(panel).getByLabelText('Escribe un comentario…')
      const send = within(panel).getByRole('button', { name: 'Enviar' })
      expect(send).toBeDisabled()
      await user.type(input, '  Ahí estaremos ')
      await user.click(send)

      expect(createComment).toHaveBeenCalledWith('at-1', 'p-1', 'Ahí estaremos')
      const items = await within(panel).findAllByRole('listitem')
      expect(items).toHaveLength(2)
      expect(items[1]).toHaveTextContent('Ahí estaremos')
      expect(input).toHaveValue('')
      expect(within(article).getByRole('button', { name: '2 comentarios' })).toHaveAttribute('aria-expanded', 'true')
    })

    it('AC5: 422 OFFENSIVE_CONTENT en comentario → alerta inline y el texto se conserva', async () => {
      const user = userEvent.setup()
      vi.mocked(listComments).mockResolvedValue(commentsPage([]))
      vi.mocked(createComment).mockRejectedValue(
        new ApiError(OFFENSIVE, 422, [{ field: 'body', code: 'OFFENSIVE_CONTENT', message: OFFENSIVE }]),
      )
      renderMuro()

      const { panel } = await openComments(user, 'Comentar')
      await within(panel).findByText('Todavía no hay comentarios.')
      const input = within(panel).getByLabelText('Escribe un comentario…')
      await user.type(input, 'algo feo')
      await user.click(within(panel).getByRole('button', { name: 'Enviar' }))

      expect(await within(panel).findByRole('alert')).toHaveTextContent(OFFENSIVE)
      expect(input).toHaveValue('algo feo')
      expect(input).toHaveFocus()
      expect(input).toHaveAttribute('aria-invalid', 'true')
    })

    it('comentario: más de 300 deshabilita Enviar; otros errores muestran el mensaje; 401 cierra sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(listComments).mockResolvedValue(commentsPage([]))
      vi.mocked(createComment)
        .mockRejectedValueOnce(new ApiError('Demasiados comentarios. Espera un minuto.', 429))
        .mockRejectedValueOnce(new ApiError('Sesión expirada', 401))
      renderMuro()

      const { panel } = await openComments(user, 'Comentar')
      const input = within(panel).getByLabelText('Escribe un comentario…')
      await user.click(input)
      await user.paste('a'.repeat(301))
      expect(within(panel).getByText('301/300')).toBeInTheDocument()
      expect(within(panel).getByRole('button', { name: 'Enviar' })).toBeDisabled()
      await user.type(input, '{Backspace}')
      await user.click(within(panel).getByRole('button', { name: 'Enviar' }))
      expect(await within(panel).findByRole('alert')).toHaveTextContent('Demasiados comentarios. Espera un minuto.')
      await user.click(within(panel).getByRole('button', { name: 'Enviar' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('AC6: con canDelete aparece "Borrar" y lo quita tras confirmar; sin canDelete no', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ commentsCount: 2 })]))
      vi.mocked(listComments).mockResolvedValue(
        commentsPage([makeComment({ canDelete: true }), makeComment({ id: 'k-2', author: { id: 'u', nombre: 'Diego' } })]),
      )
      vi.mocked(deleteComment).mockResolvedValue(undefined)
      renderMuro()

      const { article, panel } = await openComments(user, '2 comentarios')
      await within(panel).findByText('Vamos con todo')
      expect(within(panel).queryByRole('button', { name: 'Borrar comentario de Diego' })).not.toBeInTheDocument()
      await user.click(within(panel).getByRole('button', { name: 'Borrar comentario de Carla' }))
      const dialog = screen.getByRole('dialog', { name: '¿Borrar este comentario?' })
      expect(deleteComment).not.toHaveBeenCalled()
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))

      expect(deleteComment).toHaveBeenCalledWith('at-1', 'p-1', 'k-1')
      await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(1))
      expect(within(article).getByRole('button', { name: '1 comentario' })).toBeInTheDocument()
      await waitFor(() => expect(within(panel).getByRole('heading', { name: 'Comentarios' })).toHaveFocus())
    })

    it('borrar comentario: error en el modal, 404 lo quita igual, "Volver" cancela y 401 cierra sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(listPosts).mockResolvedValue(page([makePost({ commentsCount: 2 })]))
      vi.mocked(listComments).mockResolvedValue(
        commentsPage([makeComment({ canDelete: true }), makeComment({ id: 'k-2', canDelete: true, author: { id: 'u', nombre: 'Diego' } })]),
      )
      vi.mocked(deleteComment)
        .mockRejectedValueOnce(new ApiError('Caído', 500))
        .mockRejectedValueOnce(new ApiError('No encontrado', 404))
        .mockRejectedValueOnce(new ApiError('Sesión expirada', 401))
      renderMuro()

      const { panel } = await openComments(user, '2 comentarios')
      await user.click(await within(panel).findByRole('button', { name: 'Borrar comentario de Carla' }))
      await user.click(screen.getByRole('button', { name: 'Volver' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(within(panel).getByRole('button', { name: 'Borrar comentario de Carla' }))
      let dialog = screen.getByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Caído')
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
      await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(1))

      await user.click(within(panel).getByRole('button', { name: 'Borrar comentario de Diego' }))
      dialog = screen.getByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'Borrar' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('401 al cargar comentarios cierra sesión', async () => {
      const user = userEvent.setup()
      vi.mocked(listComments).mockRejectedValue(new ApiError('Sesión expirada', 401))
      renderMuro()
      await openComments(user, 'Comentar')
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })
  })
})
