// SCRUM-28: integración real con el wrapper de la API (sin mockear services). Se stubbea
// `fetch` global para simular la caída de red y se verifica que el usuario ve el mensaje
// en español con role="alert", nunca el texto crudo del navegador.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { NETWORK_ERROR_MESSAGE } from '../services/api'
import { makeAccessToken } from '../test/teams-fixtures'

const API = 'https://api.fenix.example'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify(body) }
}

/** fetch que responde el refresh (con o sin sesión) y rechaza todo lo demás como lo hace el navegador. */
function stubFetch({ withSession, rawError }: { withSession: boolean; rawError: string }) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === `${API}/api/auth/refresh` && withSession) {
        return Promise.resolve(jsonResponse({ status: 'success', data: { accessToken: makeAccessToken() } }))
      }
      return Promise.reject(new TypeError(rawError))
    }),
  )
}

describe('errores de red amigables (SCRUM-28)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', API)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('Login: "Failed to fetch" se muestra como mensaje en español con role="alert"', async () => {
    stubFetch({ withSession: false, rawError: 'Failed to fetch' })
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(await screen.findByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument()
  })

  it('Mis equipos: "NetworkError…" (Firefox) se muestra como mensaje en español con role="alert"', async () => {
    stubFetch({ withSession: true, rawError: 'NetworkError when attempting to fetch resource.' })
    renderAt('/teams')

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.queryByText(/NetworkError/)).not.toBeInTheDocument()
  })

  it('Canchas: "Load failed" (Safari) se muestra como mensaje en español con role="alert"', async () => {
    stubFetch({ withSession: true, rawError: 'Load failed' })
    renderAt('/venues')

    // SCRUM-76: el selector usa el copy del diseño (SPEC SCRUM-74 §4.4), igual de amigable.
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar las canchas')
    expect(alert).toHaveTextContent('Revisa tu conexión e intenta de nuevo.')
    expect(screen.queryByText(/Load failed/)).not.toBeInTheDocument()
  })
})
