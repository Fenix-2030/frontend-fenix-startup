import { act, render, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './auth-context'
import type { AuthContextValue } from './auth-context'
import { login, logout, refresh } from '../services/auth'
import { getMe } from '../services/users'
import { getSelectorMemory, rememberSelector } from '../features/canchas/selectorMemory'
import { expireSession } from '../services/session'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/users', () => ({
  getMe: vi.fn(),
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

  it('restaura la sesión en silencio y carga el perfil antes de quedar lista (FE-05, SCRUM-51)', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-silencioso' })
    vi.mocked(getMe).mockResolvedValue({ ...anaUser, comunas: [] })
    const seen: Array<{ status: string; nombre: string | undefined }> = []
    function Spy() {
      const value = useAuth()
      useEffect(() => {
        seen.push({ status: value.status, nombre: value.user?.nombre })
      })
      return null
    }
    render(
      <AuthProvider>
        <Capture />
        <Spy />
      </AuthProvider>,
    )

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(getMe).toHaveBeenCalledWith('at-silencioso')
    expect(captured?.accessToken).toBe('at-silencioso')
    expect(captured?.user?.nombre).toBe('Ana')
    // Nunca hay un render "listo" sin nombre: evita el "Hola, usuario" de un instante.
    expect(seen.filter((s) => s.status === 'ready').every((s) => s.nombre === 'Ana')).toBe(true)
  })

  it('si el perfil falla tras el refresh, la sesión sigue válida con el token (SCRUM-51)', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: 'at-silencioso' })
    vi.mocked(getMe).mockRejectedValue(new Error('red'))
    renderProvider()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(captured?.accessToken).toBe('at-silencioso')
    expect(captured?.user).toBeNull()
  })

  it('sin cookie no pide el perfil (SCRUM-51)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('401'))
    renderProvider()

    await waitFor(() => expect(captured?.status).toBe('ready'))
    expect(getMe).not.toHaveBeenCalled()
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

  it('SCRUM-118: logout borra la memoria del selector de canchas', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    vi.mocked(logout).mockResolvedValue(undefined)
    renderProvider()
    await waitFor(() => expect(captured?.status).toBe('ready'))
    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })
    rememberSelector(anaUser.id, { sport: 'basquetbol' })
    await act(async () => {
      await captured?.logout()
    })
    expect(getSelectorMemory(anaUser.id).sport).toBeNull()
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

  it('limpia el usuario y el token cuando el cliente invalida la sesión', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    renderProvider()
    await waitFor(() => expect(captured?.status).toBe('ready'))
    await act(async () => {
      await captured?.login('ana@example.com', 'password123')
    })

    act(() => expireSession('at-1'))

    expect(captured?.accessToken).toBeNull()
    expect(captured?.user).toBeNull()
  })

  it('lanza si useAuth se usa fuera del provider', () => {
    expect(() => render(<BrokenConsumer />)).toThrow('useAuth debe usarse dentro de <AuthProvider>')
  })
})
