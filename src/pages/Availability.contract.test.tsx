// SCRUM-225: integración real con el wrapper de la API y el cliente de disponibilidad (sin mockear
// services). Se stubbea `fetch` global para simular el backend del CONTRATO §3 y sus fallas: el
// backend se construye en paralelo, así que la pantalla tiene que degradar bien si el endpoint
// todavía no existe (404), se cae o responde con otra forma, y "Mi perfil" no puede romperse.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { INVALID_RESPONSE_MESSAGE, NETWORK_ERROR_MESSAGE } from '../services/api'
import { resetComunasCache } from '../services/comunas'
import { makeAccessToken } from '../test/teams-fixtures'

const API = 'https://api.fenix.example'
const AVAILABILITY = `${API}/api/users/me/availability`
const TITLE = '¿Cuándo puedes jugar?'

const me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [{ id: 'nunoa', nombre: 'Ñuñoa' }],
}

interface FakeResponse {
  ok: boolean
  status: number
  statusText: string
  text?: () => Promise<string>
  json?: () => Promise<unknown>
}

function success(data: unknown): FakeResponse {
  return { ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ status: 'success', data }) }
}

function failure(status: number, message: string): FakeResponse {
  return { ok: false, status, statusText: 'Error', json: async () => ({ status: 'error', message }) }
}

/** Respuesta de un proxy: HTML en vez de JSON (el cuerpo no se puede leer como JSON). */
function htmlFailure(status: number): FakeResponse {
  return {
    ok: false,
    status,
    statusText: 'Bad Gateway',
    json: async () => {
      throw new SyntaxError('Unexpected token < in JSON')
    },
  }
}

type AvailabilityHandler = (init: RequestInit) => Promise<FakeResponse> | FakeResponse

