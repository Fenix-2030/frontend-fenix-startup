import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getHeadToHead, getMatch, listMatches } from '../services/matches'
import type { MatchClosure, MatchListParams, MatchSummary } from '../services/matches'
import { getUnreadCount } from '../services/notifications'
import { createPost, listPosts } from '../services/posts'
import type { PostResultMatch } from '../services/posts'
import { listTeams } from '../services/teams'
import { getMe } from '../services/users'
import { makeMatch, makeMatchDetail } from '../test/matches-fixtures'
import { makePost, makePostMatch } from '../test/posts-fixtures'
import { teamSummary } from '../test/teams-fixtures'
import { PENDING_WAIT_MS } from '../features/muro/usePendingResults'
import { Muro } from './Muro'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(),
  createPost: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn() }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn() }))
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

const pendingCard = () => document.querySelector('.pzm-pending')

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
  })

  describe('tarjeta "Falta el resultado"', () => {
    it('PENDING: sobre "Tu próximo partido", con el VS, la fecha y "Cargar resultado" al cierre', async () => {
      mockPending([finished('m-p', { status: 'PENDING' })])
      const { container } = renderMuro()
      const title = await screen.findByRole('heading', { level: 2, name: 'Falta el resultado' })
      const card = title.closest('section') as HTMLElement
      expect(listMatches).toHaveBeenCalledWith('at-1', { pendingResult: true, limit: 50 }, expect.anything())
      expect(within(card).getByText('Se jugó el sábado 14 de noviembre, 18:00')).toBeInTheDocument()
      expect(within(card).getByText('HA')).toBeInTheDocument()
      const cta = within(card).getByRole('link', { name: 'Cargar resultado: Halcones contra Leones' })
      expect(cta).toHaveTextContent('Cargar resultado')
      expect(cta).toHaveAttribute('href', '/partidos/m-p/resultado')
      // Va antes de "Tu próximo partido".
      const next = screen.getByRole('heading', { level: 2, name: 'Tu próximo partido' })
      expect(card.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(container.querySelector('.pzm-upnext')?.firstElementChild).toBe(card)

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

  describe('SCRUM-205 · la tarjeta no empuja contenido ya pintado (CLS)', () => {
    const below = (container: HTMLElement) =>
      ['.pzm-upnext', '.pzm-main', '.pzm-aside'].map((sel) => container.querySelector(sel) as HTMLElement)

    it('mientras no llega la respuesta, lo que va debajo espera oculto tras un esqueleto; después aparece junto con la tarjeta', async () => {
      let answer: (value: { matches: MatchSummary[]; total: number; limit: number; offset: number }) => void = () => {}
      vi.mocked(listMatches).mockImplementation((_token: string, params: MatchListParams) =>
        params.pendingResult
          ? new Promise((resolve) => {
              answer = resolve
            })
          : Promise.resolve({ matches: [], total: 0, limit: 50, offset: 0 }),
      )
      const { container } = renderMuro()

      expect(screen.getByTestId('muro-wait')).toHaveAttribute('aria-hidden', 'true')
      for (const node of below(container)) expect(node).not.toBeVisible()
      // Las otras cargas no esperan: el feed ya pidió sus publicaciones.
      await waitFor(() => expect(listPosts).toHaveBeenCalled())
      expect(pendingCard()).toBeNull()

      answer({ matches: [finished('m-p', { status: 'PENDING' })], total: 1, limit: 50, offset: 0 })

      await waitFor(() => expect(screen.queryByTestId('muro-wait')).not.toBeInTheDocument())
      for (const node of below(container)) expect(node).toBeVisible()
      expect(container.querySelector('.pzm-upnext')?.firstElementChild).toBe(pendingCard())
    })

    it('sin pendientes o si la petición falla, el contenido aparece sin tarjeta ni hueco', async () => {
      const view = renderMuro()
      await waitFor(() => expect(screen.queryByTestId('muro-wait')).not.toBeInTheDocument())
      for (const node of below(view.container)) expect(node).toBeVisible()
      expect(pendingCard()).toBeNull()
      view.unmount()

      mockPending(new Error('caído'))
      const failed = renderMuro()
      await waitFor(() => expect(screen.queryByTestId('muro-wait')).not.toBeInTheDocument())
      for (const node of below(failed.container)) expect(node).toBeVisible()
      expect(pendingCard()).toBeNull()
    })

    it(`si el backend no responde en ${PENDING_WAIT_MS} ms, el muro deja de esperar`, async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        vi.mocked(listMatches).mockImplementation((_token: string, params: MatchListParams) =>
          params.pendingResult
            ? new Promise(() => undefined)
            : Promise.resolve({ matches: [], total: 0, limit: 50, offset: 0 }),
        )
        const { container } = renderMuro()
        expect(screen.getByTestId('muro-wait')).toBeInTheDocument()

        act(() => {
          vi.advanceTimersByTime(PENDING_WAIT_MS - 1)
        })
        expect(screen.getByTestId('muro-wait')).toBeInTheDocument()
        act(() => {
          vi.advanceTimersByTime(1)
        })
        expect(screen.queryByTestId('muro-wait')).not.toBeInTheDocument()
        for (const node of below(container)) expect(node).toBeVisible()
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
