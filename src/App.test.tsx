import { render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { AuthProvider } from './context/AuthProvider'
import { routes } from './router'

vi.mock('./services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn().mockResolvedValue({ accessToken: 'access-de-prueba' }),
  logout: vi.fn(),
}))

function renderRoutes(path: string) {
  // Router de memoria por test: sin estado de navegación compartido.
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('App', () => {
  it('renderiza la Home a través del router con la sesión restaurada por refresh', async () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
    expect(await screen.findByText('Hola, usuario')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mis equipos' })).toBeInTheDocument()
  })
})

describe('router (createMemoryRouter por test)', () => {
  it('renderiza la Home en la ruta raíz', async () => {
    renderRoutes('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
    expect(await screen.findByText('Hola, usuario')).toBeInTheDocument()
  })

  it('redirige rutas desconocidas a la Home', async () => {
    renderRoutes('/ruta-inexistente')
    expect(await screen.findByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
  })

  it('renderiza la página de login en /login', async () => {
    renderRoutes('/login')
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('renderiza la página de registro en /registro', async () => {
    renderRoutes('/registro')
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
  })
})
