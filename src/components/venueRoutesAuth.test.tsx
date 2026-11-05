import { render, screen } from '@testing-library/react'
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ROUTES } from '../constants/routes'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { routes } from '../router'
import { RequireAuth } from './RequireAuth'

const authValue = (overrides: Partial<AuthContextValue>): AuthContextValue => ({
  user: null,
  accessToken: null,
  status: 'ready',
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
  ...overrides,
})

function renderProtected(overrides: Partial<AuthContextValue>, path = ROUTES.venues) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <AuthContext.Provider value={authValue(overrides)}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
}

describe('RequireAuth en rutas de canchas', () => {
  it('muestra el estado de carga mientras restaura la sesión', () => {
    renderProtected({ status: 'loading' })
    expect(screen.getByRole('status', { name: 'Cargando sesión' })).toBeInTheDocument()
  })

  it('redirige al login cuando no hay accessToken', async () => {
    renderProtected({ accessToken: null })
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('renderiza los children cuando hay accessToken', async () => {
    renderProtected({ accessToken: 'at-1' })
    // SCRUM-76: el listado es el selector "Encuentra cancha".
    expect(await screen.findByRole('heading', { level: 1, name: 'Elige tu cancha' })).toBeInTheDocument()
  })

  it('renderiza directamente los children autenticados (uso unitario)', () => {
    render(
      <AuthContext.Provider value={authValue({ accessToken: 'at-1' })}>
        <MemoryRouter>
          <RequireAuth>
            <p>Contenido protegido</p>
          </RequireAuth>
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByText('Contenido protegido')).toBeInTheDocument()
  })
})
