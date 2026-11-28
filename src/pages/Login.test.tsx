import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { GOOGLE_GSI_SRC } from '../components/googleScript'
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

  afterEach(() => {
    vi.unstubAllEnvs()
    delete window.google
    document.head.querySelectorAll(`script[src="${GOOGLE_GSI_SRC}"]`).forEach((script) => script.remove())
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

    expect(await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
  })

  it('mantiene disponible el login por email si el servicio de Google no carga', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '123-abc.apps.googleusercontent.com')
    vi.mocked(login).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    const user = userEvent.setup()
    renderPage()

    const script = await waitFor(() => {
      const element = document.head.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_GSI_SRC}"]`)
      expect(element).not.toBeNull()
      return element as HTMLScriptElement
    })
    act(() => {
      script.onerror?.(new Event('error'))
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar Google')
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
    expect(login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'password123' })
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

    await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })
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

  it('usa el layout Pizarra del spec: columna .pza-col en .pz-app.pzc e inputs pzl-input (FE-07, SCRUM-132)', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    const root = document.querySelector('main.pz-app.pzc')
    expect(root).not.toBeNull()
    const column = screen.getByRole('region', { name: 'Iniciar sesión' })
    expect(column.className).toContain('pza-col')
    expect(root?.contains(column)).toBe(true)
    expect(screen.getByLabelText('Email').className).toContain('pzl-input')
    expect(screen.getByLabelText('Contraseña').className).toContain('pzl-input')
    expect(screen.getByRole('button', { name: 'Ingresar' }).className).toContain('pzc-cta')
    expect(document.querySelector('.max-w-sm, .h-11')).toBeNull()
  })

  describe('Pizarra (SCRUM-132)', () => {
    it('error de validación: pzl-error asociado por aria-describedby, aria-invalid y foco en el primer campo', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.type(screen.getByLabelText('Email'), 'sin-arroba')

      await user.click(screen.getByRole('button', { name: 'Ingresar' }))

      const emailError = await screen.findByText('El email es inválido')
      expect(emailError.className).toBe('pzl-error')
      const email = screen.getByLabelText('Email')
      expect(email).toHaveAttribute('aria-invalid', 'true')
      expect(email).toHaveAttribute('aria-describedby', emailError.id)
      expect(email).toHaveFocus()
      const password = screen.getByLabelText('Contraseña')
      expect(password).toHaveAttribute('aria-describedby', screen.getByText('Ingresa tu contraseña').id)
      expect(login).not.toHaveBeenCalled()
    })

    it('401: el error general va en .pzl-alert antes del formulario y sin botón de reintentar', async () => {
      const user = userEvent.setup()
      vi.mocked(login).mockRejectedValue(new ApiError('Credenciales inválidas', 401))
      renderPage()
      await fillValidForm(user)

      await user.click(screen.getByRole('button', { name: 'Ingresar' }))

      const alert = await screen.findByRole('alert')
      expect(alert.className).toBe('pzl-alert')
      expect(within(alert).queryByRole('button')).toBeNull()
      const form = screen.getByRole('button', { name: 'Ingresar' }).closest('form')
      expect(form).not.toBeNull()
      expect(alert.compareDocumentPosition(form as HTMLFormElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
    })

    it('429: el mensaje del rate limit va en la alerta general', async () => {
      const user = userEvent.setup()
      vi.mocked(login).mockRejectedValue(new ApiError('Demasiados intentos. Espera un minuto.', 429))
      renderPage()
      await fillValidForm(user)

      await user.click(screen.getByRole('button', { name: 'Ingresar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos. Espera un minuto.')
    })

    it('mientras envía deshabilita campos y botón, y al entrar reemplaza /login por el muro (SCRUM-172)', async () => {
      const user = userEvent.setup()
      let resolveLogin: (value: AuthData) => void = () => undefined
      vi.mocked(login).mockImplementation(
        () =>
          new Promise<AuthData>((resolve) => {
            resolveLogin = resolve
          }),
      )
      const router = createMemoryRouter(routes, { initialEntries: ['/', '/login'], initialIndex: 1 })
      render(
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>,
      )
      await fillValidForm(user)

      await user.click(screen.getByRole('button', { name: 'Ingresar' }))

      const busy = await screen.findByRole('button', { name: 'Ingresando…' })
      expect(busy).toBeDisabled()
      expect(screen.getByLabelText('Email')).toBeDisabled()
      expect(screen.getByLabelText('Contraseña')).toBeDisabled()
      await act(async () => {
        resolveLogin({ accessToken: 'token', user: anaUser })
      })
      await waitFor(() => expect(router.state.location.pathname).toBe('/muro'))
      expect(router.state.historyAction).toBe('REPLACE')
    })

    it('el enlace "Inicio" vuelve a la landing y el orden de tabulación es volver → campos → enviar → enlace', async () => {
      const user = userEvent.setup()
      renderPage()
      const back = screen.getByRole('link', { name: /Inicio/ })
      expect(back).toHaveAttribute('href', '/')

      await user.tab()
      expect(back).toHaveFocus()
      await user.tab()
      expect(screen.getByLabelText('Email')).toHaveFocus()
      await user.tab()
      expect(screen.getByLabelText('Contraseña')).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('button', { name: 'Ingresar' })).toHaveFocus()
      await user.tab()
      expect(screen.getByRole('link', { name: 'Regístrate' })).toHaveFocus()
    })
  })
})
