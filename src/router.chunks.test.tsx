import { act, render, screen } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeAccessToken } from './test/teams-fixtures'

/**
 * SCRUM-190 · Camino diferido en las rutas REALES (createMemoryRouter(routes)), sin la precarga del
 * setup: `vi.resetModules()` da un router nuevo cuyas páginas no bajaron, y `vi.doMock` controla el
 * `import()` de la página (retenido o rechazado). Recorre PreloadPage → RequireAuth → RouteBoundary
 * (fallback con el tone de la ruta) → pantalla, o → error de chunk con "Reintentar".
 */

type Loaded = { routes: import('react-router-dom').RouteObject[]; AuthProvider: ComponentType<{ children: ReactNode }> }

async function loadApp(): Promise<Loaded & { createMemoryRouter: typeof import('react-router-dom').createMemoryRouter; RouterProvider: typeof import('react-router-dom').RouterProvider }> {
  const { routes } = await import('./router')
  const { AuthProvider } = await import('./context/AuthProvider')
  const { createMemoryRouter, RouterProvider } = await import('react-router-dom')
  return { routes, AuthProvider, createMemoryRouter, RouterProvider }
}

async function renderAt(path: string) {
  const { routes, AuthProvider, createMemoryRouter, RouterProvider } = await loadApp()
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

/** Chunk de página que el test libera cuando quiere. */
function heldPage(exportName: string, Screen: ComponentType) {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    factory: async () => {
      await gate
      return { [exportName]: Screen }
    },
    release: () => release(),
  }
}

const chunkError = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))

function silenceExpectedError(event: ErrorEvent) {
  event.preventDefault()
}

describe('router · chunk de la ruta sin precargar (SCRUM-190, AC-4 y AC-5 en rutas reales)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.doMock('./services/auth', () => ({
      login: vi.fn(),
      register: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(() => Promise.resolve({ accessToken: makeAccessToken() })),
    }))
    vi.doMock('./services/users', () => ({
      getMe: vi.fn(() => Promise.resolve({ id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' })),
    }))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    window.addEventListener('error', silenceExpectedError)
  })

  afterEach(() => {
    window.removeEventListener('error', silenceExpectedError)
    vi.restoreAllMocks()
    vi.doUnmock('./services/auth')
    vi.doUnmock('./services/users')
    vi.doUnmock('./pages/Muro')
    vi.doUnmock('./pages/NewVenue')
    vi.doUnmock('./pages/Login')
  })

  it.each([
    ['/muro', 'pizarra', './pages/Muro', 'Muro'],
    ['/venues/new', 'losa', './pages/NewVenue', 'NewVenue'],
  ] as const)('%s: con sesión y el chunk bajando muestra el fallback %s y después la pantalla', async (path, tone, mod, name) => {
    const held = heldPage(name, () => <h1>Pantalla {name}</h1>)
    vi.doMock(mod, held.factory)
    await renderAt(path)

    const status = await screen.findByRole('status', { name: 'Cargando pantalla' })
    const main = status.closest('main')
    expect(main).toHaveAttribute('data-tone', tone)
    expect(main).toHaveClass(tone === 'pizarra' ? 'bg-pizarra' : 'bg-losa')

    await act(async () => {
      held.release()
    })
    expect(await screen.findByRole('heading', { name: `Pantalla ${name}` })).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Cargando pantalla' })).not.toBeInTheDocument()
  })

  it.each([
    ['/muro', 'pizarra', './pages/Muro'],
    ['/venues/new', 'losa', './pages/NewVenue'],
    ['/login', 'pizarra', './pages/Login'],
  ] as const)('%s: si el chunk no baja muestra el error de chunk (tone %s) con "Reintentar"', async (path, tone, mod) => {
    vi.doMock(mod, chunkError)
    await renderAt(path)

    expect(await screen.findByRole('heading', { name: 'No pudimos cargar esta pantalla' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('data-tone', tone)
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})
