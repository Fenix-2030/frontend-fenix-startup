import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { ApiError } from '../services/api'
import { getHeadToHead } from '../services/matches'
import { getPost, listComments } from '../services/posts'
import { makePost } from '../test/posts-fixtures'
import { PostDetail } from './PostDetail'

vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  getPost: vi.fn(),
  listComments: vi.fn(),
}))
vi.mock('../services/matches', () => ({ getHeadToHead: vi.fn() }))

const logout = vi.fn<() => Promise<void>>()

function renderScreen() {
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
        <MemoryRouter initialEntries={['/muro/p/p-r']}>
          <Routes>
            <Route path="/muro/p/:postId" element={<PostDetail />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

const post = makePost({
  id: 'p-r',
  body: '',
  commentsCount: 0,
  match: {
    id: 'm-r',
    home: { teamId: 'team-1', name: 'Halcones' },
    away: { teamId: 'team-2', name: 'Leones' },
    result: { home: 3, away: 2 },
    playedAt: '2026-11-14T21:00:00.000Z',
    venueName: 'Cancha Ñuñoa',
  },
})

describe('/muro/p/:postId con resultado (SCRUM-199)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    logout.mockResolvedValue(undefined)
    vi.mocked(getPost).mockResolvedValue(post)
    vi.mocked(listComments).mockResolvedValue({ items: [], nextCursor: null })
  })

  it('muestra el resultado con el cara a cara; sin texto no hay párrafo vacío; "¡Vamos!" sigue', async () => {
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 3, teamBWins: 1, draws: 0, played: 4 })
    renderScreen()
    const article = await screen.findByRole('article')
    await waitFor(() => expect(getHeadToHead).toHaveBeenCalledWith('at-1', 'team-1', 'team-2', expect.anything()))
    expect(await within(article).findByText('Cancha Ñuñoa · cara a cara 3 a 1')).toBeInTheDocument()
    expect(article.querySelector('.pzm-post__body')).toBeNull()
    expect(within(article).getByRole('button', { name: /¡Vamos!/ })).toBeInTheDocument()
  })

  it.each([
    ['403', new ApiError('Forbidden', 403)],
    ['404', new ApiError('No encontrado', 404)],
  ])('cara a cara con %s: se omite sin romper la tarjeta', async (_label, error) => {
    vi.mocked(getHeadToHead).mockRejectedValue(error)
    renderScreen()
    const article = await screen.findByRole('article')
    await waitFor(() => expect(getHeadToHead).toHaveBeenCalled())
    expect(within(article).getByText('Cancha Ñuñoa')).toBeInTheDocument()
    expect(within(article).queryByText(/cara a cara/)).not.toBeInTheDocument()
    expect(logout).not.toHaveBeenCalled()
  })

  it('cara a cara sin partidos jugados: solo la cancha', async () => {
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })
    renderScreen()
    const article = await screen.findByRole('article')
    await waitFor(() => expect(getHeadToHead).toHaveBeenCalled())
    expect(within(article).getByText('Cancha Ñuñoa')).toBeInTheDocument()
  })

  it('cara a cara con 401: cierra la sesión', async () => {
    vi.mocked(getHeadToHead).mockRejectedValue(new ApiError('No autorizado', 401))
    renderScreen()
    await waitFor(() => expect(logout).toHaveBeenCalled())
  })
})
