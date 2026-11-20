import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { getHeadToHead, getMatch, listMatches } from '../services/matches'
import type { MatchClosure, MatchListParams, MatchSummary } from '../services/matches'
import { getUnreadCount } from '../services/notifications'
import { createPost, listPosts } from '../services/posts'
import type { PostResultMatch } from '../services/posts'
import { listTeams } from '../services/teams'
import { getMe } from '../services/users'
import { NO_ANSWERS } from '../test/availability-fixtures'
import { makeMatch, makeMatchDetail } from '../test/matches-fixtures'
import { makePost, makePostMatch } from '../test/posts-fixtures'
import { teamSummary } from '../test/teams-fixtures'
import { Muro } from './Muro'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(),
  createPost: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn() }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn() }))
// SCRUM-234: el panel del capitán se prueba en Muro.panel.test.tsx; aquí nadie marcó sus días.
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn() }))
vi.mock('../services/matches', () => ({ listMatches: vi.fn(), getMatch: vi.fn(), getHeadToHead: vi.fn() }))
vi.mock('../services/notifications', () => ({
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}))

const closure = (over: Partial<MatchClosure> = {}): MatchClosure => ({
  status: 'PENDING',
  myReport: null,
  rivalReport: null,
  result: null,
  ...over,
})

/** Partido terminado (sábado 14 de noviembre, 18:00 en Chile) con su cierre. */
function finished(id: string, over: Partial<MatchClosure> | null, startAt = '2026-11-14T21:00:00.000Z'): MatchSummary {
  return makeMatch({
    id,
    status: 'confirmado',
    startAt,
    endAt: '2026-11-14T22:30:00.000Z',
    viewer: { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: false },
    ...(over === null ? {} : { closure: closure(over) }),
  })
}

const RESULT: PostResultMatch = {
  id: 'm-r',
  home: { teamId: 'team-1', name: 'Halcones del Barrio' },
  away: { teamId: 'team-2', name: 'Deportivo Ñuñoa' },
  result: { home: 3, away: 2 },
  playedAt: '2026-11-14T21:00:00.000Z',
  venueName: 'Sintética Pedro de Valdivia',
}

function mockPending(pending: MatchSummary[] | Error) {
  vi.mocked(listMatches).mockImplementation(async (_token: string, params: MatchListParams) => {
    if (params.pendingResult) {
      if (pending instanceof Error) throw pending
      return { matches: pending, total: pending.length, limit: 50, offset: 0 }
    }
    return { matches: [], total: 0, limit: 50, offset: 0 }
  })
}

let auth: AuthContextValue