/** fetch con sesión, perfil y comunas en pie; la disponibilidad la decide cada test. */
function stubBackend(availability: AvailabilityHandler) {
  const fetchMock = vi.fn((url: string, init: RequestInit = {}) => {
    if (url === `${API}/api/auth/refresh`) {
      return Promise.resolve(success({ accessToken: makeAccessToken() }))
    }
    if (url === `${API}/api/users/me`) {
      return Promise.resolve(success({ user: me }))
    }
    if (url === `${API}/api/comunas`) {
      return Promise.resolve(success({ comunas: me.comunas }))
    }
    if (url === AVAILABILITY) {
      return Promise.resolve(availability(init))
    }
    return Promise.resolve(failure(404, 'Ruta no encontrada'))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function availabilityCalls(fetchMock: ReturnType<typeof stubBackend>, method: string) {
  return fetchMock.mock.calls.filter(([url, init]) => url === AVAILABILITY && (init?.method ?? 'GET') === method)
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

describe('disponibilidad contra el contrato (fetch real del wrapper) · SCRUM-225', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', API)
    resetComunasCache()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('carga con GET y guarda con PUT el cuerpo exacto del contrato: { slots: [{ day, slot }] } ordenado', async () => {
    const user = userEvent.setup()
    const fetchMock = stubBackend((init) => {
      if (init.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { slots: unknown[] }
        return success({ slots: body.slots, updatedAt: '2026-11-19T01:00:00.000Z' })
      }
      return success({ slots: [{ day: 6, slot: 'manana' }], updatedAt: '2026-11-18T22:30:00.000Z' })
    })
    renderAt('/disponibilidad')

    await screen.findByRole('group', { name: TITLE })
    expect(screen.getByRole('button', { name: 'Sábado, mañana' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Domingo, tarde' }))
    await user.click(screen.getByRole('button', { name: 'Martes, noche' }))
    await user.click(screen.getByRole('button', { name: 'Guardar disponibilidad' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad.'))
    const [put] = availabilityCalls(fetchMock, 'PUT')
    expect(put?.[1]?.body).toBe(
      JSON.stringify({
        slots: [
          { day: 2, slot: 'noche' },
          { day: 6, slot: 'manana' },
          { day: 7, slot: 'tarde' },
        ],
      }),
    )
    expect(put?.[1]?.headers).toMatchObject({
      Authorization: `Bearer ${makeAccessToken()}`,
      'Content-Type': 'application/json',
    })
    expect(availabilityCalls(fetchMock, 'GET')).toHaveLength(1)
  })

  it('GET 404 (endpoint sin desplegar): error con "Reintentar"; cuando el backend aparece, carga', async () => {
    const user = userEvent.setup()
    let deployed = false
    stubBackend(() => (deployed ? success({ slots: [], updatedAt: null }) : failure(404, 'Ruta no encontrada')))
    renderAt('/disponibilidad')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar tu disponibilidad. Intenta de nuevo en unos minutos.')
    expect(screen.queryByRole('group')).not.toBeInTheDocument()

    deployed = true
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))

    await screen.findByRole('group', { name: TITLE })
    expect(screen.getByText(/Todavía no marcas tu disponibilidad/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('GET con un 502 HTML de un proxy: mensaje amable con el código, nunca el error del parser', async () => {
    stubBackend(() => htmlFailure(502))
    renderAt('/disponibilidad')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('código 502')
    expect(screen.queryByText(/Unexpected token/)).not.toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })

  it('GET sin red: mensaje fijo en español con role="alert"', async () => {
    stubBackend(() => Promise.reject(new TypeError('Failed to fetch')))
    renderAt('/disponibilidad')

    expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument()
  })

  it('GET 200 con otra forma (el backend se desvió): error con reintento, la pantalla no se rompe', async () => {
    stubBackend(() => success({ availability: { slots: [] } }))
    renderAt('/disponibilidad')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(INVALID_RESPONSE_MESSAGE)
    expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar disponibilidad' })).not.toBeInTheDocument()
  })

  it('PUT 404: alerta con reintento y las casillas siguen marcadas', async () => {
    const user = userEvent.setup()
    const fetchMock = stubBackend((init) =>
      init.method === 'PUT' ? failure(404, 'Ruta no encontrada') : success({ slots: [], updatedAt: null }),
    )
    renderAt('/disponibilidad')
    await screen.findByRole('group', { name: TITLE })

    await user.click(screen.getByRole('button', { name: 'Jueves, noche' }))
    await user.click(screen.getByRole('button', { name: 'Guardar disponibilidad' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos guardar tu disponibilidad.')
    expect(screen.getByRole('button', { name: 'Jueves, noche' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(availabilityCalls(fetchMock, 'PUT')).toHaveLength(2))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar tu disponibilidad.')
  })

  it('PUT 400 (validación del backend): muestra el mensaje del servidor', async () => {
    const user = userEvent.setup()
    stubBackend((init) =>
      init.method === 'PUT' ? failure(400, 'Datos inválidos') : success({ slots: [], updatedAt: null }),
    )
    renderAt('/disponibilidad')
    await screen.findByRole('group', { name: TITLE })

    await user.click(screen.getByRole('button', { name: 'Guardar disponibilidad' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Datos inválidos')
  })

  it.each([
    ['responde 404', () => failure(404, 'Ruta no encontrada')],
    ['responde 500', () => failure(500, 'Error interno del servidor')],
    ['no hay red para ese endpoint', () => Promise.reject(new TypeError('Failed to fetch'))],
  ] satisfies [string, AvailabilityHandler][])(
    'Mi perfil no se rompe si la disponibilidad %s: muestra los datos y el acceso, sin pedirla',
    async (_name, handler) => {
      const fetchMock = stubBackend(handler)
      renderAt('/profile')

      expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
      expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Mi disponibilidad/ })).toHaveAttribute('href', '/disponibilidad')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      // El perfil no depende del endpoint: ni siquiera lo llama.
      expect(fetchMock.mock.calls.some(([url]) => url === AVAILABILITY)).toBe(false)
    },
  )
})
