import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { useAuth } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { routes } from '../router'
import { login, logout, refresh } from '../services/auth'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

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

function renderHome() {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] })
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
  })

  it('sin sesión: Home pública con link a /login y sin botón Cerrar sesión (FE-05)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    renderHome()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(screen.getByRole('link', { name: 'Iniciá sesión' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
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

    expect(screen.getByText('Hola, Ana')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(logout).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('link', { name: 'Iniciá sesión' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })
})