function renderMuro(path = '/muro') {
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken: 'at-1',
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    updateUser: vi.fn(),
  }
  auth = value
  return render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/muro" element={<Muro />} />
            <Route path="/partidos/:matchId/resultado" element={<p>Pantalla Cierre</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

/** La franja "Falta el resultado" a la vista (SCRUM-205: siempre montada, `hidden` si no está). */
const pendingCard = () => document.querySelector('.pzm-strip:not([hidden])')

describe('Muro · resultado (SCRUM-199)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getMe).mockResolvedValue({
      id: 'usr-1',
      email: 'ana@example.com',
      nombre: 'Ana',
      createdAt: '2026-10-20T00:00:00.000Z',
      comunas: [{ id: 'c-1', nombre: 'Ñuñoa' }],
    })
    vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, id: 'team-1', name: 'Halcones' }])
    vi.mocked(listPosts).mockResolvedValue({ items: [], nextCursor: null })
    vi.mocked(getUnreadCount).mockRejectedValue(new ApiError('No encontrado', 404))
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 3, teamBWins: 1, draws: 0, played: 4 })
    mockPending([])
    vi.mocked(getTeamAvailability).mockResolvedValue(NO_ANSWERS)
  })

  describe('tarjeta "Falta el resultado"', () => {
    it('PENDING: franja fija sobre el dock con equipos, fecha y "Cargar resultado" al cierre (SCRUM-205)', async () => {
      mockPending([finished('m-p', { status: 'PENDING' })])
      const { container } = renderMuro()
      const title = await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })
      const card = title.closest('section') as HTMLElement
      expect(listMatches).toHaveBeenCalledWith('at-1', { pendingResult: true, limit: 50 }, expect.anything())
      expect(within(card).getByText('Se jugó el sábado 14 de noviembre, 18:00')).toBeInTheDocument()
      expect(within(card).getByText(/Halcones/)).toBeInTheDocument()
      const cta = within(card).getByRole('link', { name: 'Cargar resultado: Halcones contra Leones' })
      expect(cta).toHaveTextContent('Cargar resultado')
      expect(cta).toHaveAttribute('href', '/partidos/m-p/resultado')
      // Fuera de la rejilla: franja fija justo antes del dock "Lanzar desafío".
      expect(card).toHaveClass('pzm-strip')
      expect(container.querySelector('.pzm-grid')?.contains(card)).toBe(false)
      expect(card.nextElementSibling).toHaveClass('pzc-dock')
      // La columna sigue terminando en "Tu próximo partido" (arriba va el panel del capitán, SCRUM-234).
      expect(container.querySelector('.pzm-upnext')?.lastElementChild).toHaveClass('pzm-next')

      await userEvent.setup().click(cta)
      expect(await screen.findByText('Pantalla Cierre')).toBeInTheDocument()
    })

    it('WAITING_ME: "El rival ya cargó: confirma" y "Revisar"', async () => {
      mockPending([finished('m-w', { status: 'WAITING_ME', rivalReport: { home: 2, away: 1, notPlayed: false } })])
      renderMuro()
      const title = await screen.findByRole('heading', { level: 2, name: 'El rival ya cargó: confirma' })
      const card = title.closest('section') as HTMLElement
      expect(within(card).getByRole('link', { name: 'Revisar: Halcones contra Leones' })).toHaveAttribute(
        'href',
        '/partidos/m-w/resultado',
      )
      expect(card).toHaveAttribute('data-status', 'WAITING_ME')
    })

    it('DISPUTED: "Los marcadores no coinciden" y "Revisar"', async () => {
      mockPending([
        finished('m-d', {
          status: 'DISPUTED',
          myReport: { home: 3, away: 2, notPlayed: false },
          rivalReport: { home: 2, away: 2, notPlayed: false },
        }),
      ])
      renderMuro()
      const title = await screen.findByRole('heading', { level: 2, name: 'Los marcadores no coinciden' })
      expect(within(title.closest('section') as HTMLElement).getByRole('link', { name: /^Revisar/ })).toBeInTheDocument()
    })

    it('WAITING_RIVAL (ya reporté), PLAYED o NOT_PLAYED: sin tarjeta', async () => {
      mockPending([
        finished('m-1', { status: 'WAITING_RIVAL', myReport: { home: 1, away: 0, notPlayed: false } }),
        finished('m-2', { status: 'PLAYED', result: { home: 1, away: 0 } }),
        finished('m-3', { status: 'NOT_PLAYED' }),
      ])
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await waitFor(() => expect(listMatches).toHaveBeenCalledWith('at-1', expect.objectContaining({ pendingResult: true }), expect.anything()))
      expect(pendingCard()).toBeNull()
    })

    it('varios: muestra el más antiguo y "y N más"', async () => {
      mockPending([
        finished('m-new', { status: 'PENDING' }, '2026-11-15T21:00:00.000Z'),
        finished('m-old', { status: 'DISPUTED', myReport: { notPlayed: true }, rivalReport: { home: 1, away: 1, notPlayed: false } }, '2026-11-10T21:00:00.000Z'),
        finished('m-waiting', { status: 'WAITING_RIVAL', myReport: { home: 1, away: 0, notPlayed: false } }, '2026-11-01T21:00:00.000Z'),
        finished('m-mid', { status: 'WAITING_ME', rivalReport: { home: 0, away: 0, notPlayed: false } }, '2026-11-12T21:00:00.000Z'),
      ])
      renderMuro()
      const title = await screen.findByRole('heading', { level: 2, name: /^Los marcadores no coinciden\s*·\s*y 2 más$/ })
      expect(within(title.closest('section') as HTMLElement).getByRole('link', { name: /^Revisar/ })).toHaveAttribute(
        'href',
        '/partidos/m-old/resultado',
      )
    })

    it('degrada: sin `closure` en los ítems (backend previo) no hay tarjeta', async () => {
      mockPending([finished('m-legacy', null), { ...finished('m-null', null), closure: null }])
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await waitFor(() => expect(listMatches).toHaveBeenCalledWith('at-1', expect.objectContaining({ pendingResult: true }), expect.anything()))
      expect(pendingCard()).toBeNull()
      expect(screen.queryByText('Falta el resultado')).not.toBeInTheDocument()
    })

    it('degrada: si la consulta falla, el muro sigue sin la tarjeta', async () => {
      mockPending(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      renderMuro()
      expect(await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })).toBeInTheDocument()
      expect(pendingCard()).toBeNull()
    })
  })

  describe('publicación con resultado en el feed', () => {
    it('tarjeta con sello "Confirmado", escudos, marcador con nombres y cancha; "¡Vamos!" y comentarios siguen', async () => {
      vi.mocked(listPosts).mockResolvedValue({
        items: [makePost({ id: 'p-r', body: 'Partidazo.', match: RESULT, cheersCount: 12, commentsCount: 3 })],
        nextCursor: null,
      })
      renderMuro()
      const post = await screen.findByRole('article', { name: 'Publicación de Bruno Díaz' })
      expect(within(post).getByText('Partidazo.')).toBeInTheDocument()
      expect(
        within(post).getByText('Resultado confirmado: Halcones del Barrio 3, Deportivo Ñuñoa 2. Sintética Pedro de Valdivia.'),
      ).toBeInTheDocument()
      expect(within(post).getByText('Confirmado')).toBeInTheDocument()
      expect(within(post).getByText('Resultado · sáb 14 nov')).toBeInTheDocument()
      expect(within(post).getByText('HD')).toBeInTheDocument()
      expect(within(post).getByText('DÑ')).toBeInTheDocument()
      expect(within(post).getByRole('button', { name: /¡Vamos!/ })).toBeInTheDocument()
      expect(within(post).getByRole('button', { name: /3 comentarios/ })).toBeInTheDocument()
      // En el feed no se pide el cara a cara (una consulta por publicación).
      expect(getHeadToHead).not.toHaveBeenCalled()
    })

    it('el versus de un partido por jugar (SCRUM-169) sigue igual; un `match` incompleto no se pinta', async () => {
      vi.mocked(listPosts).mockResolvedValue({
        items: [
          // Forma real del backend: campos del versus más los nuevos con `result: null`.
          makePost({
            id: 'p-v',
            match: {
              ...makePostMatch('confirmado'),
              home: { teamId: 't-1', name: 'Halcones' },
              away: { teamId: 't-2', name: 'Leones Azules' },
              result: null,
              playedAt: '2030-10-26T21:00:00.000Z',
              venueName: 'Cancha Ñuñoa',
            },
          }),
          makePost({ id: 'p-x', body: 'Raro', match: { id: 'm-x' } as never }),
        ],
        nextCursor: null,
      })
      renderMuro()
      const posts = await screen.findAllByRole('article')
      expect(within(posts[0]).getByText('CONFIRMADO ✓')).toBeInTheDocument()
      expect(posts[0].querySelector('.pzm-result')).toBeNull()
      expect(posts[1].querySelector('.pzm-versus, .pzm-result')).toBeNull()
    })
  })

  describe('publicar el resultado desde el cartel (?resultado=)', () => {
    const played = () =>
      makeMatchDetail({
        id: 'm-1',
        status: 'confirmado',
        startAt: '2026-11-14T21:00:00.000Z',
        endAt: '2026-11-14T22:30:00.000Z',
        viewer: { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: false },
        closure: closure({ status: 'PLAYED', result: { home: 3, away: 2 } }),
      })
    const created = () =>
      makePost({
        id: 'p-new',
        body: '',
        author: { id: 'usr-1', nombre: 'Ana' },
        audience: { type: 'team', team: { id: 'team-1', name: 'Halcones' } },
        match: {
          id: 'm-1',
          home: { teamId: 'team-1', name: 'Halcones' },
          away: { teamId: 'team-2', name: 'Leones' },
          result: { home: 3, away: 2 },
          playedAt: '2026-11-14T21:00:00.000Z',
          venueName: 'Cancha Ñuñoa',
        },
      })

    it('vista previa con cara a cara, texto opcional, destino del equipo; al publicar queda arriba del muro', async () => {
      vi.mocked(getMatch).mockResolvedValue(played())
      vi.mocked(listPosts).mockResolvedValue({ items: [makePost({ id: 'p-old' })], nextCursor: null })
      vi.mocked(createPost).mockResolvedValue(created())
      const user = userEvent.setup()
      renderMuro('/muro?resultado=m-1')

      const preview = await screen.findByRole('region', { name: 'Resultado adjunto' })
      expect(getMatch).toHaveBeenCalledWith('at-1', 'm-1', expect.anything())
      expect(within(preview).getByText(/Resultado confirmado: Halcones 3, Leones 2\./)).toBeInTheDocument()
      await waitFor(() =>
        expect(within(preview).getByText('Cancha Ñuñoa · cara a cara 3 a 1')).toBeInTheDocument(),
      )
      expect(getHeadToHead).toHaveBeenCalledWith('at-1', 'team-1', 'team-2', expect.anything())
      // El "Adjuntar partido" normal no aparece con el resultado adjunto.
      expect(screen.queryByLabelText('Adjuntar partido')).not.toBeInTheDocument()
      const textarea = screen.getByLabelText('Escribe una publicación')
      await waitFor(() => expect(textarea).toHaveFocus())
      expect(textarea).toHaveAttribute('placeholder', 'Cuéntale algo al muro (opcional)')
      await waitFor(() => expect(screen.getByLabelText('Para')).toHaveValue('team:team-1'))

      const publish = screen.getByRole('button', { name: 'Publicar' })
      expect(publish).toBeEnabled()
      await user.click(publish)
      expect(createPost).toHaveBeenCalledWith('at-1', { audience: { type: 'team', id: 'team-1' }, matchId: 'm-1' })

      const posts = await screen.findAllByRole('article')
      expect(posts[0]).toHaveAccessibleName('Publicación de Ana')
      expect(within(posts[0]).getByText('Confirmado')).toBeInTheDocument()
      // El composer vuelve a su forma normal.
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Resultado adjunto' })).not.toBeInTheDocument())
      expect(screen.getByText('Publicación publicada.')).toBeInTheDocument()
    })

    it('con texto, lo manda junto al partido', async () => {
      vi.mocked(getMatch).mockResolvedValue(played())
      vi.mocked(createPost).mockResolvedValue(created())
      const user = userEvent.setup()
      renderMuro('/muro?resultado=m-1')
      await screen.findByRole('region', { name: 'Resultado adjunto' })
      await user.type(screen.getByLabelText('Escribe una publicación'), '  Partidazo  ')
      await user.click(screen.getByRole('button', { name: 'Publicar' }))
      expect(createPost).toHaveBeenCalledWith('at-1', {
        body: 'Partidazo',
        audience: { type: 'team', id: 'team-1' },
        matchId: 'm-1',
      })
    })

    it.each([
      [
        '422 MATCH_NOT_PLAYED',
        new ApiError('No jugado', 422, [{ field: 'matchId', message: 'x', code: 'MATCH_NOT_PLAYED' }], 'http', 'MATCH_NOT_PLAYED'),
        'Este partido todavía no tiene un resultado confirmado por los dos capitanes, así que aún no se puede publicar.',
      ],
      [
        '403 NOT_MATCH_CAPTAIN',
        new ApiError('Forbidden', 403, [{ field: 'matchId', message: 'x', code: 'NOT_MATCH_CAPTAIN' }], 'http', 'NOT_MATCH_CAPTAIN'),
        'Solo los capitanes de los equipos que jugaron pueden publicar este resultado.',
      ],
      [
        '403 NOT_IN_AUDIENCE (mensaje del servidor)',
        new ApiError('No perteneces a ese destino', 403, [{ field: 'audience', message: 'x', code: 'NOT_IN_AUDIENCE' }], 'http', 'NOT_IN_AUDIENCE'),
        'No perteneces a ese destino',
      ],
      ['404', new ApiError('No encontrado', 404), 'No encontramos ese partido. Puede que ya no esté disponible.'],
      ['red', new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'), NETWORK_ERROR_MESSAGE],
    ])('error al publicar (%s): mensaje propio, el resultado sigue adjunto', async (_label, error, message) => {
      vi.mocked(getMatch).mockResolvedValue(played())
      vi.mocked(createPost).mockRejectedValue(error)
      const user = userEvent.setup()
      renderMuro('/muro?resultado=m-1')
      await screen.findByRole('region', { name: 'Resultado adjunto' })
      await user.click(screen.getByRole('button', { name: 'Publicar' }))
      expect(await screen.findByText(message)).toHaveAttribute('role', 'alert')
      expect(screen.getByRole('region', { name: 'Resultado adjunto' })).toBeInTheDocument()
    })

    it('"Quitar" saca el resultado y vuelve el composer normal (texto obligatorio)', async () => {
      vi.mocked(getMatch).mockResolvedValue(played())
      const user = userEvent.setup()
      renderMuro('/muro?resultado=m-1')
      const preview = await screen.findByRole('region', { name: 'Resultado adjunto' })
      await user.click(within(preview).getByRole('button', { name: 'Quitar' }))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Resultado adjunto' })).not.toBeInTheDocument())
      expect(screen.getByRole('button', { name: 'Publicar' })).toBeDisabled()
    })

    it('partido sin resultado confirmado: se avisa y se puede publicar sin él', async () => {
      vi.mocked(getMatch).mockResolvedValue({ ...played(), closure: closure({ status: 'WAITING_RIVAL', myReport: { home: 1, away: 0, notPlayed: false } }) })
      const user = userEvent.setup()
      renderMuro('/muro?resultado=m-1')
      const alert = await screen.findByText(
        'Este partido todavía no tiene un resultado confirmado por los dos capitanes, así que aún no se puede publicar.',
      )
      await user.click(screen.getByRole('button', { name: 'Publicar sin el resultado' }))
      await waitFor(() => expect(alert).not.toBeInTheDocument())
    })

    it('partido inexistente (404): mensaje propio', async () => {
      vi.mocked(getMatch).mockRejectedValue(new ApiError('No encontrado', 404))
      renderMuro('/muro?resultado=m-x')
      expect(await screen.findByText('No encontramos ese partido. Puede que ya no esté disponible.')).toBeInTheDocument()
    })
  })
  describe('SCRUM-205 · franja fija "Falta el resultado" (UX 10795, AC-2.1 a 2.7)', () => {
    type Page = { matches: MatchSummary[]; total: number; limit: number; offset: number }
    const pageOf = (matches: MatchSummary[]): Page => ({ matches, total: matches.length, limit: 50, offset: 0 })

    /** `pendingResult` responde cuando el test lo dice; el resto de /api/matches, al tiro. */
    function holdPending() {
      let answer: (page: Page) => void = () => undefined
      let fail: (error: unknown) => void = () => undefined
      vi.mocked(listMatches).mockImplementation((_token: string, params: MatchListParams) =>
        params.pendingResult
          ? new Promise<Page>((resolve, reject) => {
              answer = resolve
              fail = reject
            })
          : Promise.resolve(pageOf([])),
      )
      return {
        answer: (matches: MatchSummary[]) => act(async () => answer(pageOf(matches))),
        fail: (error: unknown) => act(async () => fail(error)),
      }
    }

    /**
     * `scrollIntoView` anota si el elemento estaba a la vista al pedirlo: en un navegador real, enfocar
     * o desplazar hasta algo dentro de un `[hidden]` no hace nada (defecto B1), aunque jsdom lo permita.
     */
    const scrollIntoView = vi.fn(function (this: HTMLElement) {
      return this.closest('[hidden]') === null
    })
    beforeEach(() => {
      window.sessionStorage.clear()
      scrollIntoView.mockClear()
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    })
    afterEach(() => {
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('2.1 · el muro se pinta completo sin esperar a pendingResult (sin esqueleto ni hidden)', async () => {
      holdPending()
      const { container } = renderMuro()
      // En el primer render, sin esperar ningún tope: nada oculto por la franja.
      expect(screen.getByRole('region', { name: 'Tu próximo partido' })).toBeVisible()
      expect(await screen.findByLabelText('Escribe una publicación', undefined, { timeout: 300 })).toBeVisible()
      expect(screen.getByRole('group', { name: 'Filtrar el muro' })).toBeVisible()
      expect(screen.getByRole('navigation', { name: 'Accesos rápidos' })).toBeVisible()
      expect(screen.getByRole('region', { name: 'Publicaciones' })).toBeVisible()
      expect(screen.queryByTestId('muro-wait')).not.toBeInTheDocument()
      expect(container.querySelectorAll('.pzm-grid [hidden]')).toHaveLength(0)
      expect(pendingCard()).toBeNull()
    })

    it('2.2 · al llegar tarde, la franja aparece fuera del flujo: la rejilla no cambia', async () => {
      const pending = holdPending()
      const { container } = renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      const grid = container.querySelector('.pzm-grid') as HTMLElement
      const before = Array.from(grid.querySelectorAll('*'))
      const upnextBefore = Array.from(grid.querySelector('.pzm-upnext')?.children ?? [])

      await pending.answer([finished('m-p', { status: 'PENDING' })])

      expect(await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })).toBeInTheDocument()
      // Ningún nodo nuevo ni quitado en la rejilla: lo ya pintado no se desplaza.
      expect(Array.from(grid.querySelectorAll('*'))).toEqual(before)
      expect(Array.from(grid.querySelector('.pzm-upnext')?.children ?? [])).toEqual(upnextBefore)
      expect(pendingCard()?.nextElementSibling).toHaveClass('pzc-dock')
    })

    describe('2.3 · /muro?resultado= con otro partido pendiente', () => {
      const playedDetail = () =>
        makeMatchDetail({
          id: 'm-1',
          status: 'confirmado',
          startAt: '2026-11-14T21:00:00.000Z',
          endAt: '2026-11-14T22:30:00.000Z',
          viewer: { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: false },
          closure: closure({ status: 'PLAYED', result: { home: 3, away: 2 } }),
        })

      it('getMatch ANTES que pendingResult: foco y scroll en el textarea (visible); la franja espera al blur', async () => {
        const pending = holdPending()
        vi.mocked(getMatch).mockResolvedValue(playedDetail())
        renderMuro('/muro?resultado=m-1')

        // `hidden: true` y tope corto: no se espera a que ningún contenido oculto se muestre.
        await screen.findByRole('region', { name: 'Resultado adjunto', hidden: true }, { timeout: 300 })
        const textarea = screen.getByLabelText('Escribe una publicación')
        await waitFor(() => expect(textarea).toHaveFocus(), { timeout: 300 })
        // Lo que distingue el defecto B1: al enfocar y desplazar, el textarea tenía que estar a la
        // vista (jsdom deja enfocar elementos ocultos; un navegador no).
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
        expect(scrollIntoView.mock.contexts.at(-1)).toBe(textarea)
        expect(scrollIntoView.mock.results.at(-1)?.value).toBe(true)
        expect(textarea).toBeVisible()

        await pending.answer([finished('m-p', { status: 'PENDING' })])
        // Con el foco en el texto, la franja no aparece (no tapa lo que se escribe).
        expect(screen.queryByRole('heading', { level: 2, name: 'Falta el resultado' })).not.toBeInTheDocument()
        expect(textarea).toHaveFocus()

        act(() => textarea.blur())
        expect(await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })).toBeInTheDocument()
      })

      it('getMatch DESPUÉS que pendingResult: foco y scroll en el textarea (visible); la franja se retira mientras se escribe', async () => {
        let answerMatch: (detail: ReturnType<typeof playedDetail>) => void = () => undefined
        vi.mocked(getMatch).mockImplementation(
          () =>
            new Promise((resolve) => {
              answerMatch = resolve
            }),
        )
        mockPending([finished('m-p', { status: 'PENDING' })])
        renderMuro('/muro?resultado=m-1')

        expect(await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })).toBeInTheDocument()
        const textarea = screen.getByLabelText('Escribe una publicación')
        expect(textarea).not.toHaveFocus()

        await act(async () => answerMatch(playedDetail()))
        await screen.findByRole('region', { name: 'Resultado adjunto', hidden: true }, { timeout: 300 })
        await waitFor(() => expect(textarea).toHaveFocus(), { timeout: 300 })
        expect(scrollIntoView.mock.contexts.at(-1)).toBe(textarea)
        expect(scrollIntoView.mock.results.at(-1)?.value).toBe(true)
        expect(textarea).toBeVisible()
        // Mientras se escribe no hay aviso de "Falta el resultado" en pantalla (ni tarjeta ni franja).
        expect(screen.queryByRole('heading', { level: 2, name: 'Falta el resultado' })).not.toBeInTheDocument()

        act(() => textarea.blur())
        expect(await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })).toBeInTheDocument()
      })
    })

    it('2.4 · no toma el foco, se anuncia una sola vez por role="status" y va entre el contenido y "Lanzar desafío"', async () => {
      const pending = holdPending()
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      const live = document.querySelector('.pzm-strip-live') as HTMLElement
      expect(live).toHaveAttribute('role', 'status')
      expect(live).toBeEmptyDOMElement()
      const changes = vi.fn()
      const observer = new MutationObserver(changes)
      observer.observe(live, { childList: true, characterData: true, subtree: true })

      const active = document.activeElement
      await pending.answer([finished('m-p', { status: 'PENDING' })])
      const card = (await screen.findByTestId('falta-resultado')).closest('section') as HTMLElement
      expect(document.activeElement).toBe(active)
      expect(live).toHaveTextContent('Falta el resultado: Halcones contra Leones.')

      // Escribir y salir del composer vuelve a mostrarla sin repetir el anuncio.
      const textarea = screen.getByLabelText('Escribe una publicación')
      act(() => textarea.focus())
      expect(pendingCard()).toBeNull()
      act(() => textarea.blur())
      await screen.findByTestId('falta-resultado')
      await act(async () => undefined)
      observer.disconnect()
      expect(changes).toHaveBeenCalledTimes(1)

      // Orden de tabulación: contenido → franja → "Lanzar desafío".
      const challenge = screen.getByRole('link', { name: 'Lanzar desafío' })
      const feed = screen.getByRole('region', { name: 'Publicaciones' })
      expect(feed.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(card.compareDocumentPosition(challenge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('2.4 · scroll-padding-bottom del documento = dock + franja; la franja se apoya en el dock y el final de la página suma su alto', async () => {
      const callbacks: ResizeObserverCallback[] = []
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: ResizeObserverCallback) {
            callbacks.push(callback)
          }
          observe() {}
          disconnect() {}
          unobserve() {}
        },
      )
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('pzm-strip')) return this.hidden ? 0 : 93
        if (this.classList.contains('pzc-dock')) return 77
        return 0
      })
      const pending = holdPending()
      const view = renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      const main = view.container.querySelector('main') as HTMLElement
      expect(document.documentElement.style.scrollPaddingBottom).toBe('85px')
      expect(main.style.getPropertyValue('--pzm-dock-h')).toBe('77px')
      expect(main.style.getPropertyValue('--pzm-strip-h')).toBe('0px')

      await pending.answer([finished('m-p', { status: 'PENDING' })])
      await screen.findByTestId('falta-resultado')
      act(() => callbacks.forEach((callback) => callback([], {} as ResizeObserver)))
      expect(document.documentElement.style.scrollPaddingBottom).toBe('178px')
      expect(main.style.getPropertyValue('--pzm-dock-h')).toBe('77px')
      expect(main.style.getPropertyValue('--pzm-strip-h')).toBe('93px')

      view.unmount()
      expect(document.documentElement.style.scrollPaddingBottom).toBe('')
    })

    it('2.5 · sin pendientes o con error: sin franja ni hueco; un 401 cierra la sesión', async () => {
      const first = renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await waitFor(() => expect(listMatches).toHaveBeenCalledWith('at-1', expect.objectContaining({ pendingResult: true }), expect.anything()))
      expect(pendingCard()).toBeNull()
      expect((first.container.querySelector('main') as HTMLElement).style.getPropertyValue('--pzm-strip-h')).toBe('0px')
      first.unmount()

      const failing = holdPending()
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await failing.fail(new ApiError('No autorizado', 401))
      expect(pendingCard()).toBeNull()
      await waitFor(() => expect(auth.logout).toHaveBeenCalled())
    })

    it('2.6 · "Ahora no" la oculta por la sesión para ese partido y lleva el foco a "Lanzar desafío"', async () => {
      const user = userEvent.setup()
      mockPending([finished('m-p', { status: 'PENDING' })])
      const view = renderMuro()
      const card = await screen.findByTestId('falta-resultado')

      await user.click(within(card).getByRole('button', { name: 'Ahora no' }))
      expect(pendingCard()).toBeNull()
      expect(screen.getByRole('link', { name: 'Lanzar desafío' })).toHaveFocus()
      expect(window.sessionStorage.getItem('fenix.muro.franja-oculta:usr-1:m-p')).toBe('1')
      view.unmount()

      // Misma sesión (otra visita al muro): no vuelve.
      const again = renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await waitFor(() =>
        expect(vi.mocked(listMatches).mock.calls.filter(([, params]) => params.pendingResult)).toHaveLength(2),
      )
      await act(async () => undefined)
      expect(pendingCard()).toBeNull()
      again.unmount()

      // Sesión nueva: vuelve.
      window.sessionStorage.clear()
      renderMuro()
      expect(await screen.findByTestId('falta-resultado')).toBeInTheDocument()
    })

    it('2.6 · con más de uno, ocultar el primero muestra el siguiente con "y N más" recalculado', async () => {
      const user = userEvent.setup()
      mockPending([
        finished('m-old', { status: 'PENDING' }, '2026-11-10T21:00:00.000Z'),
        finished('m-mid', { status: 'WAITING_ME', rivalReport: { home: 0, away: 0, notPlayed: false } }, '2026-11-12T21:00:00.000Z'),
        finished('m-new', { status: 'PENDING' }, '2026-11-15T21:00:00.000Z'),
      ])
      renderMuro()
      expect(await screen.findByRole('heading', { level: 2, name: /^Falta el resultado\s*·\s*y 2 más$/ })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ahora no' }))
      expect(await screen.findByRole('heading', { level: 2, name: /^El rival ya cargó: confirma\s*·\s*y 1 más$/ })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /^Revisar/ })).toHaveAttribute('href', '/partidos/m-mid/resultado')
    })

    it('2.6 · sin sessionStorage disponible, "Ahora no" igual la oculta (en memoria) sin romper', async () => {
      const user = userEvent.setup()
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
      mockPending([finished('m-p', { status: 'PENDING' })])
      renderMuro()
      const card = await screen.findByTestId('falta-resultado')
      await user.click(within(card).getByRole('button', { name: 'Ahora no' }))
      expect(pendingCard()).toBeNull()
    })

    it('2.6 · resuelto: si pendingResult ya no trae el partido, no hay franja', async () => {
      mockPending([finished('m-p', { status: 'WAITING_RIVAL', myReport: { home: 2, away: 1, notPlayed: false } })])
      renderMuro()
      await screen.findByRole('heading', { level: 2, name: 'Tu próximo partido' })
      await waitFor(() => expect(listMatches).toHaveBeenCalledWith('at-1', expect.objectContaining({ pendingResult: true }), expect.anything()))
      await act(async () => undefined)
      expect(pendingCard()).toBeNull()
    })
  })
})
