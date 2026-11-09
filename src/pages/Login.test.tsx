import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { login } from '../services/auth'
import type { AuthData } from '../services/auth'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  // Sin cookie: el refresh del boot rechaza y la app queda anónima.
  refresh: vi.fn().mockRejectedValue(new Error('sin cookie')),
  logout: vi.fn(),
}))

const anaUser = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

function renderPage() {
  const router = createMemoryRouter(routes, { initialEntries: ['/login'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), 'ana@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'password123')
}

describe('Login', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('valida email y contraseña en el cliente sin llamar a la API', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('Ingresa tu email')).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu contraseña')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })

  it('muestra estado de carga y al éxito navega a la Home con la sesión activa (FE-01)', async () => {
    const user = userEvent.setup()
    let resolveLogin: (value: AuthData) => void = () => undefined
    vi.mocked(login).mockImplementation(
      () =>
        new Promise<AuthData>((resolve) => {
          resolveLogin = resolve
        }),
    )
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const loadingButton = await screen.findByRole('button', { name: 'Ingresando…' })
    expect(loadingButton).toBeDisabled()
    expect(login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'password123' })

    await act(async () => {
      resolveLogin({ user: anaUser, accessToken: 'at-1' })
    })

    expect(await screen.findByText('Hola, Ana')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Hola, Ana' })).toBeInTheDocument()
  })

  it('401 muestra "Credenciales inválidas" y permanece en /login (FE-03)', async () => {
    const user = userEvent.setup()
    vi.mocked(login).mockRejectedValue(new ApiError('Credenciales inválidas', 401))
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Credenciales inválidas')
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('400 con errors[] muestra el mensaje bajo el campo correspondiente (FE-04)', async () => {
    const user = userEvent.setup()
    vi.mocked(login).mockRejectedValue(
      new ApiError('Datos de inicio de sesión inválidos', 400, [
        { field: 'password', message: 'La contraseña debe tener entre 8 y 72 bytes' },
      ]),
    )
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('La contraseña debe tener entre 8 y 72 bytes')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-invalid', 'true')
  })

  it('normaliza el email (trim + lowercase) antes de llamar a la API', async () => {
    const user = userEvent.setup()
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    renderPage()
    await user.type(screen.getByLabelText('Email'), '  ANA@Example.COM ')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')

    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    await screen.findByText('Hola, Ana')
    expect(login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'password123' })
  })

  it('el link "Regístrate" lleva a /registro', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('link', { name: 'Regístrate' }))

    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
  })

  it('asocia cada label con su input (FE-08)', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument()
    expect(document.querySelector('label[for="email"]')).not.toBeNull()
    expect(document.querySelector('label[for="password"]')).not.toBeNull()
  })

  it('usa el layout responsive del spec: card max-w-sm/sm:max-w-md e inputs h-11 (FE-07)', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    const card = document.querySelector('.max-w-sm')
    expect(card).not.toBeNull()
    expect(card?.className).toContain('sm:max-w-md')
    expect(screen.getByLabelText('Email').className).toContain('h-11')
    expect(screen.getByLabelText('Contraseña').className).toContain('h-11')
  })
})
