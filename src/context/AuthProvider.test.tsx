import { act, render, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './auth-context'
import type { AuthContextValue } from './auth-context'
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

function renderProvider() {
  return render(
    <AuthProvider>
      <Capture />
    </AuthProvider>,
  )
}

function BrokenConsumer() {
  useAuth()
  return null
}

describe('AuthProvider', () => {
  beforeEach(() => {
    captured = null
    vi.clearAllMocks()
  })

  it('restaura la sesión en silencio cuando el refresh responde OK (FE-05)', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-silencioso' })
    renderProvider()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(captured?.accessToken).toBe('at-silencioso')
    expect(captured?.user).toBeNull()
  })

  it('queda anónimo y sin error visible cuando no hay cookie (FE-05)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    const { container } = renderProvider()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(captured?.accessToken).toBeNull()
    expect(captured?.user).toBeNull()
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('login guarda user y accessToken en memoria; nunca en storage (FE-09)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    renderProvider()
    await waitFor(() => expect(captured?.status).toBe('ready'))

    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })

    expect(captured?.user).toEqual(anaUser)
    expect(captured?.accessToken).toBe('at-1')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(sessionStorage.getItem('accessToken')).toBeNull()
  })

  it('logout llama a la API y limpia el estado local (FE-06)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    vi.mocked(logout).mockResolvedValue(undefined)
    renderProvider()
    await waitFor(() => expect(captured?.status).toBe('ready'))
    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })

    await act(async () => {
      await captured?.logout()
    })

    expect(logout).toHaveBeenCalledTimes(1)
    expect(captured?.user).toBeNull()
    expect(captured?.accessToken).toBeNull()
  })

  it('logout limpia el estado local aunque la API falle (FE-06)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    vi.mocked(logout).mockRejectedValue(new Error('red caída'))
    renderProvider()
    await waitFor(() => expect(captured?.status).toBe('ready'))
    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })

    await act(async () => {
      await captured?.logout()
    })

    expect(captured?.user).toBeNull()
    expect(captured?.accessToken).toBeNull()
  })

  it('lanza si useAuth se usa fuera del provider', () => {
    expect(() => render(<BrokenConsumer />)).toThrow('useAuth debe usarse dentro de <AuthProvider>')
  })
})
