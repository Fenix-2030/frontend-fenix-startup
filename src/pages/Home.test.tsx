import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { useAuth } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { routes } from '../router'
import { login, logout, refresh } from '../services/auth'
import { listMatches } from '../services/matches'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/matches', () => ({
  listMatches: vi.fn(),
}))

// SCRUM-172: con sesión, `/` redirige al muro; sus servicios quedan sin backend.
vi.mock('../services/posts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/posts')>()),
  listPosts: vi.fn(() => new Promise(() => undefined)),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn(() => Promise.reject(new Error('sin backend'))) }))
vi.mock('../services/teams', () => ({ listTeams: vi.fn(() => Promise.reject(new Error('sin backend'))) }))

const anaUser = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

let captured: AuthContextValue | null = null

function Capture() {
  const value = useAuth()
  useEffect(() => {
    captured = value
  })
  return null
}

let router: ReturnType<typeof createMemoryRouter>

function renderHome() {
  router = createMemoryRouter(routes, { initialEntries: ['/'] })
  return render(
    <AuthProvider>
      <Capture />
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('Home', () => {
  beforeEach(() => {
    captured = null
    vi.clearAllMocks()
    vi.mocked(listMatches).mockRejectedValue(new Error('sin backend'))
  })

  it('sin sesión: muestra la landing con links a /login y /registro, sin Cerrar sesión (FE-05, SCRUM-53)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    renderHome()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    // La landing es un chunk lazy: en un runner con caché fría su import tarda más que el
    // timeout por defecto de findBy (1 s). Se le da margen (y al test, 15 s)
    // para no depender de la máquina.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Arma tu equipo. Consigue partido.' }, { timeout: 8_000 }),
    ).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: 'Inicia sesión' })) {
      expect(link).toHaveAttribute('href', '/login')
    }
    for (const link of screen.getAllByRole('link', { name: 'Crear cuenta' })) {
      expect(link).toHaveAttribute('href', '/registro')
    }
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Mis equipos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Canchas' })).not.toBeInTheDocument()
  }, 15_000)

  it('mientras status es loading no muestra accesos ni login', () => {
    vi.mocked(refresh).mockReturnValue(new Promise(() => {}))
    renderHome()

    expect(captured?.status).toBe('loading')
    expect(screen.queryByRole('link', { name: 'Mis equipos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Canchas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Inicia sesión' })).not.toBeInTheDocument()
  })

  it('con sesión: / redirige a /muro con replace (SCRUM-172)', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-1' })
    renderHome()

    await waitFor(() => expect(router.state.location.pathname).toBe('/muro'))
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('con sesión: Mis equipos y Canchas apuntan a /teams y /venues y se puede navegar', async () => {
    const user = userEvent.setup()
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-1' })
    renderHome()

    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' })
    const teams = within(nav).getByRole('link', { name: 'Mis equipos' })
    expect(teams).toHaveAttribute('href', '/teams')
    expect(within(nav).getByRole('link', { name: 'Canchas' })).toHaveAttribute('href', '/venues')
    await user.click(teams)
    expect(await screen.findByRole('heading', { name: 'Mis equipos' })).toBeInTheDocument()
  })

  it('con sesión: saludo con el nombre y Cerrar sesión limpia el estado (FE-01/FE-06)', async () => {
    const user = userEvent.setup()
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    vi.mocked(logout).mockResolvedValue(undefined)
    renderHome()
    await waitFor(() => expect(captured?.status).toBe('ready'))

    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })

    expect(await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(logout).toHaveBeenCalledTimes(1)
    // SCRUM-172: el muro es ruta privada; al cerrar sesión RequireAuth lleva al login.
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })

  it('con sesión: "Partidos" muestra el badge de recibidos pendientes (SCRUM-32)', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-1' })
    vi.mocked(listMatches).mockResolvedValue({ matches: [], total: 3, limit: 1, offset: 0 })
    renderHome()

    const link = await screen.findByRole('link', { name: /^Partidos.*3 pendientes de respuesta$/ })
    expect(link).toHaveAttribute('href', '/partidos?tab=recibidos')
    expect(listMatches).toHaveBeenCalledWith(
      'at-1',
      { scope: 'received', status: 'propuesto', limit: 1 },
      expect.anything(),
    )
  })

  describe('Pizarra (SCRUM-131)', () => {
    async function loginAsAna() {
      vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
      vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
      const view = renderHome()
      await waitFor(() => expect(captured?.status).toBe('ready'))
      await act(async () => {
        await captured?.login('ana@example.com', 'password123')
      })
      return view
    }

    it('la raíz usa el scope .pz-app.pzc y el único h1 es el saludo', async () => {
      await loginAsAna()

      const main = screen.getByRole('main')
      expect(main).toHaveClass('pz-app', 'pzc')
      const headings = screen.getAllByRole('heading', { level: 1 })
      expect(headings).toHaveLength(1)
      expect(headings[0]).toHaveTextContent('Hola, Ana')
      // Sin clases del sistema anterior (SCRUM-49).
      expect(main.innerHTML).not.toMatch(/bg-losa|bg-asfalto|rounded-cancha|shadow-pintada|text-asfalto|text-cancha|bg-linea|titulo/)
    })

    it('enlace a Mi perfil con la inicial del nombre', async () => {
      await loginAsAna()

      const profile = screen.getByRole('link', { name: 'Mi perfil' })
      expect(profile).toHaveAttribute('href', '/profile')
      expect(profile).toHaveTextContent('A')
    })

    it('sin pendientes: no hay aviso y los tres accesos siguen visibles', async () => {
      vi.mocked(listMatches).mockResolvedValue({ matches: [], total: 0, limit: 1, offset: 0 })
      await loginAsAna()
      await waitFor(() => expect(listMatches).toHaveBeenCalled())

      expect(screen.queryByText(/esperan? tu respuesta/)).not.toBeInTheDocument()
      const nav = screen.getByRole('navigation', { name: 'Accesos rápidos' })
      expect(nav.querySelectorAll('a')).toHaveLength(3)
      for (const link of screen.getAllByRole('link', { name: 'Partidos' })) {
        expect(link).toHaveAttribute('href', '/partidos')
      }
    })

    it('el dock "Lanzar desafío" lleva a /partidos/nuevo (decisión 10473)', async () => {
      const user = userEvent.setup()
      await loginAsAna()

      const cta = screen.getByRole('link', { name: 'Lanzar desafío' })
      expect(cta).toHaveAttribute('href', '/partidos/nuevo')
      expect(cta).toHaveClass('pzd-launch')
      await user.click(cta)
      expect(screen.queryByRole('heading', { level: 1, name: /^Hola, Ana\./ })).not.toBeInTheDocument()
    })

    it('mientras restaura la sesión: fondo carbón con role=status y sin accesos', () => {
      vi.mocked(refresh).mockReturnValue(new Promise(() => {}))
      renderHome()

      const main = screen.getByRole('main')
      expect(main).toHaveClass('pz-app', 'pzc')
      expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
      expect(screen.queryByRole('navigation', { name: 'Accesos rápidos' })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Lanzar desafío' })).not.toBeInTheDocument()
    })
  })

  it('con sesión: si el conteo falla o es 0, "Partidos" va sin badge', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-1' })
    renderHome()

    const nav = await screen.findByRole('navigation', { name: 'Navegación principal' })
    const link = within(nav).getByRole('link', { name: 'Partidos' })
    expect(link).toHaveAttribute('href', '/partidos')
    await waitFor(() => expect(listMatches).toHaveBeenCalled())
    expect(within(nav).getByRole('link', { name: 'Partidos' })).toBeInTheDocument()
  })
})
