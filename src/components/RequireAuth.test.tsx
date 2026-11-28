import { render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { refresh } from '../services/auth'
import { listTeams } from '../services/teams'
import { makeAccessToken } from '../test/teams-fixtures'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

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

function renderTeams(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('RequireAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sin token: redirige a /login (AC-F9)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    renderTeams('/teams')

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Mis equipos' })).not.toBeInTheDocument()
  })

  it('con token (boot por refresh): renderiza la pantalla protegida', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(listTeams).mockResolvedValue([])
    renderTeams('/teams')

    expect(await screen.findByRole('heading', { name: 'Mis equipos' })).toBeInTheDocument()
  })

  it('mientras corre el refresh del boot: muestra estado de carga', () => {
    vi.mocked(refresh).mockReturnValue(new Promise(() => undefined))
    renderTeams('/teams')

    expect(screen.getByRole('status', { name: 'Cargando sesión' })).toBeInTheDocument()
  })

  // SCRUM-137 (QA 10507): la carga de sesión no puede pintar losa en las rutas Pizarra
  // (destello carbón → gris → carbón al recargar) ni carbón en las Multicancha.
  it.each([
    ['/venues', 'pizarra'],
    ['/venues/v-1', 'pizarra'],
    ['/partidos', 'pizarra'],
    ['/partidos/nuevo', 'pizarra'],
    ['/partidos/m-1', 'pizarra'],
    ['/profile', 'pizarra'],
    ['/teams', 'pizarra'],
    ['/teams/new', 'pizarra'],
    ['/teams/t-1', 'pizarra'],
    ['/venues/new', 'losa'],
    ['/venues/v-1/edit', 'losa'],
    ['/venues/v-1/precio', 'pizarra'],
  ])('carga de sesión en %s: fondo %s, igual al de la pantalla', (path, tone) => {
    vi.mocked(refresh).mockReturnValue(new Promise(() => undefined))
    renderTeams(path)

    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('data-tone', tone)
    expect(main).toHaveClass(tone === 'pizarra' ? 'bg-pizarra' : 'bg-losa')
    expect(main).not.toHaveClass(tone === 'pizarra' ? 'bg-losa' : 'bg-pizarra')

    // The accessible loading state stays stable while its visual placeholder changes.
    const status = screen.getByRole('status', { name: 'Cargando sesión' })
    expect(status).toHaveClass('app-loading')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status.querySelector('.app-skeleton')).toBeInTheDocument()
    if (tone === 'pizarra') {
      expect(status.closest('main')).toHaveClass('pz-app')
    } else {
      expect(status.closest('main')).not.toHaveClass('pz-app')
    }
  })
})
