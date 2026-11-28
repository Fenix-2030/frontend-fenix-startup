import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { clearPendingInvite, rememberPendingInvite } from '../features/invitacion/pendingInvite'
import { ApiError } from '../services/api'
import { loginWithGoogle, refresh } from '../services/auth'
import { GoogleSignIn } from './GoogleSignIn'
import { GOOGLE_GSI_SRC } from './googleScript'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
  loginWithGoogle: vi.fn(),
}))

vi.mock('../services/users', () => ({ getMe: vi.fn() }))

const CLIENT_ID = '123-abc.apps.googleusercontent.com'
const ana = { id: 'usr-1', email: 'ana@gmail.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

/** Google Identity Services falso: renderButton dibuja un botón que dispara el callback. */
function installFakeGsi() {
  let callback: ((r: GoogleCredentialResponse) => void) | null = null
  const initialize = vi.fn((config: GoogleIdConfiguration) => {
    callback = config.callback
  })
  const renderButton = vi.fn((parent: HTMLElement) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = 'Continuar con Google'
    button.addEventListener('click', () => callback?.({ credential: 'id-token-de-google' }))
    parent.appendChild(button)
  })
  window.google = { accounts: { id: { initialize, renderButton, disableAutoSelect: vi.fn() } } }
  return { initialize, renderButton }
}

function renderAt(mode: 'signin' | 'signup' = 'signin', onSuccess = vi.fn()) {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<GoogleSignIn mode={mode} onSuccess={onSuccess} />} />
          <Route path="/muro" element={<p>Inicio</p>} />
          <Route path="/i/:token" element={<p>Invitación pendiente</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  return { onSuccess }
}

describe('GoogleSignIn (SCRUM-14)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    delete window.google
    document.head.querySelectorAll(`script[src="${GOOGLE_GSI_SRC}"]`).forEach((s) => s.remove())
  })

  it('sin VITE_GOOGLE_CLIENT_ID no muestra nada ni carga el script de Google', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')
    renderAt()
    expect(screen.queryByText('o con tu email')).not.toBeInTheDocument()
    expect(document.head.querySelector(`script[src="${GOOGLE_GSI_SRC}"]`)).toBeNull()
  })

  it('inicializa Google con nuestro client ID y dibuja el botón en español', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    const gsi = installFakeGsi()
    renderAt('signin')

    expect(await screen.findByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()
    expect(gsi.initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: CLIENT_ID, context: 'signin', ux_mode: 'popup' }))
    expect(gsi.renderButton).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        text: 'continue_with',
        locale: 'es',
        theme: 'filled_blue',
        logo_alignment: 'left',
      }),
    )
    expect(screen.getByText('o con tu email')).toBeInTheDocument()
  })

  it('en registro el botón dice "Registrarse con Google"', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    const gsi = installFakeGsi()
    renderAt('signup')
    await screen.findByRole('button', { name: 'Continuar con Google' })
    expect(gsi.renderButton).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ text: 'signup_with' }))
  })

  it('al elegir la cuenta envía el ID token al backend, avisa el resultado y entra al muro (SCRUM-172)', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    installFakeGsi()
    vi.mocked(loginWithGoogle).mockResolvedValue({ user: ana, accessToken: 'at', isNewUser: true })
    const user = userEvent.setup()
    const { onSuccess } = renderAt()

    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }))

    expect(loginWithGoogle).toHaveBeenCalledWith('id-token-de-google')
    expect(await screen.findByText('Inicio')).toBeInTheDocument()
    expect(onSuccess).toHaveBeenCalledWith({ isNewUser: true })
    // SCRUM-54: alta con Google medida como sign_up, sin datos personales.
    expect(window.dataLayer).toContainEqual({ event: 'sign_up', method: 'google' })
  })

  it('SCRUM-194: con una invitación pendiente, tras entrar vuelve a /i/:token en vez del muro', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    installFakeGsi()
    vi.mocked(loginWithGoogle).mockResolvedValue({ user: ana, accessToken: 'at', isNewUser: false })
    rememberPendingInvite('HB-7K2M')
    const user = userEvent.setup()
    renderAt()

    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }))

    expect(await screen.findByText('Invitación pendiente')).toBeInTheDocument()
    clearPendingInvite()
  })

  it('si el backend rechaza (p. ej. correo unido a otra cuenta) muestra su mensaje y no navega', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    installFakeGsi()
    vi.mocked(loginWithGoogle).mockRejectedValue(new ApiError('Este correo ya está vinculado a otra cuenta de Google.', 409))
    const user = userEvent.setup()
    renderAt()

    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Este correo ya está vinculado a otra cuenta de Google.')
    expect(screen.queryByText('Inicio')).not.toBeInTheDocument()
  })

  it('si Google no carga muestra alternativa, permite reintentar y recupera el botón', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    const user = userEvent.setup()
    renderAt()

    expect(screen.getByRole('status')).toHaveTextContent('Cargando Google…')
    const script = await waitFor(() => {
      const el = document.head.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_GSI_SRC}"]`)
      expect(el).not.toBeNull()
      return el as HTMLScriptElement
    })
    act(() => {
      script.onerror?.(new Event('error'))
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar Google')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.getByText('o con tu email')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    const retryScript = await waitFor(() => {
      const element = document.head.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_GSI_SRC}"]`)
      expect(element).not.toBeNull()
      expect(element).not.toBe(script)
      return element as HTMLScriptElement
    })
    installFakeGsi()
    act(() => {
      retryScript.onload?.(new Event('load'))
    })

    expect(await screen.findByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('SCRUM-132: el error se muestra en la alerta Pizarra y el botón queda en su contenedor con el separador', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID)
    installFakeGsi()
    vi.mocked(loginWithGoogle).mockRejectedValue(new ApiError('Este correo ya está vinculado a otra cuenta de Google.', 409))
    const user = userEvent.setup()
    renderAt()

    const button = await screen.findByRole('button', { name: 'Continuar con Google' })
    const container = screen.getByTestId('google-signin')
    expect(container.className).toBe('pza-google__button')
    expect(container).toHaveAttribute('aria-busy', 'false')
    expect(screen.getByText('o con tu email')).toHaveAttribute('aria-hidden', 'true')

    await user.click(button)

    const alert = await screen.findByRole('alert')
    expect(alert.className).toBe('pzl-alert')
    expect(container).toHaveAttribute('aria-busy', 'false')
  })
})
